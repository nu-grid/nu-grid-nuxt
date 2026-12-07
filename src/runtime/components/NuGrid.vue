<script setup lang="ts" generic="T extends TableData">
import type { Primitive } from 'reka-ui'
import type { Ref } from 'vue'

import { computed, nextTick, onMounted, provide, ref, shallowRef, watch } from 'vue'

import type { NuGridStateSnapshot } from '../composables/_internal/useNuGridStatePersistence'
import type {
  Cell,
  ColumnFiltersState,
  ColumnOrderState,
  ColumnPinningState,
  ColumnSizingInfoState,
  ColumnSizingState,
  ExpandedState,
  GroupingState,
  PaginationState,
  Row,
  RowPinningState,
  RowSelectionState,
  SortingState,
  VisibilityState,
} from '../engine'
import type {
  NuGridAddRowState,
  NuGridCellClickEvent,
  NuGridCellEditingCancelledEvent,
  NuGridCellEditingStartedEvent,
  NuGridCellValueChangedEvent,
  NuGridEventEmitter,
  NuGridExcelExportOptions,
  NuGridFilterChangedEvent,
  NuGridFocusedCellChangedEvent,
  NuGridFocusedRowChangedEvent,
  NuGridKeydownEvent,
  NuGridPageChangedEvent,
  NuGridProps,
  NuGridRowClickEvent,
  NuGridSortChangedEvent,
  NuGridSpreadsheetNavOptions,
} from '../types'
import type {
  NuGridAddRowContext,
  NuGridCellEditing,
  NuGridEditingCell,
  NuGridFocus,
  NuGridGroupingFns,
} from '../types/_internal'
import type { RowDragEvent } from '../types/drag-drop'
import type { NuGridSlots } from '../types/slots'
import type { TableData } from '../types/table-data'

import {
  formatAggregateValue,
  getColumnSummary,
  useNuGridAddRow,
  useNuGridAggregates,
  useNuGridAnimation,
  useNuGridApi,
  useNuGridAutosize,
  useNuGridCellEditing,
  useNuGridColumnDragDrop,
  useNuGridColumnResize,
  useNuGridColumns,
  useNuGridDataWatch,
  useNuGridEmptyGroups,
  useNuGridFiltering,
  useNuGridFocus,
  useNuGridFocusInit,
  useNuGridFooter,
  useNuGridGrouping,
  useNuGridInteractionRouter,
  useNuGridPaging,
  useNuGridRowDragDrop,
  useNuGridRowInteractions,
  useNuGridScrollbars,
  useNuGridScrollState,
  useNuGridSearch,
  useNuGridSorting,
  useNuGridSortStability,
  useNuGridStatePersistence,
  useNuGridTooltipHandler,
  useNuGridUI,
  useNuGridVirtualization,
  useNuGridWheelSmoothing,
} from '../composables/_internal'
import {
  createPagingKeyboardHandler,
  useKeyboardSetup,
} from '../composables/_internal/keyboard-handlers'
import { resolvePagingOptions } from '../composables/_internal/useNuGridPaging'
import { useNuGridRenderStabilityWarning } from '../composables/_internal/useNuGridRenderStabilityWarning'
import { useNuGridCellTypeRegistry } from '../composables/useNuGridCellTypeRegistry'
import { nuGridDefaults, usePropWithDefault } from '../config/_internal'
import { NUGRID_EVENTS_KEY } from '../types/events'
import { expandRows, paginateRows } from '../utils/rowModelFns'
import NuGridBase from './_internal/NuGridBase.vue'
import NuGridGroup from './_internal/NuGridGroup.vue'
import NuGridPaging from './_internal/NuGridPaging.vue'
import NuGridSearchPanel from './_internal/NuGridSearchPanel.vue'
import NuGridSplitGroup from './_internal/NuGridSplitGroup.vue'
import NuGridTooltip from './_internal/NuGridTooltip.vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<NuGridProps<T>>(), {
  watchOptions: () => ({
    deep: true,
  }),
  // Explicit undefined defaults prevent Vue's boolean prop casting (absent boolean → false).
  // Without these, the engine's `?? true` fallback never fires.
  enableColumnResizing: undefined,
  enableSorting: undefined,
  enableMultiSort: undefined,
  enableExpanding: undefined,
  dataTypeInference: undefined,
})

const emit = defineEmits<{
  // Existing events
  rowDragged: [event: RowDragEvent<T>]
  cellValueChanged: [event: NuGridCellValueChangedEvent<T>]
  rowSelectionChanged: [event: RowSelectionState]
  stateChanged: [state: NuGridStateSnapshot]
  ready: []
  rowAddRequested: [row: T]
  addRowStateChanged: [state: NuGridAddRowState]
  // New click events
  cellClicked: [event: NuGridCellClickEvent<T>]
  cellDoubleClicked: [event: NuGridCellClickEvent<T>]
  rowClicked: [event: NuGridRowClickEvent<T>]
  rowDoubleClicked: [event: NuGridRowClickEvent<T>]
  // New focus events
  focusedCellChanged: [event: NuGridFocusedCellChangedEvent<T>]
  focusedRowChanged: [event: NuGridFocusedRowChangedEvent<T>]
  // New editing lifecycle events
  cellEditingStarted: [event: NuGridCellEditingStartedEvent<T>]
  cellEditingCancelled: [event: NuGridCellEditingCancelledEvent<T>]
  // New state change events
  sortChanged: [event: NuGridSortChangedEvent]
  filterChanged: [event: NuGridFilterChangedEvent]
  pageChanged: [event: NuGridPageChangedEvent]
  // Keyboard events
  keydown: [event: NuGridKeydownEvent<T>]
}>()

const slots = defineSlots<NuGridSlots<T>>()

// Centralized event emitter for all grid events
// Created early so it can be passed to composables that need it
const eventEmitter: NuGridEventEmitter<T> = {
  // Click events
  cellClicked: (e) => emit('cellClicked', e),
  cellDoubleClicked: (e) => emit('cellDoubleClicked', e),
  rowClicked: (e) => emit('rowClicked', e),
  rowDoubleClicked: (e) => emit('rowDoubleClicked', e),
  // Focus events
  focusedCellChanged: (e) => emit('focusedCellChanged', e),
  focusedRowChanged: (e) => emit('focusedRowChanged', e),
  // Editing lifecycle events
  cellEditingStarted: (e) => emit('cellEditingStarted', e),
  cellEditingCancelled: (e) => emit('cellEditingCancelled', e),
  cellValueChanged: (e) => emit('cellValueChanged', e),
  // State change events
  sortChanged: (e) => emit('sortChanged', e),
  filterChanged: (e) => emit('filterChanged', e),
  pageChanged: (e) => emit('pageChanged', e),
  // Keyboard events
  keydown: (e) => emit('keydown', e),
  // Migrated existing events
  rowDragged: (e) => emit('rowDragged', e),
  stateChanged: (e) => emit('stateChanged', e),
}

const hasRowSlot = computed(() => !!(slots as any).row)

const rawData = ref(props.data ?? []) as Ref<T[]>

const propsColumns = computed(() => props.columns)
if (import.meta.dev || import.meta.test) {
  useNuGridRenderStabilityWarning(propsColumns)
}

useNuGridDataWatch(props, rawData)

const rootRef = ref<InstanceType<typeof Primitive>>()
const tableRef = ref<HTMLDivElement | null>(null)
const wrapperRef = ref<HTMLDivElement | null>(null)

const globalFilterState = defineModel<string | undefined>('globalFilter')
const columnFiltersState = defineModel<ColumnFiltersState>('columnFilters', { default: () => [] })
const columnOrderState = defineModel<ColumnOrderState>('columnOrder', { default: () => [] })
const columnVisibilityState = defineModel<VisibilityState>('columnVisibility', { default: () => ({}) })
const columnPinningState = defineModel<ColumnPinningState>('columnPinning', { default: () => ({}) })
const columnSizingState = defineModel<ColumnSizingState>('columnSizing', { default: () => ({}) })
const columnSizingInfoState = defineModel<ColumnSizingInfoState>('columnSizingInfo', {
  default: () => ({
    columnSizingStart: [],
    deltaOffset: null,
    deltaPercentage: null,
    isResizingColumn: false,
    startOffset: null,
    startSize: null,
  }),
})
const rowSelectionState = defineModel<RowSelectionState>('selectedRows', { default: () => ({}) })
const rowPinningState = defineModel<RowPinningState>('rowPinning', { default: () => ({}) })
const sortingState = defineModel<SortingState>('sorting', { default: () => [] })
const groupingState = defineModel<GroupingState>('grouping', { default: () => [] })

// Layout mode, resolved once at setup: the grouping machinery below is created synchronously for it.
// Only 'group' and 'splitgroup' render groups, so a grid given `grouping` without a layout mode gets
// 'group' rather than a flat grid fed a grouped row model (which showed one row per group).
const gridMode = props.layout?.mode ?? (groupingState.value.length > 0 ? 'group' : 'div')
const groupingRendered = gridMode === 'group' || gridMode === 'splitgroup'
if (import.meta.dev || import.meta.test) {
  watch(
    groupingState,
    (grouping) => {
      if (!groupingRendered && grouping.length > 0) {
        console.warn(
          `[NuGrid] \`grouping\` is set but this grid's layout mode is '${gridMode}', which does not render groups; rows are shown ungrouped. Set \`layout: { mode: 'group' }\` to group them.`,
        )
      }
    },
    { immediate: true },
  )
}
const expandedState = defineModel<ExpandedState>('expanded', { default: () => ({}) })
// pageSize 0 means "not initialised yet": initPaginationState fills it from the paging options.
const paginationState = defineModel<PaginationState>('pagination', {
  default: () => ({ pageIndex: 0, pageSize: 0 }),
})
const focusedRowIdState = defineModel<string | null>('focusedRowId', { default: null })

// Initialize pagination state when paging is enabled
const initPaginationState = () => {
  const pagingOptions = resolvePagingOptions(props.paging)
  if (
    pagingOptions.enabled &&
    (!paginationState.value.pageSize || paginationState.value.pageSize === 0)
  ) {
    paginationState.value = {
      pageIndex: paginationState.value.pageIndex ?? 0,
      pageSize: pagingOptions.pageSize ?? nuGridDefaults.paging.pageSize,
    }
  }
}
initPaginationState()

// Empty groups support: inject placeholder rows for missing group combinations
const emptyGroupValuesConfig = computed(() => props.emptyGroupValues)
const { enhancedData, isEmptyGroupPlaceholder } = useNuGridEmptyGroups({
  data: rawData,
  groupingState,
  emptyGroupValues: emptyGroupValuesConfig,
})

// Use enhanced data (with empty group placeholders) for the table
const data = enhancedData as unknown as Ref<T[]>

// Create row selection mode ref and columns with visibility integration
// Disable selection when row slot is provided (no checkbox column available)
const rowSelectionModeRef = computed(() =>
  hasRowSlot.value ? false : (props.rowSelection ?? false),
)
const actionMenuRef = computed(() => props.actions ?? false)
const dataTypeInferenceRef = computed(() => props.dataTypeInference ?? true)
const customCellTypesRef = computed(() => props.cellTypes)
const cellTypeRegistry = useNuGridCellTypeRegistry(customCellTypesRef)
const { columns } = useNuGridColumns(
  propsColumns,
  data,
  rowSelectionModeRef,
  actionMenuRef,
  columnVisibilityState,
  dataTypeInferenceRef,
  customCellTypesRef,
)

const { ui, checkboxTheme } = useNuGridUI(props as any)
const { hasFooter } = useNuGridFooter(columns)

// Validate add row configuration
if (import.meta.dev) {
  const addNewRowEnabled = computed(() => {
    if (!props.addNewRow) return false
    if (typeof props.addNewRow === 'boolean') return props.addNewRow
    return props.addNewRow.position !== 'none'
  })

  const editingEnabled = computed(() => {
    if (props.editing === false) return false
    if (props.editing === true) return true
    return props.editing?.enabled ?? false
  })

  const focusModeIsCell = computed(() => {
    const mode = props.focus?.mode ?? 'none'
    return mode === 'cell'
  })

  watch(
    [addNewRowEnabled, editingEnabled, focusModeIsCell],
    ([addRowEnabled, editEnabled, focusCell]) => {
      if (addRowEnabled && (!editEnabled || !focusCell)) {
        const issues: string[] = []
        if (!editEnabled) {
          issues.push('editing must be enabled (set editing: true or editing: { enabled: true })')
        }
        if (!focusCell) {
          issues.push('focus mode must be set to "cell" (set focus: { mode: "cell" })')
        }
        console.warn(
          `[NuGrid] Add new row is enabled but required settings are missing:\n  - ${issues.join('\n  - ')}\n\nAll three conditions must be met for add row to work properly.`,
        )
      }
    },
    { immediate: true },
  )
}

watch(
  rowSelectionState,
  (val) => {
    emit('rowSelectionChanged', val)
  },
  { deep: true },
)

const states = {
  globalFilterState,
  columnFiltersState,
  columnOrderState,
  columnVisibilityState,
  columnPinningState,
  columnSizingState,
  columnSizingInfoState,
  rowSelectionState,
  rowPinningState,
  sortingState,
  groupingState,
  expandedState,
  paginationState,
}

const editingCellRef = ref<NuGridEditingCell | null>(null)
const focusFnsRef = shallowRef<NuGridFocus<T> | null>(null)
const groupingFnsRef = shallowRef<NuGridGroupingFns<T> | null>(null)
const interactionRouter = useNuGridInteractionRouter<T>({ eventEmitter })
let groupingFns: NuGridGroupingFns<T> | null = null

// Pre-filter data before passing to the engine (NuGrid owns filtering)
const { filteredData, notifyEditedCell } = useNuGridFiltering(
  data,
  columns,
  globalFilterState,
  columnFiltersState,
)

const statePersistence = useNuGridStatePersistence(
  states,
  !!(typeof props.state === 'object' && props.state),
  typeof props.state === 'object' && props.state ? props.state.key : undefined,
  (state) => emit('stateChanged', state),
  eventEmitter,
)

const { tableApi, columnsUpdatedSignal } = useNuGridApi(
  props,
  filteredData,
  columns,
  states,
  rowSelectionModeRef,
  eventEmitter,
  { groupingRendered },
)

// NuGrid owns expansion — expand grouped rows based on expandedState
const unsortedRows = computed(() => {
  // Reactive dependency on filteredData ensures this re-evaluates when data or filters change.
  // The sync watcher in useNuGridApi calls setOptions() so the engine has fresh data by this point.
  void filteredData.value
  // The engine returns grouped rows with subRows; NuGrid flattens based on expanded state
  return expandRows(tableApi.getRowModel().rows, expandedState.value) as Row<T>[]
})

// NuGrid-owned sorting — replaces TanStack's getSortedRowModel
const { sortedRows, notifyEditedRow, movedRowIds } = useNuGridSorting(
  unsortedRows,
  sortingState,
  tableApi,
  rowPinningState,
)

// Sort stability — freeze row order after data changes in sorted columns
const { displayRows, onBeforeSortedCellEdit, onAfterSortedCellEdit, staleColumns, clearStale } =
  useNuGridSortStability(
    sortingState,
    sortedRows,
    usePropWithDefault(props, 'sort', 'dataChangeBehavior'),
    data,
    rootRef,
    focusFnsRef,
    focusedRowIdState,
    usePropWithDefault(props, 'sort', 'sortDebounce'),
    notifyEditedRow,
  )

// Row interactions
const rowInteractions = useNuGridRowInteractions(props)

// Add new row (cellEditingFns will be set after it's created)
const cellEditingFnsRef = shallowRef<NuGridCellEditing<T> | null>(null)
const {
  showAddNewRow,
  addRowPosition,
  addNewText,
  refreshAddRows,
  isAddRowRow,
  orderedRows,
  getGroupAddRow,
  finalizeAddRow,
  resetAddRow,
  addRowState,
  isFinalizing: addRowIsFinalizing,
  finalizingRowId: addRowFinalizingRowId,
  valueVersion: addRowValueVersion,
  triggerValueUpdate: addRowTriggerValueUpdate,
  addRowTransitioning,
} = useNuGridAddRow({
  props,
  data,
  table: tableApi,
  rows: displayRows,
  columns,
  groupingState,
  editingCell: editingCellRef,
  focusFns: focusFnsRef,
  cellEditingFns: cellEditingFnsRef,
  groupingFns: groupingFnsRef,
  interactionRouter,
  onAddRowStateChange: (state) => emit('addRowStateChanged', state),
  onAddRowRequested: (row) => {
    const nextRow = { ...(row as any) }
    emit('rowAddRequested', nextRow)
    return { success: true, row: nextRow }
  },
})

watch(
  [() => props.addNewRow, groupingState, data],
  () => {
    // Use nextTick to ensure the engine has processed the enhanced data
    // (including placeholder rows) before refreshing add rows
    nextTick(() => {
      refreshAddRows()
    })
  },
  { deep: true, immediate: true },
)

// NuGrid owns pagination — slice after sorting for client-side mode
const pagingResolved = computed(() => resolvePagingOptions(props.paging))
const rows = computed(() => {
  const opts = pagingResolved.value
  if (!opts.enabled || opts.manualPagination) {
    return orderedRows.value
  }
  return paginateRows(
    orderedRows.value,
    paginationState.value.pageIndex,
    paginationState.value.pageSize,
  )
})

// Show/hide column headers
const showHeaders = computed(() => props.layout?.showHeaders ?? true)

// Sticky headers
const stickyEnabled = computed(() => props.layout?.stickyHeaders ?? false)

// Resize mode for column sizing behavior
// Default to 'shift' when autoSize is 'fill' to maintain full-width distribution
const resizeMode = computed(() => {
  if (props.layout?.resizeMode) return props.layout.resizeMode
  // When autoSize is 'fill', default to 'shift' to keep columns filling the container
  if (props.layout?.autoSize === 'fill') return 'shift'
  return 'expand'
})

const {
  virtualizer,
  virtualizationEnabled,
  virtualRowItems,
  activeStickyHeight: baseStickyHeight,
  measuredVirtualSizes,
  getVirtualItemHeight,
  stickyOffsets,
} = useNuGridVirtualization({
  props: () => props,
  rows,
  tableApi,
  rootRef,
  stickyEnabled,
  showHeaders,
  hasFooter,
})

// Column resize
const {
  handleResizeStart,
  handleGroupResizeStart,
  resizingGroupId,
  resizingColumnId,
  manuallyResizedColumns,
  getContainerWidth,
  getSizingAsRatios,
  getPersistableSizing,
  applySizingFromRatios,
} = useNuGridColumnResize(props, tableApi, tableRef, columnSizingState, columnSizingInfoState)

// When columnSizing is externally reset to {}, clear manuallyResizedColumns
// so columns fall back to their column definition sizes / flex distribution
watch(columnSizingState, (newSizing) => {
  if (newSizing && Object.keys(newSizing).length === 0 && manuallyResizedColumns.value.size > 0) {
    manuallyResizedColumns.value = new Set()
  }
})

// Connect resize helpers to state persistence for ratio-based sizing
statePersistence.setResizeHelpers({
  getContainerWidth,
  getSizingAsRatios,
  applySizingFromRatios,
  getPersistableSizing,
})

// Column drag and drop
const dragFns = useNuGridColumnDragDrop(
  tableApi,
  states.columnOrderState,
  tableRef,
  props.columnDefaults?.reorder ?? false,
  columnPinningState,
)

// Row drag and drop
const rowDragOptions = computed(() => props.rowDragOptions || { enabled: false })

const rowDragFns = useNuGridRowDragDrop(
  tableApi,
  data,
  rowDragOptions,
  tableRef,
  (event: string, payload: any) => {
    if (event === 'rowDragged') {
      emit('rowDragged', payload)
    }
  },
  eventEmitter,
)

// Group-aware rows for focus navigation (only used when gridMode is 'group' or 'splitgroup').
// gridMode is resolved synchronously near the top of setup, which initialization timing requires.
groupingFns =
  groupingRendered
    ? useNuGridGrouping(
        props,
        tableApi,
        rootRef,
        expandedState,
        stickyEnabled,
        showHeaders,
        gridMode,
        {
          addRowPosition,
          isAddRowRow,
          getAddRowForGroup: getGroupAddRow,
        },
      )
    : null
groupingFnsRef.value = groupingFns

// Summary/aggregate calculations
const summaryConfig = computed(() => props.summaries)
const grandTotalsConfig = computed(() => {
  const config = summaryConfig.value?.grandTotals
  if (!config) return undefined
  if (config === true) {
    return { enabled: true, position: 'bottom' as const, label: 'Total' }
  }
  return { enabled: config.enabled !== false, ...config }
})
const groupSummariesEnabled = computed(() => {
  // Summaries are disabled unless the summaries prop is provided
  if (!summaryConfig.value) return false
  const config = summaryConfig.value.groupSummaries
  // Default to true if any column has summary config
  return config ?? aggregateFns.hasSummaries.value
})

const aggregateFns = useNuGridAggregates({
  data,
  columns,
  groupedRows: groupingFns?.groupedRows,
})

// Helper functions for getting formatted summary values
const getGroupSummaryValue = (groupId: string, columnId: string): string | undefined => {
  const groupData = aggregateFns.groupTotals.value[groupId]
  if (!groupData) return undefined

  const summaryCol = aggregateFns.summaryColumns.value.find((c) => c.accessorKey === columnId)
  if (!summaryCol) return undefined

  const value = groupData[columnId]
  return formatAggregateValue(value, summaryCol.summary, { groupId })
}

const getGrandTotalValue = (columnId: string): string | undefined => {
  const summaryCol = aggregateFns.summaryColumns.value.find((c) => c.accessorKey === columnId)
  if (!summaryCol) return undefined

  const value = aggregateFns.grandTotals.value[columnId]
  return formatAggregateValue(value, summaryCol.summary, { isGrandTotal: true })
}

// SpreadsheetNav: resolve object options for inter-grid linking (null if boolean or absent)
const spreadsheetNavOptions = computed<NuGridSpreadsheetNavOptions | null>(() => {
  if (typeof props.spreadsheetNav === 'object') return props.spreadsheetNav
  return null
})

// Cell/row focus navigation
const focusFns = useNuGridFocus(
  props,
  tableApi,
  rows,
  groupingFns?.navigableRows,
  tableRef,
  rootRef,
  groupingFns?.activeStickyHeight ?? baseStickyHeight,
  groupingFns?.virtualizer?.value
    ? groupingFns.virtualizer
    : virtualizer?.value
      ? virtualizer
      : false,
  editingCellRef,
  interactionRouter,
  eventEmitter,
  focusedRowIdState,
  spreadsheetNavOptions,
)
focusFnsRef.value = focusFns

// Cell editing
const cellEditingFns = useNuGridCellEditing(
  props,
  tableApi,
  data,
  rows,
  tableRef,
  rootRef,
  focusFns,
  interactionRouter,
  (payload) => emit('cellValueChanged', payload),
  groupingFns?.navigableRows,
  editingCellRef,
  {
    showAddNewRow,
    addRowPosition,
    addRowState,
    addNewText,
    isAddRowRow,
    isEmptyGroupPlaceholder: (row) => isEmptyGroupPlaceholder(row.original),
    finalizeAddRow,
    resetAddRow,
    addRowTransitioning,
    valueVersion: addRowValueVersion,
    triggerValueUpdate: addRowTriggerValueUpdate,
  },
  eventEmitter,
  (columnId: string, rowId: string) => {
    notifyEditedCell(columnId)
    onBeforeSortedCellEdit(columnId, rowId)
  },
  onAfterSortedCellEdit,
  spreadsheetNavOptions,
)
cellEditingFnsRef.value = cellEditingFns

// Row slot guards: force row focus mode and disable editing when row slot is provided
const effectiveFocusMode = computed(() => {
  const mode = usePropWithDefault(props, 'focus', 'mode').value
  // Cell focus doesn't make sense when row slot replaces cell content
  if (hasRowSlot.value && mode === 'cell') return 'row'
  return mode
})
const effectiveEditingEnabled = computed(() => {
  // Editing doesn't make sense when row slot replaces cell content
  if (hasRowSlot.value) return false
  return usePropWithDefault(props, 'editing', 'enabled').value
})

// Keyboard handling - set up config and register handlers
useKeyboardSetup<T>({
  interactionRouter,
  focusFns,
  cellEditingFns,
  tableApi,
  resolvedRows: computed(() => groupingFns?.navigableRows?.value ?? rows.value),
  rootRef,
  focusModeRef: effectiveFocusMode,
  editingEnabledRef: effectiveEditingEnabled,
  startKeysRef: usePropWithDefault(props, 'editing', 'startKeys'),
  cellTypes: props.cellTypes ? computed(() => props.cellTypes) : undefined,
  data,
  emitCellValueChanged: (payload) => emit('cellValueChanged', payload),
})

// Autosize
const autosizeFns = useNuGridAutosize(props, tableApi, tableRef, columnSizingState)

// Performance optimization: Cache frequently accessed table API results
// These computed properties prevent redundant API calls in templates
// Column visibility changes via row selection hidden property will trigger reactivity through columnVisibilityState

// columnsUpdatedSignal triggers re-evaluation after tableApi.setOptions() completes
// The reactive getter in useVueTable ensures the engine sees column changes internally
const headerGroups = computed(() => {
  void columnsUpdatedSignal.value
  return tableApi.getHeaderGroups()
})
const headerGroupsLength = computed(() => headerGroups.value.length)
const footerGroups = computed(() => {
  void columnsUpdatedSignal.value
  return tableApi.getFooterGroups()
})
const allLeafColumns = computed(() => {
  void columnsUpdatedSignal.value
  return tableApi.getAllLeafColumns()
})

// Performance optimization #1: Cache visible cells for each row
// This prevents multiple calls to row.getVisibleCells() during rendering
const visibleCellsCache = computed(() => {
  const cache = new Map<string, Cell<T>[]>()
  rows.value.forEach((row) => {
    cache.set(row.id, row.getVisibleCells() as Cell<T>[])
  })
  return cache
})

// Helper function to get visible cells from cache (fallback to direct call)
function getVisibleCells(row: Row<T>): Cell<T>[] {
  return visibleCellsCache.value.get(row.id) ?? (row.getVisibleCells() as Cell<T>[])
}

// Helper function to determine if cells should have borders for focus outline
function shouldHaveBorder(row: Row<T>, cellIndex: number, side: 'left' | 'right'): boolean {
  const cells = getVisibleCells(row)
  const cell = cells[cellIndex]
  const pinPosition = side
  const isFirst = side === 'left'

  // Check if cell is pinned to this side
  if (cell?.column.getIsPinned() === pinPosition) {
    // For left: find first pinned cell; for right: find last pinned cell
    if (isFirst) {
      return cells.findIndex((c) => c.column.getIsPinned() === pinPosition) === cellIndex
    } else {
      for (let i = cells.length - 1; i >= 0; i--) {
        if (cells[i]?.column.getIsPinned() === pinPosition) {
          return i === cellIndex
        }
      }
    }
  }

  // If no pinned columns exist on this side, first/last visible cell gets border
  const hasPinned = cells.some((c) => c.column.getIsPinned() === pinPosition)
  return !hasPinned && (isFirst ? cellIndex === 0 : cellIndex === cells.length - 1)
}

// Scrollbar styling - centralized here to avoid duplication in child components
const rootElement = computed(() => rootRef.value?.$el as HTMLElement | null)
// Nuxt UI semantics: plain classes merge with the theme's; a function replaces them (tv handles it).
const scrollbarTheme = computed(() => ui.value.scrollbar?.({ class: props.ui?.scrollbar }) ?? '')
const { scrollbarClass, scrollbarThemeClass, scrollbarAttr } = useNuGridScrollbars({
  props,
  containerRef: rootElement,
  themeClass: scrollbarTheme,
})

// Scroll state tracking for LazyCell components
const scrollState = useNuGridScrollState({
  containerRef: rootElement,
  settleDelay: 150,
})

// Smooth out bursty mouse-wheel scrolling to reduce scroll handler churn
// Separate velocity caps for touchpad (faster, smoother) vs mouse wheel
useNuGridWheelSmoothing(rootElement, {
  threshold: 2,
  maxVelocityPxPerSec: 6000, // Mouse wheel cap
  maxVelocityPxPerSecTouchpad: 9000, // Touchpad cap (higher for smoother feel)
  touchpadDeltaThreshold: 20, // Deltas < 20px = touchpad, >= 20px = mouse wheel
  smoothingFactor: 0.35,
})

// Set grid root for interaction router hover events
watch(
  rootElement,
  (el) => {
    interactionRouter.setGridRoot(el)
  },
  { immediate: true },
)

// Register tooltip handler with the interaction router
useNuGridTooltipHandler(props, interactionRouter, {
  tableApi: computed(() => tableApi),
  columns: propsColumns,
})

// Split contexts - feature-based injection points
provide('nugrid-core', {
  tableRef,
  rootRef,
  tableApi,
  ui,
  propsUi: computed(() => props.ui),
  hasFooter,
  rows,
  rowSlot: (slots as any).row,
  // NuGrid-owned state refs — direct updates bypass the engine
  columnPinningState,
  expandedState,
  rowSelectionState,
  paginationState,
})

provide('nugrid-drag', {
  dragFns,
  rowDragFns,
  rowDragOptions,
})

provide('nugrid-focus', {
  focusFns,
  cellEditingFns,
})

provide('nugrid-cell-type-registry', cellTypeRegistry)

provide('nugrid-resize', {
  handleResizeStart,
  handleGroupResizeStart,
  resizingGroupId,
  resizingColumnId,
  manuallyResizedColumns,
  columnSizingState,
})

provide('nugrid-virtualization', {
  virtualizer,
  virtualizationEnabled,
  virtualRowItems,
  measuredVirtualSizes,
  getVirtualItemHeight,
  stickyOffsets,
  stickyEnabled,
  showHeaders,
})

provide('nugrid-grouping', {
  groupingFns,
})

provide('nugrid-summary', {
  hasSummaries: aggregateFns.hasSummaries,
  groupSummariesEnabled,
  grandTotalsConfig,
  grandTotals: aggregateFns.grandTotals,
  groupTotals: aggregateFns.groupTotals,
  summaryColumns: aggregateFns.summaryColumns,
  getGroupSummaryValue,
  getGrandTotalValue,
})

provide('nugrid-performance', {
  headerGroups,
  headerGroupsLength,
  footerGroups,
  allLeafColumns,
  getVisibleCells,
  shouldHaveBorder,
})

// Search highlight color mapping
const HIGHLIGHT_COLOR_CLASSES: Record<string, string> = {
  primary: '', // Use theme default
  // Nuxt UI's semantic colours follow the app's theme (and any design system mapped onto it)
  secondary: 'bg-secondary/20 dark:bg-secondary/30',
  success: 'bg-success/20 dark:bg-success/30',
  info: 'bg-info/20 dark:bg-info/30',
  warning: 'bg-warning/20 dark:bg-warning/30',
  error: 'bg-error/20 dark:bg-error/30',
  neutral: 'bg-inverted/15',
  // Literal colours, for callers who asked for that exact colour
  yellow: 'bg-yellow-200 dark:bg-yellow-500/30',
  green: 'bg-green-200 dark:bg-green-500/30',
  blue: 'bg-blue-200 dark:bg-blue-500/30',
  orange: 'bg-orange-200 dark:bg-orange-500/30',
  red: 'bg-red-200 dark:bg-red-500/30',
}
const BASE_HIGHLIGHT_CLASSES = 'text-inherit rounded-sm px-0.5 -mx-0.5'

// Compute search highlight class based on props
const searchHighlightClass = computed(() => {
  const searchOpts = props.search
  const themed = (preset?: string) =>
    ui.value.searchHighlight?.({ class: [preset, props.ui?.searchHighlight] }) ?? ''
  if (!searchOpts || searchOpts === true) {
    // Use theme default for primary color
    return themed()
  }
  const color = searchOpts.highlightColor ?? 'primary'
  if (color === 'primary') {
    // Use theme default
    return themed()
  }
  // Check if it's a known preset: its colour merges over the theme's, and the ui prop still applies
  const presetClass = HIGHLIGHT_COLOR_CLASSES[color]
  if (presetClass !== undefined) {
    return themed(`${presetClass} ${BASE_HIGHLIGHT_CLASSES}`)
  }
  // Custom class - use as-is (user provides full styling)
  return color
})

provide('nugrid-ui-config', {
  sortIcons: computed(() => props.columnDefaults?.sortIcons),
  scrollbarClass,
  scrollbarThemeClass,
  scrollbarAttr,
  getColumnMenuItems: computed(() => props.columnDefaults?.menu?.items),
  showColumnVisibility: computed(() => props.columnDefaults?.menu?.visibilityToggle ?? true),
  columnMenuButton: computed(() => props.columnDefaults?.menu?.button),
  wrapText: computed(() => props.columnDefaults?.wrapText ?? false),
  checkboxTheme,
  autoSizeMode: autosizeFns.autoSizeMode,
  fillMode: usePropWithDefault(props, 'layout', 'fillMode'),
  resizeMode,
  // Search theme slots
  searchPanel: computed(() => ui.value.searchPanel?.({ class: props.ui?.searchPanel }) ?? ''),
  searchInput: computed(() => ui.value.searchInput?.({ class: props.ui?.searchInput }) ?? ''),
  searchHighlight: searchHighlightClass,
})

provide('nugrid-validation', {
  // Expose validation error display settings so editors can inject without prop wiring
  showErrors: computed(() => cellEditingFns.showValidationErrors.value),
  icon: computed(() => cellEditingFns.validationIcon.value),
})

provide('nugrid-enter-behavior', cellEditingFns.enterBehavior)
provide('nugrid-stale-sort-columns', staleColumns)
provide('nugrid-clear-stale-sort', clearStale)

// SpreadsheetNav: provide boolean flag for editors (ArrowLeft/Right cursor-aware nav)
const spreadsheetNavEnabled = computed(() => !!props.spreadsheetNav)
provide('nugrid-spreadsheet-nav', spreadsheetNavEnabled)

provide('nugrid-row-interactions', {
  rowInteractions,
  rowSelectionMode: rowSelectionModeRef,
})

provide('nugrid-interaction-router', {
  interactionRouter,
})

// Provide cell slots for NuGridCellContent to use
// Filter slots to only include those ending with '-cell'
const cellSlots = Object.fromEntries(
  Object.entries(slots).filter(([name]) => name.endsWith('-cell')),
)
provide('nugrid-cell-slots', cellSlots)

// Provide the centralized event emitter (created earlier so composables can use it)
provide(NUGRID_EVENTS_KEY, eventEmitter)

provide('nugrid-multi-row', {
  enabled: computed(() => {
    if (props.multiRow === false) return false
    return props.multiRow?.enabled ?? false
  }),
  rowCount: computed(() => {
    if (props.multiRow === false) return 1
    return props.multiRow?.rowCount ?? 1
  }),
  alignColumns: computed(() => {
    if (props.multiRow === false) return false
    return props.multiRow?.alignColumns ?? false
  }),
  row0Columns: computed(() => {
    // Get all visible columns that belong to row 0
    const allColumns = tableApi.getAllLeafColumns().filter((col: any) => col.getIsVisible())
    return allColumns
      .filter((col: any) => (col.columnDef.row ?? 0) === 0)
      .map((col: any) => ({
        id: col.id,
        width: col.getSize(),
        minWidth: col.columnDef.minSize ?? 50,
        pinned: col.getIsPinned() || false,
        column: col,
      }))
  }),
})

const addRowContext: NuGridAddRowContext<T> = {
  showAddNewRow,
  addRowPosition,
  addRowState,
  addNewText,
  indicatorSlot: slots['add-row-indicator'] as NuGridAddRowContext<T>['indicatorSlot'],
  isAddRowRow,
  isEmptyGroupPlaceholder: (row) => isEmptyGroupPlaceholder(row.original),
  finalizeAddRow,
  resetAddRow,
  isFinalizing: addRowIsFinalizing,
  finalizingRowId: addRowFinalizingRowId,
  valueVersion: addRowValueVersion,
  triggerValueUpdate: addRowTriggerValueUpdate,
  addRowTransitioning,
}

provide('nugrid-add-row', addRowContext)

// Animation (handles both config and row animation execution)
// Watch `rows` (sorted/filtered output) not `data` (raw input) so sorting triggers animation
const animationContext = useNuGridAnimation(props, {
  rootRef: rootElement,
  rows,
  animationClass: computed(() => ui.value.rowAnimation?.({ class: props.ui?.rowAnimation }) ?? ''),
})
provide('nugrid-animation', animationContext)

// Paging
const pagingContext = useNuGridPaging({
  props,
  tableApi,
  paginationState,
  rootRef: rootElement,
  totalRowCount: computed(() => orderedRows.value.length),
  eventEmitter,
})
provide('nugrid-paging', pagingContext)

// Register paging keyboard handler
const pagingKeyboardHandler = createPagingKeyboardHandler<T>(pagingContext)
interactionRouter.registerKeyboardHandler(pagingKeyboardHandler)

// Search
// Use wrapperRef instead of rootElement because the search panel is a sibling to the grid,
// both contained within the wrapper div. This ensures focus detection works when the
// search input has focus (which is outside the grid root but inside the wrapper).
const searchContext = useNuGridSearch({
  props,
  tableApi,
  globalFilterState,
  interactionRouter,
  isEditing: computed(() => editingCellRef.value !== null),
  gridRoot: computed(() => wrapperRef.value),
  focusFns,
  onFocusFirstResult: () => {
    // Focus the first cell when search results return
    // Uses focusFnsRef.value since focusFns is set up after this call
    const focus = focusFnsRef.value
    if (!focus) return

    const filteredRows = tableApi.getFilteredRowModel().rows
    if (filteredRows.length === 0) return

    const firstRow = filteredRows[0]
    if (!firstRow) return

    const query = globalFilterState.value?.toLowerCase() ?? ''

    // Find which column contains the match (for cell focus mode)
    let matchColumnIndex = focus.findFirstFocusableColumn(firstRow)
    if (query) {
      const visibleCells = firstRow.getVisibleCells()
      for (let i = 0; i < visibleCells.length; i++) {
        const cell = visibleCells[i]
        if (!cell) continue
        // Skip columns that don't allow global filtering
        if (cell.column.columnDef.enableGlobalFilter === false) continue
        // Check if this cell's value contains the search query
        const value = cell.getValue()
        if (value != null && String(value).toLowerCase().includes(query)) {
          matchColumnIndex = i
          break
        }
      }
    }

    if (matchColumnIndex >= 0) {
      // Must set focused cell state AND focus the DOM element
      focus.setFocusedCell({ rowIndex: 0, columnIndex: matchColumnIndex })
      focus.focusCell(firstRow, 0, matchColumnIndex)
    }
  },
})
provide('nugrid-search', searchContext)

// Scroll state for LazyCell components
provide('nugrid-scroll-state', {
  ...scrollState,
  containerRef: rootElement,
})

// Initialize focus on first cell when data loads (for keyboard navigation)
useNuGridFocusInit(props, focusFns, groupingFns?.navigableRows ?? rows)

// Emit ready event after grid is fully initialized
onMounted(() => {
  nextTick(() => {
    // Apply any pending column sizing ratios from restored state
    // This must happen after the resize composable has initialized
    statePersistence.applyPendingRatios()
    emit('ready')
  })
})

// Excel export method
// Can be called as: excelExport(), excelExport('filename'), excelExport('filename', 'sheetName'), or excelExport(options)
const excelExport = async (
  filenameOrOptions?: string | NuGridExcelExportOptions,
  sheetName?: string,
): Promise<void> => {
  // Build options from arguments
  const options: NuGridExcelExportOptions =
    typeof filenameOrOptions === 'string'
      ? { filename: filenameOrOptions, ...(sheetName ? { sheetName } : {}) }
      : (filenameOrOptions ?? {})

  const isGrouped = tableApi.getState().grouping?.length > 0
  const columnsToExport = props.columns ?? []

  // Dynamic import to avoid SSR issues with write-excel-file
  const { exportGroupedToExcel, exportToExcel } = await import('../utils/excelExport')

  if (isGrouped) {
    await exportGroupedToExcel(tableApi, columnsToExport, options)
  } else {
    await exportToExcel(tableApi, columnsToExport, options)
  }
}

/**
 * Get the original data objects of all selected rows
 */
function getSelectedRows<TRow extends T = T>(): TRow[] {
  if (!tableApi) return []
  return tableApi.getSelectedRowModel().rows.map((row: Row<T>) => row.original as TRow)
}

// Column pinning helper methods — NuGrid owns pinning state directly
const pinColumn = (columnId: string, side: 'left' | 'right') => {
  const currentPinning = columnPinningState.value
  const newPinning = { ...currentPinning }

  // Remove from opposite side if present
  const oppositeSide = side === 'left' ? 'right' : 'left'
  if (newPinning[oppositeSide]) {
    newPinning[oppositeSide] = newPinning[oppositeSide].filter((id) => id !== columnId)
  }

  // Add to the desired side if not already there
  if (!newPinning[side]) {
    newPinning[side] = []
  }
  if (!newPinning[side].includes(columnId)) {
    newPinning[side] = [...newPinning[side], columnId]
  }

  columnPinningState.value = newPinning
}

const unpinColumn = (columnId: string) => {
  const currentPinning = columnPinningState.value
  const newPinning = {
    left: currentPinning.left?.filter((id) => id !== columnId) || [],
    right: currentPinning.right?.filter((id) => id !== columnId) || [],
  }

  columnPinningState.value = newPinning
}

const isPinned = (columnId: string): 'left' | 'right' | false => {
  const pinning = columnPinningState.value
  if (pinning.left?.includes(columnId)) return 'left'
  if (pinning.right?.includes(columnId)) return 'right'
  return false
}

const getPinnedColumns = () => {
  const pinning = columnPinningState.value
  return {
    left: pinning.left || [],
    right: pinning.right || [],
  }
}

defineExpose({
  get $el() {
    return rootRef.value?.$el
  },
  tableRef,
  tableApi,
  autoSizeColumns: autosizeFns.autoSizeColumns,
  autoSizeColumn: autosizeFns.autoSizeColumn,
  autosizeReady: autosizeFns.autosizeReady,
  getState: statePersistence.getState,
  setState: statePersistence.setState,
  clearState: () => {
    statePersistence.clearState()
    manuallyResizedColumns.value = new Set()
  },
  addRowState,
  excelExport,
  getSelectedRows,
  // Paging methods
  pagingGoToPage: (page: number) => pagingContext.setPageIndex(page),
  pagingGetCurrentPage: () => pagingContext.pageIndex.value,
  pagingGetPageSize: () => pagingContext.pageSize.value,
  pagingGetTotalPages: () => pagingContext.totalPages.value,
  // Column pinning methods
  pinColumn,
  unpinColumn,
  isPinned,
  getPinnedColumns,
  // Focus methods
  focusRowById: focusFns.focusRowById,
  // Search methods
  searchFocus: () => searchContext.focusSearchInput(),
  searchSetQuery: (query: string) => searchContext.setQuery(query),
  searchClear: () => searchContext.clear(),
  searchGetQuery: () => searchContext.searchQuery.value,
  searchIsActive: () => searchContext.isSearching.value,
  // SpreadsheetNav inter-grid methods
  spreadsheetFocusFirstRow(columnIndex: number, startEditingMode = false) {
    const rowsList = groupingFns?.navigableRows?.value ?? rows.value
    if (rowsList.length === 0) return
    const firstRow = rowsList[0]
    if (!firstRow) return
    const visibleCells = firstRow.getVisibleCells()
    const clampedCol =
      columnIndex < 0 ? visibleCells.length - 1 : Math.min(columnIndex, visibleCells.length - 1)
    focusFns.setFocusedCell({ rowIndex: 0, columnIndex: clampedCol })
    focusFns.focusCell(firstRow, 0, clampedCol, false, () => {
      if (startEditingMode) {
        const cell = visibleCells[clampedCol]
        if (cell && cellEditingFns.isCellEditable(firstRow, cell)) {
          nextTick(() =>
            cellEditingFns.startEditing(firstRow, cell, undefined, {
              rowIndex: 0,
              cellIndex: clampedCol,
            }),
          )
        }
      }
    })
    nextTick(() => wrapperRef.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  },
  spreadsheetFocusLastRow(columnIndex: number, startEditingMode = false) {
    const rowsList = groupingFns?.navigableRows?.value ?? rows.value
    if (rowsList.length === 0) return
    const lastRowIndex = rowsList.length - 1
    const lastRow = rowsList[lastRowIndex]
    if (!lastRow) return
    const visibleCells = lastRow.getVisibleCells()
    const clampedCol =
      columnIndex < 0 ? visibleCells.length - 1 : Math.min(columnIndex, visibleCells.length - 1)
    focusFns.setFocusedCell({ rowIndex: lastRowIndex, columnIndex: clampedCol })
    focusFns.focusCell(lastRow, lastRowIndex, clampedCol, false, () => {
      if (startEditingMode) {
        const cell = visibleCells[clampedCol]
        if (cell && cellEditingFns.isCellEditable(lastRow, cell)) {
          nextTick(() =>
            cellEditingFns.startEditing(lastRow, cell, undefined, {
              rowIndex: lastRowIndex,
              cellIndex: clampedCol,
            }),
          )
        }
      }
    })
    nextTick(() => wrapperRef.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  },
})

const childGrid = computed(() => {
  if (gridMode === 'splitgroup') return NuGridSplitGroup
  if (gridMode === 'group') return NuGridGroup
  return NuGridBase
})
</script>

<template>
  <div ref="wrapperRef" class="nugrid-wrapper flex h-full w-full flex-col">
    <NuGridSearchPanel v-if="searchContext.showPanel.value" class="shrink-0" />
    <div class="nugrid-grid-container min-h-0 min-w-0 shrink grow">
      <component :is="childGrid">
        <template v-for="(_, name) in $slots" #[name]="slotProps" :key="name">
          <slot :name="name" v-bind="slotProps as any" />
        </template>
      </component>
    </div>
    <NuGridPaging v-if="pagingContext.showPanel.value" class="shrink-0" />
  </div>
  <NuGridTooltip />
</template>

<style>
/* Global cursor styles during resize/drag operations */
body.is-resizing-column {
  cursor: col-resize !important;
  user-select: none !important;
}

body.is-resizing-column * {
  cursor: col-resize !important;
  user-select: none !important;
}

/* Ensure cursor is visible - use a dark cursor for light backgrounds */
body.is-resizing-column {
  cursor:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath fill='%23000000' d='M11 2v20h2V2h-2zm-2 4H5v12h4V6zm10 0h-4v12h4V6z'/%3E%3C/svg%3E")
      12 12,
    col-resize !important;
}

@media (prefers-color-scheme: dark) {
  body.is-resizing-column {
    cursor:
      url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'%3E%3Cpath fill='%23ffffff' d='M11 2v20h2V2h-2zm-2 4H5v12h4V6zm10 0h-4v12h4V6z'/%3E%3C/svg%3E")
        12 12,
      col-resize !important;
  }
}

body.is-dragging-column {
  cursor: move !important;
  user-select: none !important;
}

body.is-dragging-column-outside,
body.is-dragging-row-outside {
  cursor: no-drop !important;
  user-select: none !important;
}

body.is-dragging-row {
  cursor: grabbing !important;
  user-select: none !important;
}

/* Visual indicators when dragging outside table (no-drop zone) */
body.is-dragging-column-outside div[data-dragging='true'],
body.is-dragging-row-outside [data-tbody] > div[data-dragging='true'] {
  opacity: 0.3;
  background-color: rgba(239, 68, 68, 0.2);
  outline: 2px dashed rgba(239, 68, 68, 0.6);
  outline-offset: -2px;
  cursor: no-drop !important;
}
</style>
