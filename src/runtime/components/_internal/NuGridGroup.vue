<!-- eslint-disable vue/block-tag-newline -->
<script setup lang="ts" generic="T extends TableData">
import type { VirtualItem } from '@tanstack/vue-virtual'
import type { ComponentPublicInstance, Ref } from 'vue'

import { createReusableTemplate, useElementSize } from '@vueuse/core'
import { Primitive } from 'reka-ui'
import { upperFirst } from 'scule'
import { computed, inject, ref, toValue } from 'vue'

import type { Header, Row } from '../../engine'
import type { NuGridProps } from '../../types'
import type {
  NuGridAddRowContext,
  NuGridCoreContext,
  NuGridDragContext,
  NuGridGroupingContext,
  NuGridPerformanceContext,
  NuGridResizeContext,
  NuGridRowInteractionsContext,
  NuGridSummaryContext,
  NuGridUIConfigContext,
  NuGridVirtualItemStyle,
  NuGridVirtualizationContext,
} from '../../types/_internal'
import type { NuGridSlots } from '../../types/slots'
import type { TableData } from '../../types/table-data'

import {
  getFlexHeaderStyle,
  getHeaderEffectivePinning,
  getHeaderPinningStyle,
  resolveStyleObject,
  resolveValue,
  useNuGridFillMinWidth,
  useNuGridGroupSelection,
} from '../../composables/_internal'
import { FlexRender } from '../../utils/flexRender'
import NuGridAddRow from './NuGridAddRow.vue'
import NuGridColumnMenu from './NuGridColumnMenu.vue'
import NuGridGroupCheckbox from './NuGridGroupCheckbox.vue'
import NuGridHeaderSortButton from './NuGridHeaderSortButton.vue'
import NuGridRow from './NuGridRow.vue'

defineOptions({ inheritAttrs: false })

const props = defineProps<NuGridProps<T>>()
const slots = defineSlots<NuGridSlots<T>>()

// Inject split contexts
const coreContext = inject<NuGridCoreContext<T>>('nugrid-core')!
const dragContext = inject<NuGridDragContext<T>>('nugrid-drag')!
const resizeContext = inject<NuGridResizeContext<T>>('nugrid-resize')!
const virtualizationContext = inject<NuGridVirtualizationContext<T>>('nugrid-virtualization')!
const groupingContext = inject<NuGridGroupingContext<T>>('nugrid-grouping')!
const performanceContext = inject<NuGridPerformanceContext<T>>('nugrid-performance')!
const uiConfigContext = inject<NuGridUIConfigContext<T>>('nugrid-ui-config')!
const rowInteractionsContext = inject<NuGridRowInteractionsContext<T>>('nugrid-row-interactions')!
const addRowContext = inject<NuGridAddRowContext<T>>('nugrid-add-row')!
const summaryContext = inject<NuGridSummaryContext>('nugrid-summary')

if (
  !coreContext ||
  !dragContext ||
  !resizeContext ||
  !virtualizationContext ||
  !groupingContext ||
  !performanceContext ||
  !uiConfigContext ||
  !rowInteractionsContext ||
  !addRowContext
) {
  throw new Error('NuGridGroup must be used within a NuGrid component.')
}

// Destructure from contexts
const { tableRef, rootRef, tableApi, ui, hasFooter, propsUi, rowSelectionState } = coreContext
const { dragFns, rowDragOptions } = dragContext
const { handleGroupResizeStart, resizingGroupId, resizingColumnId, manuallyResizedColumns } =
  resizeContext
const { stickyEnabled, showHeaders } = virtualizationContext
const { groupingFns } = groupingContext
const { headerGroups, headerGroupsLength, footerGroups } = performanceContext
const {
  sortIcons: gridSortIcons,
  scrollbarClass,
  scrollbarThemeClass,
  scrollbarAttr,
  autoSizeMode,
  fillMode,
} = uiConfigContext
const { rowSelectionMode } = rowInteractionsContext

// Sort stability — stale indicator when sort order is frozen after cell edit
const staleColumns = inject<Ref<Set<string>>>('nugrid-stale-sort-columns')
const clearStale = inject<(() => void) | undefined>('nugrid-clear-stale-sort')

function handleHeaderSortClick(event: MouseEvent, header: Header<T>) {
  if (toValue(dragFns.wasDragged)) return
  if (!header.column.getCanSort()) return
  if (staleColumns?.value?.has(header.column.id) && clearStale) {
    clearStale()
  } else {
    header.column.getToggleSortingHandler()?.(event)
  }
}

function isCompactHeader(header: Header<T>): boolean {
  const opt = header.column.columnDef.compactHeader
  if (opt === true) return true
  if (opt === false) return false
  return header.getSize() < 150
}

/** Flex style options for header styling */
const flexStyleOptions = computed(() => ({
  useCssFlexDistribution: autoSizeMode?.value === 'fill',
  manuallyResizedColumns: manuallyResizedColumns.value,
  columnSizing: tableApi.getState().columnSizing,
  fillMode: fillMode?.value,
}))

/** In fill mode the base never gets narrower than its columns */
const fillMinWidth = useNuGridFillMinWidth(
  tableApi,
  tableRef,
  flexStyleOptions,
  () => !!rowDragOptions.value.enabled,
)

/** Get header style with flex distribution support */
function getHeaderStyle(header: Header<T>): Record<string, string | number> {
  return getFlexHeaderStyle(header, flexStyleOptions.value)
}

const [DefineTableTemplate, ReuseNuGridTemplate] = createReusableTemplate({ inheritAttrs: false })

// Reusable template for group subheader row
const [DefineGroupSubheaderTemplate, ReuseGroupSubheaderTemplate] = createReusableTemplate<{
  groupId: string
  groupRow?: Row<T>
  itemCount: number
  depth?: number
}>({ inheritAttrs: false })

// Reusable template for header cell
const [DefineHeaderCellTemplate, ReuseHeaderCellTemplate] = createReusableTemplate<{
  header: Header<T>
  rowIndex: number
}>({ inheritAttrs: false })

// Use grouping functions from context (created in parent NuGrid.vue)
if (!groupingFns) {
  throw new Error(
    'NuGridGroup requires groupingFns from context. Ensure gridMode="group" is set on NuGrid.',
  )
}

const {
  groupRows,
  groupedRows,
  virtualRowItems,
  virtualizer,
  virtualizationEnabled,
  toggleGroup,
  isGroupExpanded,
  getVirtualItemHeight,
  stickyOffsets,
  groupingRowHeights,
  headerGroupCount,
} = groupingFns

// Rows to draw: group headers, or data rows when no grouping is set (the rows are then flat).
const hasBodyRows = computed(() =>
  virtualRowItems.value.some((item) => item.type === 'group-header' || item.type === 'data'),
)

// Group-aware row selection
const { toggleAllGroupRows, getGroupCheckboxState } = useNuGridGroupSelection(
  rowSelectionState,
  groupedRows,
)

// Check if row selection mode is enabled
const rowSelectionEnabled = computed(() => {
  const mode = rowSelectionMode.value
  return (
    mode === true ||
    mode === 'single' ||
    mode === 'multi' ||
    (typeof mode === 'object' && !mode.hidden)
  )
})

const dynamicRowHeightsEnabled = computed(() => {
  const dyn = virtualizer?.value?.dynamicRowHeightsEnabled
  return !!dyn?.value
})

// Ref for measuring actual column header height in non-virtualized mode
const columnHeadersRef = ref<HTMLElement | null>(null)
const { height: measuredColumnHeaderHeight } = useElementSize(columnHeadersRef)

// Computed sticky offset for group headers in non-virtualized mode
// Uses measured height when available, falls back to estimated height
const nonVirtStickyTop = computed(() => {
  if (measuredColumnHeaderHeight.value > 0) {
    return measuredColumnHeaderHeight.value
  }
  // Fallback to estimated height
  return headerGroupCount.value * groupingRowHeights.value.columnHeader
})

function virtStyle(virtualRow: VirtualItem): NuGridVirtualItemStyle {
  const item = virtualRowItems.value[virtualRow.index]
  const useDynamicHeight = dynamicRowHeightsEnabled.value
  const stickyTop = stickyOffsets.value.get(virtualRow.index)
  const resolvedHeight = getVirtualItemHeight(virtualRow.index)

  // Column headers are sticky at the very top
  if (stickyEnabled.value && item?.type === 'column-headers') {
    if (stickyTop !== undefined) {
      return {
        position: 'sticky',
        top: `${stickyTop}px`,
        left: 0,
        width: '100%',
        zIndex: 30,
        ...(useDynamicHeight ? {} : { height: `${resolvedHeight}px` }),
        backgroundColor: 'var(--ui-bg)',
      }
    }

    return {
      position: 'absolute',
      top: 0,
      width: '100%',
      zIndex: 30,
      ...(useDynamicHeight ? {} : { height: `${resolvedHeight}px` }),
      transform: `translateY(${virtualRow.start}px)`,
      backgroundColor: 'var(--ui-bg)',
    }
  }

  // Group headers get sticky behavior below column headers
  if (stickyEnabled.value && item?.type === 'group-header') {
    if (stickyTop !== undefined) {
      return {
        position: 'sticky',
        top: `${stickyTop}px`,
        width: '100%',
        zIndex: 20,
        ...(useDynamicHeight ? {} : { height: `${resolvedHeight}px` }),
        backgroundColor: 'var(--ui-bg)',
      }
    }

    return {
      position: 'absolute',
      top: 0,
      width: '100%',
      zIndex: 20,
      ...(useDynamicHeight ? {} : { height: `${resolvedHeight}px` }),
      transform: `translateY(${virtualRow.start}px)`,
      backgroundColor: 'var(--ui-bg)',
    }
  }

  return {
    position: 'absolute',
    top: 0,
    width: '100%',
    ...(useDynamicHeight ? {} : { height: `${resolvedHeight}px` }),
    transform: `translateY(${virtualRow.start}px)`,
  }
}

// Memoized ref callback for measuring elements with dynamic row heights
function measureElementRef(el: Element | ComponentPublicInstance | null) {
  const dynEnabled = virtualizer?.value?.dynamicRowHeightsEnabled?.value
  if (el && dynEnabled) {
    virtualizer.value!.measureElement(el as Element)
  }
}
</script>

<template>
  <DefineGroupSubheaderTemplate v-slot="{ groupId, groupRow, itemCount, depth = 0 }">
    <div
      :data-group-header="groupId"
      :class="ui.groupHeader({ class: [propsUi?.groupHeader] })"
      :style="{ width: autoSizeMode === 'fill' ? '100%' : `${tableApi.getTotalSize()}px` }"
    >
      <div
        :class="ui.groupHeaderLeft({ class: [propsUi?.groupHeaderLeft] })"
        :style="{ paddingLeft: depth > 0 ? `${depth * 24}px` : undefined }"
      >
        <NuGridGroupCheckbox
          v-if="rowSelectionEnabled"
          :model-value="getGroupCheckboxState(groupId)"
          :aria-label="`Select all in group ${groupId}`"
          class="mr-2"
          @click.stop
          @update:model-value="(value) => toggleAllGroupRows(groupId, !!value)"
        />
        <div class="flex cursor-pointer items-center gap-3" @click="toggleGroup(groupId)">
          <UIcon
            :name="isGroupExpanded(groupId) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
            :class="ui.groupIcon({ class: [propsUi?.groupIcon] })"
          />
          <template v-if="groupRow?.groupingColumnId">
            <span :class="ui.groupLabel({ class: [propsUi?.groupLabel] })">
              {{ upperFirst(groupRow.groupingColumnId) }}:
            </span>
            <span class="text-base font-semibold">
              {{ groupRow.getGroupingValue(groupRow.groupingColumnId) }}
            </span>
          </template>
          <span :class="ui.groupLabel({ class: [propsUi?.groupLabel] })">
            ({{ itemCount }} items)
          </span>
        </div>
      </div>
      <!-- Group Summary Values (shown in header when collapsed) -->
      <div
        v-if="summaryContext?.groupSummariesEnabled?.value && !isGroupExpanded(groupId)"
        class="text-muted flex items-center gap-4 pr-4 text-sm"
      >
        <template v-for="col in summaryContext.summaryColumns?.value || []" :key="col.accessorKey">
          <span class="whitespace-nowrap">
            {{ summaryContext.getGroupSummaryValue(groupId, col.accessorKey) }}
          </span>
        </template>
      </div>
      <div v-else :class="ui.groupHeaderSpacer({ class: [propsUi?.groupHeaderSpacer] })" />
    </div>
  </DefineGroupSubheaderTemplate>

  <DefineHeaderCellTemplate v-slot="{ header, rowIndex }">
    <div
      :data-column-id="header.column.id"
      :data-pinned="header.column.getIsPinned()"
      :data-dragging="toValue(dragFns.draggedColumnId) === header.column.id"
      :data-drop-target="toValue(dragFns.dropTargetColumnId) === header.column.id"
      :data-drop-position="
        toValue(dragFns.dropTargetColumnId) === header.column.id
          ? toValue(dragFns.dropPosition)
          : undefined
      "
      :class="[
        ui.th({
          class: [
            propsUi?.th,
            rowIndex < headerGroupsLength - 1 ? 'rounded-b-none!' : '',
            headerGroupsLength > 1 && rowIndex === headerGroupsLength - 1 ? 'rounded-t-none!' : '',
            resolveValue(header.column.columnDef.meta?.class?.th, header),
          ],
          pinned: !!getHeaderEffectivePinning(header),
          colDragging: toValue(dragFns.draggedColumnId) === header.column.id,
          colDropTarget: toValue(dragFns.dropTargetColumnId) === header.column.id,
        }),
      ]"
      :style="{
        ...resolveStyleObject(header.column.columnDef.meta?.style?.th, header),
        ...getHeaderStyle(header),
        ...getHeaderPinningStyle(header),
        ...(header.rowSpan > 1 ? { alignSelf: 'stretch' } : {}),
      }"
      @dragover="
        (e: DragEvent) =>
          dragFns.isHeaderDraggable(header) && dragFns.handleColumnDragOver(e, header.column.id)
      "
      @dragenter="dragFns.handleColumnDragEnter"
      @drop="
        (e: DragEvent) =>
          dragFns.isHeaderDraggable(header) && dragFns.handleColumnDrop(e, header.column.id)
      "
      @dragend="dragFns.handleColumnDragEnd"
      @dragleave="dragFns.handleColumnDragLeave"
    >
      <div :class="ui.headerContainer({ class: [propsUi?.headerContainer] })">
        <div
          :draggable="dragFns.isHeaderDraggable(header)"
          :class="
            ui.thInner({
              class: [propsUi?.thInner],
              colDraggable: dragFns.isHeaderDraggable(header),
              colSortable: header.column.getCanSort(),
            })
          "
          @dragstart="
            (e: DragEvent) =>
              dragFns.isHeaderDraggable(header) &&
              dragFns.handleColumnDragStart(e, header.column.id)
          "
          @click="handleHeaderSortClick($event, header)"
        >
          <slot :name="`${header.id}-header`" v-bind="header.getContext()">
            <FlexRender
              v-if="!header.isPlaceholder"
              :render="header.column.columnDef.header"
              :props="header.getContext()"
            />
          </slot>
          <NuGridHeaderSortButton
            v-if="
              (header.column.columnDef.sortIcons?.position ?? gridSortIcons?.position ?? 'edge') ===
              'inline'
            "
            :header="header"
            :sort-icons="header.column.columnDef.sortIcons"
          />
        </div>
        <div :class="ui.headerControls({ class: [propsUi?.headerControls] })">
          <div
            v-if="isCompactHeader(header)"
            :class="ui.headerControlsCompact({ class: [propsUi?.headerControlsCompact] })"
          >
            <NuGridHeaderSortButton
              v-if="
                (header.column.columnDef.sortIcons?.position ??
                  gridSortIcons?.position ??
                  'edge') === 'edge'
              "
              :header="header"
              :sort-icons="header.column.columnDef.sortIcons"
              :compact="true"
            />
            <NuGridColumnMenu
              v-if="header.colSpan === 1 && rowIndex === headerGroupsLength - 1"
              :header="header"
              :compact="true"
            />
          </div>
          <template v-else>
            <NuGridHeaderSortButton
              v-if="
                (header.column.columnDef.sortIcons?.position ??
                  gridSortIcons?.position ??
                  'edge') === 'edge'
              "
              :header="header"
              :sort-icons="header.column.columnDef.sortIcons"
            />
            <NuGridColumnMenu
              v-if="header.colSpan === 1 && rowIndex === headerGroupsLength - 1"
              :header="header"
            />
          </template>
        </div>

        <div
          v-if="header.column.getCanResize() || header.colSpan > 1"
          :class="
            ui.colResizeHandle({
              class: [propsUi?.colResizeHandle],
              colResizing:
                header.colSpan > 1
                  ? resizingGroupId === header.id
                  : resizingColumnId === header.column.id || header.column.getIsResizing(),
            })
          "
          :data-col-resizing="
            header.colSpan > 1
              ? resizingGroupId === header.id
              : resizingColumnId === header.column.id || header.column.getIsResizing()
                ? 'true'
                : undefined
          "
          @mousedown="handleGroupResizeStart($event, header)"
          @touchstart.passive="handleGroupResizeStart($event, header)"
        >
          <div
            :class="
              ui.colResizer({
                class: [propsUi?.colResizer],
                colResizing:
                  header.colSpan > 1
                    ? resizingGroupId === header.id
                    : resizingColumnId === header.column.id || header.column.getIsResizing(),
              })
            "
            :data-col-resizing="
              header.colSpan > 1
                ? resizingGroupId === header.id
                : resizingColumnId === header.column.id || header.column.getIsResizing()
                  ? 'true'
                  : undefined
            "
          />
        </div>
      </div>
    </div>
  </DefineHeaderCellTemplate>

  <DefineTableTemplate>
    <div
      ref="tableRef"
      :class="ui.base({ class: [propsUi?.base, autoSizeMode === 'fill' && 'w-full'] })"
      :style="{ minWidth: fillMinWidth }"
    >
      <div v-if="caption || !!slots.caption" :class="ui.caption({ class: [propsUi?.caption] })">
        <slot name="caption">
          {{ caption }}
        </slot>
      </div>

      <div
        v-if="showHeaders && !virtualizationEnabled"
        ref="columnHeadersRef"
        :class="[
          ui.thead({ class: [propsUi?.thead] }),
          stickyEnabled ? ui.stickyColumnHeader({ class: [propsUi?.stickyColumnHeader] }) : {},
          stickyEnabled && 'nugrid-sticky-top',
        ]"
        :data-sticky-header="stickyEnabled ? 'true' : undefined"
      >
        <div
          v-for="(headerGroup, rowIndex) in headerGroups"
          :key="headerGroup.id"
          :class="ui.tr({ class: propsUi?.tr })"
        >
          <div
            v-if="rowDragOptions.enabled"
            :class="[
              ui.th({ class: [propsUi?.th] }),
              ui.rowDragHeaderHandle({ class: [propsUi?.rowDragHeaderHandle] }),
            ]"
          />
          <ReuseHeaderCellTemplate
            v-for="header in headerGroup.headers"
            :key="header.id"
            :header="header"
            :row-index="rowIndex"
          />
        </div>
        <div :class="ui.separator({ class: [propsUi?.separator] })" />
      </div>

      <div
        data-tbody
        :style="
          virtualizationEnabled && virtualizer
            ? {
                height: `${virtualizer.getTotalSize()}px`,
                position: 'relative',
              }
            : undefined
        "
      >
        <slot name="body-top" />

        <template v-if="hasBodyRows">
          <template v-if="virtualizationEnabled && virtualizer">
            <template v-for="virtualRow in virtualizer.getVirtualItems()" :key="virtualRow.index">
              <div
                :ref="
                  virtualizer && virtualizer.dynamicRowHeightsEnabled.value
                    ? measureElementRef
                    : undefined
                "
                :data-index="virtualRow.index"
                :class="
                  stickyEnabled && stickyOffsets.get(virtualRow.index) === 0
                    ? 'nugrid-sticky-top'
                    : undefined
                "
                :style="virtStyle(virtualRow)"
              >
                <template v-if="virtualRowItems[virtualRow.index]">
                  <template v-if="virtualRowItems[virtualRow.index]?.type === 'column-headers'">
                    <div
                      :class="[
                        ui.thead({ class: [propsUi?.thead] }),
                        stickyEnabled
                          ? ui.stickyColumnHeader({ class: [propsUi?.stickyColumnHeader] })
                          : {},
                      ]"
                      :data-sticky-header="stickyEnabled ? 'true' : undefined"
                    >
                      <div
                        v-for="(headerGroup, rowIndex) in headerGroups"
                        :key="headerGroup.id"
                        :class="ui.tr({ class: propsUi?.tr })"
                      >
                        <div
                          v-if="rowDragOptions.enabled"
                          :class="[
                            'w-10 max-w-10 min-w-10 shrink-0',
                            ui.th({ class: [propsUi?.th] }),
                          ]"
                        />
                        <ReuseHeaderCellTemplate
                          v-for="header in headerGroup.headers"
                          :key="header.id"
                          :header="header"
                          :row-index="rowIndex"
                        />
                      </div>
                    </div>
                  </template>

                  <ReuseGroupSubheaderTemplate
                    v-else-if="virtualRowItems[virtualRow.index]?.type === 'group-header'"
                    :group-id="virtualRowItems[virtualRow.index]?.groupId!"
                    :group-row="virtualRowItems[virtualRow.index]?.groupRow"
                    :item-count="
                      groupedRows[virtualRowItems[virtualRow.index]?.groupId!]?.filter(
                        (row) =>
                          !addRowContext.isAddRowRow(row) &&
                          !addRowContext.isEmptyGroupPlaceholder(row),
                      ).length || 0
                    "
                    :depth="virtualRowItems[virtualRow.index]?.depth ?? 0"
                  />

                  <!-- Skip empty group placeholder rows - they only exist to create the group structure -->
                  <component
                    :is="
                      addRowContext.isAddRowRow(virtualRowItems[virtualRow.index]?.dataRow!)
                        ? NuGridAddRow
                        : NuGridRow
                    "
                    v-else-if="
                      virtualRowItems[virtualRow.index]?.type === 'data' &&
                      virtualRowItems[virtualRow.index]?.dataRow &&
                      !addRowContext.isEmptyGroupPlaceholder(
                        virtualRowItems[virtualRow.index]?.dataRow!,
                      )
                    "
                    :row="virtualRowItems[virtualRow.index]?.dataRow!"
                  />

                  <!-- Group Summary Footer Row -->
                  <div
                    v-else-if="
                      virtualRowItems[virtualRow.index]?.type === 'footer' &&
                      summaryContext?.groupSummariesEnabled?.value
                    "
                    :class="
                      ui.tr({
                        class: [propsUi?.tr, 'bg-elevated/20 border-default border-t'],
                      })
                    "
                  >
                    <div
                      v-if="rowDragOptions.enabled"
                      :class="['w-10 max-w-10 min-w-10 shrink-0', ui.td({ class: [propsUi?.td] })]"
                    />
                    <div
                      v-for="(header, index) in headerGroups[headerGroups.length - 1]?.headers ||
                      []"
                      :key="header.id"
                      :data-pinned="header.column.getIsPinned()"
                      :class="[
                        ui.collapsedHeaderCell({ class: [propsUi?.collapsedHeaderCell] }),
                        ui.td({ class: [propsUi?.td], pinned: !!header.column.getIsPinned() }),
                      ]"
                      :style="{
                        ...getHeaderStyle(header),
                        ...getHeaderPinningStyle(header),
                      }"
                    >
                      <div :class="ui.expandedText({ class: [propsUi?.expandedText] })">
                        <template v-if="index === 0"> Summary </template>
                        <template v-else>
                          {{
                            summaryContext.getGroupSummaryValue(
                              virtualRowItems[virtualRow.index]?.groupId!,
                              header.column.id,
                            ) ?? ''
                          }}
                        </template>
                      </div>
                    </div>
                  </div>
                </template>
              </div>
            </template>
          </template>

          <template v-else>
            <template v-for="item in virtualRowItems" :key="item.index">
              <div
                v-if="item.type === 'group-header'"
                :class="[stickyEnabled ? 'bg-default sticky top-(--header-height,0px) z-20' : '']"
                :style="stickyEnabled ? { '--header-height': `${nonVirtStickyTop}px` } : {}"
              >
                <ReuseGroupSubheaderTemplate
                  :group-id="item.groupId!"
                  :group-row="item.groupRow"
                  :item-count="
                    groupedRows[item.groupId!]?.filter(
                      (row) =>
                        !addRowContext.isAddRowRow(row) &&
                        !addRowContext.isEmptyGroupPlaceholder(row),
                    ).length || 0
                  "
                  :depth="item.depth ?? 0"
                />
              </div>

              <!-- Skip empty group placeholder rows - they only exist to create the group structure -->
              <template
                v-else-if="
                  item.type === 'data' &&
                  item.dataRow &&
                  !addRowContext.isEmptyGroupPlaceholder(item.dataRow)
                "
              >
                <component
                  :is="addRowContext.isAddRowRow(item.dataRow) ? NuGridAddRow : NuGridRow"
                  :key="item.dataRow.id"
                  :row="item.dataRow"
                />
              </template>

              <!-- Group Summary Footer Row (non-virtualized) -->
              <template
                v-else-if="item.type === 'footer' && summaryContext?.groupSummariesEnabled?.value"
              >
                <div
                  :class="
                    ui.tr({
                      class: [propsUi?.tr, 'bg-elevated/20 border-default border-t'],
                    })
                  "
                >
                  <div
                    v-if="rowDragOptions.enabled"
                    :class="['w-10 max-w-10 min-w-10 shrink-0', ui.td({ class: [propsUi?.td] })]"
                  />
                  <div
                    v-for="(header, index) in headerGroups[headerGroups.length - 1]?.headers || []"
                    :key="header.id"
                    :data-pinned="header.column.getIsPinned()"
                    :class="[
                      ui.collapsedHeaderCell({ class: [propsUi?.collapsedHeaderCell] }),
                      ui.td({ class: [propsUi?.td], pinned: !!header.column.getIsPinned() }),
                    ]"
                    :style="{
                      ...getHeaderStyle(header),
                      ...getHeaderPinningStyle(header),
                    }"
                  >
                    <div :class="ui.expandedText({ class: [propsUi?.expandedText] })">
                      <template v-if="index === 0"> Summary </template>
                      <template v-else>
                        {{
                          summaryContext.getGroupSummaryValue(item.groupId!, header.column.id) ?? ''
                        }}
                      </template>
                    </div>
                  </div>
                </div>
              </template>
            </template>
          </template>
        </template>

        <div v-else-if="loading && !!slots.loading" :class="ui.tr({ class: propsUi?.tr })">
          <div :class="ui.loading({ class: propsUi?.loading })">
            <slot name="loading" />
          </div>
        </div>

        <div v-else :class="ui.tr({ class: propsUi?.tr })">
          <div :class="ui.empty({ class: propsUi?.empty })">
            <slot name="empty">
              {{ empty || 'No data available.' }}
            </slot>
          </div>
        </div>

        <slot name="body-bottom" />
      </div>

      <div
        v-if="hasFooter && !virtualizationEnabled && groupRows.length === 0"
        :class="ui.tfoot({ class: [propsUi?.tfoot] })"
      >
        <div :class="ui.separator({ class: [propsUi?.separator] })" />

        <div
          v-for="footerGroup in footerGroups"
          :key="footerGroup.id"
          :class="ui.tr({ class: [propsUi?.tr] })"
        >
          <div
            v-for="header in footerGroup.headers"
            :key="header.id"
            :data-pinned="header.column.getIsPinned()"
            :class="[
              ui.th({
                class: [propsUi?.th, resolveValue(header.column.columnDef.meta?.class?.th, header)],
                pinned: !!getHeaderEffectivePinning(header),
              }),
            ]"
            :style="{
              ...resolveStyleObject(header.column.columnDef.meta?.style?.th, header),
              ...getHeaderStyle(header),
              ...getHeaderPinningStyle(header),
              ...(header.colSpan > 1 ? { flexGrow: header.colSpan } : {}),
              ...(header.rowSpan > 1 ? { alignSelf: 'stretch' } : {}),
            }"
          >
            <div :class="ui.footerContent({ class: [propsUi?.footerContent] })">
              <slot :name="`${header.id}-footer`" v-bind="header.getContext()">
                <FlexRender
                  v-if="!header.isPlaceholder"
                  :render="header.column.columnDef.footer"
                  :props="header.getContext()"
                />
              </slot>
            </div>
          </div>
        </div>
      </div>

      <!-- Grand Totals Row -->
      <div
        v-if="summaryContext?.grandTotalsConfig?.value?.enabled && groupRows.length > 0"
        :class="ui.tfoot({ class: [propsUi?.tfoot] })"
      >
        <div :class="ui.separator({ class: [propsUi?.separator] })" />

        <div
          :class="
            ui.tr({
              class: [propsUi?.tr, 'bg-elevated/30 font-semibold'],
            })
          "
        >
          <div
            v-if="rowDragOptions.enabled"
            :class="['w-10 max-w-10 min-w-10 shrink-0', ui.td({ class: [propsUi?.td] })]"
          />
          <div
            v-for="(header, index) in headerGroups[headerGroups.length - 1]?.headers || []"
            :key="header.id"
            :data-pinned="header.column.getIsPinned()"
            :class="[
              ui.td({
                class: [propsUi?.td],
                pinned: !!header.column.getIsPinned(),
              }),
            ]"
            :style="{
              ...getHeaderStyle(header),
              ...getHeaderPinningStyle(header),
            }"
          >
            <div class="truncate">
              <template v-if="index === 0">
                {{ summaryContext.grandTotalsConfig.value?.label ?? 'Total' }}
              </template>
              <template v-else>
                {{ summaryContext.getGrandTotalValue(header.column.id) ?? '' }}
              </template>
            </div>
          </div>
        </div>
      </div>
    </div>
  </DefineTableTemplate>

  <Primitive
    ref="rootRef"
    :as="as"
    :class="[ui.root({ class: [propsUi?.root, props.class] }), scrollbarThemeClass, scrollbarClass]"
    :data-scrollbars="scrollbarAttr"
  >
    <ReuseNuGridTemplate />
  </Primitive>
</template>
