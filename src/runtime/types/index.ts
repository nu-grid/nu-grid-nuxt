// ============================================================================
// PUBLIC API TYPES
// These types are part of the stable public API for nu-grid users.
// ============================================================================

// Add Row (public types re-exported from internal location)
export type { NuGridAddRowFinalizeResult, NuGridAddRowState } from './_internal/contexts/add-row'

// Action Menu (public types only)
export type { NuGridActionMenuItem, NuGridActionMenuOptions } from './action-menu'

// Autosize
export type { NuGridAutosize } from './autosize'

// Cell Types System (public API for custom cell types and editors)
// Import from '#nu-grid/cells' for creating custom cell types
export type {
  // Cell editor types
  NuGridCellEditorEmits,
  NuGridCellEditorProps,
  // Cell type system types
  NuGridCellRenderContext,
  NuGridCellType,
  NuGridCellTypeContext,
  NuGridCellTypeKeyboardResult,
  NuGridFilterConfig,
  NuGridFilterContext,
  NuGridFilterOperator,
  NuGridRendererConfig,
  NuGridValidationResult,
} from './cells'

// Column
export type {
  NuGridAggregateType,
  NuGridCellContext,
  NuGridColumn,
  NuGridColumnMenuItem,
  NuGridColumnMenuItemsCallback,
  NuGridColumnSummary,
  NuGridHeaderContext,
  NuGridSummaryFormatContext,
} from './column'

// Drag and Drop
export type { RowDragEvent } from './drag-drop'

// Events
export type {
  NUGRID_EVENTS_KEY,
  // Click events
  NuGridCellClickEvent,
  // Editing lifecycle events
  NuGridCellEditingCancelledEvent,
  NuGridCellEditingStartedEvent,
  NuGridCellValueChangedEvent,
  // Event emitter
  NuGridEventEmitter,
  // State change events
  NuGridFilterChangedEvent,
  // Focus events
  NuGridFocusedCellChangedEvent,
  NuGridFocusedRowChangedEvent,
  // Keyboard events
  NuGridKeydownEvent,
  NuGridPageChangedEvent,
  NuGridRowClickEvent,
  NuGridSortChangedEvent,
} from './events'

// Grouping
export type { NuGridGroupingOptions } from './grouping'

// Option Groups
export type {
  NuGridActionsOptions,
  NuGridAnimationOptions,
  NuGridAnimationPreset,
  NuGridAutoSizeStrategy,
  NuGridColumnMenuOptions,
  NuGridColumnMenuPreset,
  NuGridColumnPlacement,
  NuGridEditingOptions,
  NuGridExcelExportOptions,
  NuGridFillMode,
  NuGridFocusOptions,
  NuGridGrandTotalsConfig,
  NuGridLayoutMode,
  NuGridLayoutOptions,
  NuGridLookupItem,
  NuGridLookupOptions,
  NuGridMultiRowOptions,
  NuGridPagingOptions,
  NuGridResizeMode,
  NuGridSearchOptions,
  NuGridSelectionOptions,
  NuGridSortOptions,
  NuGridSpreadsheetNavOptions,
  NuGridStateOptions,
  NuGridStatePart,
  NuGridStorageType,
  NuGridSummaryOptions,
  NuGridTooltipOptions,
} from './option-groups'

// Props
export type { NuGridProps, NuGridScrollbars } from './props'

// Row
export type { NuGridRow } from './row'

// Row Selection (public types only)
export type { NuGridRowSelectOptions } from './row-selection'

// Slots
export type { NuGridCellSlotProps, NuGridSlots } from './slots'

// Sort Icon
export type { NuGridSortIcon } from './sort-icon'

// State Types (NuGrid-owned, re-exported for convenience)
// These are used in NuGridStateSnapshot and various v-models
export type {
  ColumnFiltersState,
  ColumnPinningState,
  PaginationState,
  RowSelectionState,
  SortingState,
} from './state-types'

// Table Data (NuGrid-owned generic constraint)
export type { TableData } from './table-data'

// Theme
export type { NuGridTheme, NuGridThemeDefinition } from './theme'

// Validation (public types only)
export type {
  NuGridOnInvalid,
  NuGridShowErrors,
  NuGridValidateOn,
  NuGridValidationOptions,
} from './validation'
