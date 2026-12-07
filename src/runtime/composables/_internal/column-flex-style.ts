import type { Column, ColumnSizingState, Header } from '../../engine'
import type { NuGridFillMode } from '../../types/option-groups'

interface ColumnDefWithFlex {
  grow?: boolean
  widthPercentage?: number
  size?: number
  minSize?: number
  maxSize?: number
}

interface FlexStyleOptions {
  /** Whether CSS flex distribution is enabled (autoSize === 'fill') */
  useCssFlexDistribution: boolean
  /** Set of column IDs that have been manually resized */
  manuallyResizedColumns: Set<string>
  /** Column sizing state (for SSR - detects restored sizing) */
  columnSizing?: ColumnSizingState
  /** How fill treats each column's `size`: 'fit' (default) may shrink below it, 'grow' never does */
  fillMode?: NuGridFillMode
}

/**
 * Flex style for a growable column in fill mode.
 * - 'fit': starts from zero and shares the container, shrinking down to `minSize`
 * - 'grow': starts from the column's size, never shrinks below it, and shares any extra space
 */
function getGrowableFlexStyle(
  columnDef: ColumnDefWithFlex,
  size: number,
  fillMode: NuGridFillMode | undefined,
): Record<string, string | number> {
  const minSize = columnDef.minSize ?? 50
  const maxSize = columnDef.maxSize
  const flexGrow = columnDef.widthPercentage ?? 1
  const maxWidth: Record<string, string> =
    maxSize && maxSize < Number.MAX_SAFE_INTEGER ? { maxWidth: `${maxSize}px` } : {}

  if (fillMode === 'grow') {
    const floor = Math.max(minSize, size)
    return {
      flexGrow,
      flexShrink: 0,
      flexBasis: `${floor}px`,
      minWidth: `${floor}px`,
      ...maxWidth,
    }
  }

  return {
    flexGrow,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: `${minSize}px`,
    ...maxWidth,
  }
}

/**
 * Smallest width, in pixels, the fill-mode columns can lay out in: pinned, fixed and resized
 * columns at their size, growable columns at their floor ('grow') or `minSize` ('fit').
 * The grid's base is never narrower than this, so when the columns don't fit the container
 * every row spans the full scroll width and the grid scrolls sideways with pinned columns in view.
 */
export function getFillMinWidth<T>(columns: Column<T>[], options: FlexStyleOptions): number {
  const { manuallyResizedColumns, columnSizing, fillMode } = options
  let total = 0
  for (const column of columns) {
    const columnDef = column.columnDef as ColumnDefWithFlex
    const hasBeenResized =
      manuallyResizedColumns.has(column.id) ||
      (columnSizing !== undefined && column.id in columnSizing)
    if (column.getIsPinned() || hasBeenResized) {
      total += column.getSize()
    } else if (columnDef.grow === false) {
      total += columnDef.size ?? column.getSize()
    } else {
      const minSize = columnDef.minSize ?? 50
      total += fillMode === 'grow' ? Math.max(minSize, columnDef.size ?? column.getSize()) : minSize
    }
  }
  // Measured widths are sub-pixel; rounding down keeps a grid that exactly fits from scrolling
  return Math.floor(total)
}

/**
 * Get style object for a header with flex distribution support.
 * In fill mode, uses flex distribution instead of fixed widths.
 * Respects column-level `grow` and `widthPercentage` properties.
 * Once a column is manually resized, it switches to fixed width.
 */
export function getFlexHeaderStyle<T>(
  header: Header<T>,
  options: FlexStyleOptions,
): Record<string, string | number> {
  const { useCssFlexDistribution, manuallyResizedColumns, columnSizing, fillMode } = options
  const isPinned = header.column.getIsPinned()
  const columnDef = header.column.columnDef as ColumnDefWithFlex
  const minSize = columnDef.minSize ?? 50
  const grow = columnDef.grow
  const fixedSize = columnDef.size ?? header.getSize()
  // Check both runtime Set and persisted columnSizing state (for SSR)
  const hasBeenResized =
    manuallyResizedColumns.has(header.column.id) ||
    (columnSizing !== undefined && header.column.id in columnSizing)

  // Pinned columns always use fixed width
  if (isPinned) {
    return {
      width: `${header.getSize()}px`,
      minWidth: `${header.getSize()}px`,
      maxWidth: `${header.getSize()}px`,
    }
  }

  // fill mode: use flex with min/max constraints
  if (useCssFlexDistribution) {
    // grow: false OR manually resized = fixed width, no flex participation
    if (grow === false || hasBeenResized) {
      const size = hasBeenResized ? header.getSize() : fixedSize
      return {
        width: `${size}px`,
        minWidth: `${minSize}px`,
        maxWidth: `${size}px`,
        flexShrink: 0,
      }
    }

    // widthPercentage provides weighted flex-grow
    return getGrowableFlexStyle(columnDef, fixedSize, fillMode)
  }

  // Default: fixed widths from columnSizing
  return {
    width: `${header.getSize()}px`,
    minWidth: `${header.getSize()}px`,
    maxWidth: `${header.getSize()}px`,
  }
}

/**
 * Get style object for a cell with flex distribution support.
 * Mirrors the header style logic for consistent column widths.
 */
export function getFlexCellStyle<T>(
  column: Column<T>,
  options: FlexStyleOptions,
): Record<string, string | number> {
  const { useCssFlexDistribution, manuallyResizedColumns, columnSizing, fillMode } = options
  const isPinned = column.getIsPinned()
  const columnDef = column.columnDef as ColumnDefWithFlex
  const minSize = columnDef.minSize ?? 50
  const grow = columnDef.grow
  const fixedSize = columnDef.size ?? column.getSize()
  // Check both runtime Set and persisted columnSizing state (for SSR)
  const hasBeenResized =
    manuallyResizedColumns.has(column.id) ||
    (columnSizing !== undefined && column.id in columnSizing)

  // Pinned columns always use fixed width
  if (isPinned) {
    const size = `${column.getSize()}px`
    return { width: size, minWidth: size, maxWidth: size }
  }

  // fill mode: use flex with min/max constraints
  if (useCssFlexDistribution) {
    if (grow === false || hasBeenResized) {
      const size = hasBeenResized ? column.getSize() : fixedSize
      return {
        width: `${size}px`,
        minWidth: `${minSize}px`,
        maxWidth: `${size}px`,
        flexShrink: 0,
      }
    }

    return getGrowableFlexStyle(columnDef, fixedSize, fillMode)
  }

  // Default: fixed widths from columnSizing
  return {
    width: `${column.getSize()}px`,
    minWidth: `${column.getSize()}px`,
    maxWidth: `${column.getSize()}px`,
  }
}
