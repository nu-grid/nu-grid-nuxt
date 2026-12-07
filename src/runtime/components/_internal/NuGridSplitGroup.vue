<!-- eslint-disable vue/block-tag-newline -->
<script setup lang="ts" generic="T extends TableData">
import type { VirtualItem } from '@tanstack/vue-virtual'
import type { ComponentPublicInstance, Ref } from 'vue'

import { createReusableTemplate } from '@vueuse/core'
import { Primitive } from 'reka-ui'
import { upperFirst } from 'scule'
import { computed, h, inject, toValue } from 'vue'

import type { Header, Row } from '../../engine'
import type { NuGridProps } from '../../types'
import type {
  NuGridAddRowContext,
  NuGridCoreContext,
  NuGridDragContext,
  NuGridGroupingContext,
  NuGridPerformanceContext,
  NuGridResizeContext,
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
  !addRowContext
) {
  throw new Error('NuGridSplitGroup must be used within a NuGrid component.')
}

// Destructure from contexts
const { tableRef, rootRef, tableApi, ui, hasFooter, propsUi, rowSelectionState } = coreContext
const { dragFns, rowDragOptions } = dragContext
const { handleGroupResizeStart, resizingGroupId, resizingColumnId, manuallyResizedColumns } =
  resizeContext
const { stickyEnabled, showHeaders } = virtualizationContext
const { groupingFns } = groupingContext
const { headerGroupsLength } = performanceContext
const {
  sortIcons: gridSortIcons,
  scrollbarClass,
  scrollbarThemeClass,
  scrollbarAttr,
  autoSizeMode,
  fillMode,
} = uiConfigContext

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

// Reusable template for group header
const [DefineGroupHeaderTemplate, ReuseGroupHeaderTemplate] = createReusableTemplate<{
  groupId: string
  groupRow?: Row<T>
  itemCount: number
  depth?: number
}>({ inheritAttrs: false })

// Reusable template for header cell
const [DefineHeaderCellTemplate, ReuseHeaderCellTemplate] = createReusableTemplate<{
  header: Header<T>
  groupId: string
  isExpanded: boolean
  rowIndex: number
}>({ inheritAttrs: false })

// Reusable template for footer cell
const [DefineFooterCellTemplate, ReuseFooterCellTemplate] = createReusableTemplate<{
  header: Header<T>
  index: number
  isExpanded: boolean
  groupId?: string
}>({ inheritAttrs: false })

// Use grouping functions from context (created in parent NuGrid.vue)
if (!groupingFns) {
  throw new Error(
    'NuGridSplitGroup requires groupingFns from context. Ensure gridMode="group" is set on NuGrid.',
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
} = groupingFns

// Rows to draw: group headers, or data rows when no grouping is set (the rows are then flat).
const hasBodyRows = computed(() =>
  virtualRowItems.value.some((item) => item.type === 'group-header' || item.type === 'data'),
)

const dynamicRowHeightsEnabled = computed(() => {
  const dyn = virtualizer?.value?.dynamicRowHeightsEnabled
  return !!dyn?.value
})

// Group-aware row selection
const { toggleAllGroupRows, getGroupCheckboxState } = useNuGridGroupSelection(
  rowSelectionState,
  groupedRows,
)

// Helper to render group-aware select column header
function renderGroupSelectHeader(header: Header<T>, groupId: string) {
  // Only handle the selection column, and only under a group (flat rows use the column's own header)
  if (header.column.id !== '__selection' || !groupId) {
    // For non-select columns, execute the header function to get the VNode
    if (typeof header.column.columnDef.header === 'function') {
      const rendered = header.column.columnDef.header(header.getContext())
      // Protect against empty string/undefined header functions which create invalid VNodes
      if (rendered === '' || rendered === undefined || rendered === null) {
        return h('span')
      }
      return typeof rendered === 'string' ? h('span', {}, rendered) : rendered
    }

    // If it's a string or other type, wrap it in a span to ensure a valid VNode
    if (typeof header.column.columnDef.header === 'string') {
      return h('span', {}, header.column.columnDef.header)
    }

    return h('span')
  }

  // Render group-aware checkbox for select column
  return h(NuGridGroupCheckbox, {
    'modelValue': getGroupCheckboxState(groupId),
    'onUpdate:modelValue': (value: unknown) => {
      toggleAllGroupRows(groupId, !!value)
    },
    'ariaLabel': `Select all in group ${groupId}`,
  })
}

function virtStyle(virtualRow: VirtualItem): NuGridVirtualItemStyle {
  const item = virtualRowItems.value[virtualRow.index]
  const useDynamicHeight = dynamicRowHeightsEnabled.value
  const stickyTop = stickyOffsets.value.get(virtualRow.index)
  const resolvedHeight = getVirtualItemHeight(virtualRow.index)

  if (stickyEnabled.value && (item?.type === 'group-header' || item?.type === 'column-headers')) {
    if (stickyTop !== undefined) {
      return {
        position: 'sticky',
        top: `${stickyTop}px`,
        left: 0,
        width: '100%',
        zIndex: 10,
        ...(useDynamicHeight ? {} : { height: `${resolvedHeight}px` }),
        backgroundColor: 'var(--ui-bg)',
      }
    }

    return {
      position: 'absolute',
      top: 0,
      width: '100%',
      zIndex: 40,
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
  <DefineGroupHeaderTemplate v-slot="{ groupId, groupRow, itemCount, depth = 0 }">
    <div
      :data-group-header="groupId"
      :class="ui.groupHeader({ class: [propsUi?.groupHeader] })"
      :style="{ width: autoSizeMode === 'fill' ? '100%' : `${tableApi.getTotalSize()}px` }"
      @click="toggleGroup(groupId)"
    >
      <div
        :class="[
          ui.groupHeaderLeft({ class: [propsUi?.groupHeaderLeft] }),
          ui.td({ class: [propsUi?.td] }),
        ]"
        :style="{ paddingLeft: depth > 0 ? `${depth * 24}px` : undefined }"
      >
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
      <div :class="ui.groupHeaderSpacer({ class: [propsUi?.groupHeaderSpacer] })" />
    </div>
  </DefineGroupHeaderTemplate>

  <DefineHeaderCellTemplate v-slot="{ header, groupId, isExpanded, rowIndex }">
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
          class: [propsUi?.th, resolveValue(header.column.columnDef.meta?.class?.th, header)],
          pinned: !!getHeaderEffectivePinning(header),
          colDragging: toValue(dragFns.draggedColumnId) === header.column.id,
          colDropTarget: toValue(dragFns.dropTargetColumnId) === header.column.id,
        }),
      ]"
      :style="{
        ...resolveStyleObject(header.column.columnDef.meta?.style?.th, header),
        ...getHeaderStyle(header),
        ...getHeaderPinningStyle(header, { includeZIndex: isExpanded }),
        ...(isExpanded && header.rowSpan > 1 ? { alignSelf: 'stretch' } : {}),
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
            <component
              :is="header.isPlaceholder ? 'span' : renderGroupSelectHeader(header, groupId)"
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

  <DefineFooterCellTemplate v-slot="{ header, index, isExpanded, groupId }">
    <div
      :data-pinned="header.column.getIsPinned()"
      :class="[
        ui.collapsedHeaderCell({ class: [propsUi?.collapsedHeaderCell] }),
        ui.td({ class: [propsUi?.td], pinned: !!header.column.getIsPinned() }),
      ]"
      :style="{
        ...getHeaderStyle(header),
        ...(header.column.getIsPinned() === 'left'
          ? { left: `${header.column.getStart('left')}px` }
          : {}),
        ...(header.column.getIsPinned() === 'right'
          ? { right: `${header.column.getAfter('right')}px` }
          : {}),
      }"
    >
      <div v-if="!isExpanded" :class="['truncate']">
        <template v-if="index === 0"> Summary </template>
        <template v-else>
          <!-- Show calculated summary value if available, otherwise show "Σ columnId" -->
          {{
            (summaryContext?.groupSummariesEnabled?.value && groupId
              ? summaryContext.getGroupSummaryValue(groupId, header.column.id)
              : undefined) ?? `Σ ${header.column.id}`
          }}
        </template>
      </div>
      <div v-else :class="ui.expandedText({ class: [propsUi?.expandedText] })">
        <slot :name="`${header.id}-footer`" v-bind="header.getContext()">
          <FlexRender
            v-if="!header.isPlaceholder && header.column.columnDef.footer"
            :render="header.column.columnDef.footer"
            :props="header.getContext()"
          />
          <template v-else-if="index === 0"> Summary </template>
          <template v-else>
            <!-- Show same calculated summary value as collapsed state -->
            {{
              (summaryContext?.groupSummariesEnabled?.value && groupId
                ? summaryContext.getGroupSummaryValue(groupId, header.column.id)
                : undefined) ?? ''
            }}
          </template>
        </slot>
      </div>
    </div>
  </DefineFooterCellTemplate>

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
                  <template v-if="virtualRowItems[virtualRow.index]?.type === 'group-header'">
                    <!-- Gap between split groups (not before first group) -->
                    <div
                      v-if="virtualRow.index > 0"
                      :class="ui.splitGroupGap({ class: [propsUi?.splitGroupGap] })"
                    />
                    <ReuseGroupHeaderTemplate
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
                  </template>

                  <template
                    v-else-if="virtualRowItems[virtualRow.index]?.type === 'column-headers'"
                  >
                    <!-- Collapsed headers: only show if group summaries are enabled -->
                    <div
                      v-if="
                        virtualRowItems[virtualRow.index]?.groupId &&
                        !isGroupExpanded(virtualRowItems[virtualRow.index]?.groupId!) &&
                        summaryContext?.groupSummariesEnabled?.value
                      "
                      :class="ui.thead({ class: [propsUi?.thead, 'border-t-0 border-b-0'] })"
                      :data-sticky-header="stickyEnabled ? 'true' : undefined"
                    >
                      <div :class="ui.tr({ class: propsUi?.tr })">
                        <div
                          v-if="rowDragOptions.enabled"
                          :class="[
                            'w-10 max-w-10 min-w-10 shrink-0',
                            ui.th({ class: [propsUi?.th] }),
                          ]"
                        />
                        <ReuseHeaderCellTemplate
                          v-for="header in tableApi.getHeaderGroups()[
                            tableApi.getHeaderGroups().length - 1
                          ]?.headers || []"
                          :key="header.id"
                          :header="header"
                          :group-id="virtualRowItems[virtualRow.index]?.groupId!"
                          :is-expanded="false"
                          :row-index="tableApi.getHeaderGroups().length - 1"
                        />
                      </div>
                    </div>

                    <!-- Expanded headers: show full column headers -->
                    <div
                      v-else-if="
                        !virtualRowItems[virtualRow.index]?.groupId ||
                        isGroupExpanded(virtualRowItems[virtualRow.index]?.groupId!)
                      "
                      :class="ui.thead({ class: [propsUi?.thead, 'border-t-0'] })"
                      :data-sticky-header="stickyEnabled ? 'true' : undefined"
                    >
                      <div
                        v-for="(headerGroup, rowIndex) in tableApi.getHeaderGroups()"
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
                          :group-id="virtualRowItems[virtualRow.index]?.groupId!"
                          :is-expanded="true"
                          :row-index="rowIndex"
                        />
                      </div>
                    </div>
                    <!-- No headers shown when collapsed and no summaries configured -->
                  </template>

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

                  <div
                    v-else-if="
                      virtualRowItems[virtualRow.index]?.type === 'footer' &&
                      summaryContext?.groupSummariesEnabled?.value
                    "
                    :class="
                      ui.tr({
                        class: [
                          propsUi?.tr,
                          'bg-elevated/20',
                          !isGroupExpanded(virtualRowItems[virtualRow.index]?.groupId!)
                            ? 'border-t-0'
                            : 'border-default border-t',
                        ],
                      })
                    "
                  >
                    <ReuseFooterCellTemplate
                      v-for="(header, index) in tableApi.getHeaderGroups()[
                        tableApi.getHeaderGroups().length - 1
                      ]?.headers || []"
                      :key="index"
                      :header="header"
                      :index="index"
                      :is-expanded="isGroupExpanded(virtualRowItems[virtualRow.index]?.groupId!)"
                      :group-id="virtualRowItems[virtualRow.index]?.groupId"
                    />
                  </div>
                </template>
              </div>
            </template>
          </template>

          <template v-else>
            <template v-for="(item, arrayIdx) in virtualRowItems" :key="item.index">
              <template v-if="item.type === 'group-header'">
                <!-- Gap between split groups (not before first group) -->
                <div
                  v-if="arrayIdx > 0"
                  :class="ui.splitGroupGap({ class: [propsUi?.splitGroupGap] })"
                />
                <div :class="['flex flex-col']">
                  <div
                    :class="[
                      stickyEnabled
                        ? ui.stickyGroupHeader({ class: [propsUi?.stickyGroupHeader] })
                        : 'bg-default',
                      stickyEnabled && 'nugrid-sticky-top',
                    ]"
                  >
                    <ReuseGroupHeaderTemplate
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
                    <!-- Collapsed headers: only show if group summaries are enabled -->
                    <template
                      v-if="
                        showHeaders &&
                        !isGroupExpanded(item.groupId!) &&
                        summaryContext?.groupSummariesEnabled?.value
                      "
                    >
                      <div
                        :class="ui.thead({ class: [propsUi?.thead, 'border-t-0 border-b-0'] })"
                        :data-sticky-header="stickyEnabled ? 'true' : undefined"
                      >
                        <div :class="ui.tr({ class: propsUi?.tr })">
                          <div
                            v-if="rowDragOptions.enabled"
                            :class="[
                              'w-10 max-w-10 min-w-10 shrink-0',
                              ui.th({ class: [propsUi?.th] }),
                            ]"
                          />
                          <ReuseHeaderCellTemplate
                            v-for="header in tableApi.getHeaderGroups()[
                              tableApi.getHeaderGroups().length - 1
                            ]?.headers || []"
                            :key="header.id"
                            :header="header"
                            :group-id="item.groupId!"
                            :is-expanded="false"
                            :row-index="tableApi.getHeaderGroups().length - 1"
                          />
                        </div>
                      </div>
                    </template>

                    <!-- Expanded headers: show full column headers -->
                    <template v-else-if="showHeaders && isGroupExpanded(item.groupId!)">
                      <div
                        :class="ui.thead({ class: [propsUi?.thead, 'border-t-0'] })"
                        :data-sticky-header="stickyEnabled ? 'true' : undefined"
                      >
                        <div
                          v-for="(headerGroup, rowIndex) in tableApi.getHeaderGroups()"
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
                            :group-id="item.groupId!"
                            :is-expanded="true"
                            :row-index="rowIndex"
                          />
                        </div>
                      </div>
                    </template>
                    <!-- No headers shown when collapsed and no summaries configured -->
                  </div>
                </div>
              </template>

              <!-- Column headers above flat rows (no grouping set); grouped headers live in each group block -->
              <div
                v-else-if="item.type === 'column-headers' && !item.groupId"
                :class="ui.thead({ class: [propsUi?.thead, 'border-t-0'] })"
                :data-sticky-header="stickyEnabled ? 'true' : undefined"
              >
                <div
                  v-for="(headerGroup, rowIndex) in tableApi.getHeaderGroups()"
                  :key="headerGroup.id"
                  :class="ui.tr({ class: propsUi?.tr })"
                >
                  <div
                    v-if="rowDragOptions.enabled"
                    :class="['w-10 max-w-10 min-w-10 shrink-0', ui.th({ class: [propsUi?.th] })]"
                  />
                  <ReuseHeaderCellTemplate
                    v-for="header in headerGroup.headers"
                    :key="header.id"
                    :header="header"
                    :group-id="''"
                    :is-expanded="true"
                    :row-index="rowIndex"
                  />
                </div>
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
                  :row="item.dataRow"
                />
              </template>

              <template
                v-else-if="item.type === 'footer' && summaryContext?.groupSummariesEnabled?.value"
              >
                <div
                  :class="
                    ui.tr({
                      class: [
                        propsUi?.tr,
                        'bg-elevated/20',
                        !isGroupExpanded(item.groupId!) ? 'border-t-0' : 'border-default border-t',
                      ],
                    })
                  "
                >
                  <ReuseFooterCellTemplate
                    v-for="(header, index) in tableApi.getHeaderGroups()[
                      tableApi.getHeaderGroups().length - 1
                    ]?.headers || []"
                    :key="index"
                    :header="header"
                    :index="index"
                    :is-expanded="isGroupExpanded(item.groupId!)"
                    :group-id="item.groupId"
                  />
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
        v-if="hasFooter && groupRows.length === 0"
        :class="ui.tfoot({ class: [propsUi?.tfoot] })"
        :style="
          virtualizationEnabled && virtualizer
            ? {
                transform: `translateY(${virtualizer.getTotalSize() - virtualizer.getVirtualItems().length * (virtualizer.props.value.estimateSize ?? 0)}px)`,
              }
            : undefined
        "
      >
        <div :class="ui.separator({ class: [propsUi?.separator] })" />

        <div
          v-for="footerGroup in tableApi.getFooterGroups()"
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
            <div class="w-full truncate">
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
            v-for="(header, index) in tableApi.getHeaderGroups()[
              tableApi.getHeaderGroups().length - 1
            ]?.headers || []"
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
              ...(header.column.getIsPinned() === 'left'
                ? { left: `${header.column.getStart('left')}px` }
                : {}),
              ...(header.column.getIsPinned() === 'right'
                ? { right: `${header.column.getAfter('right')}px` }
                : {}),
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
