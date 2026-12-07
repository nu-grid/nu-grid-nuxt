import type { Ref } from 'vue'

import { computed, onMounted, onUpdated, ref } from 'vue'

import type { ColumnSizingState, Table } from '../../engine'
import type { NuGridFillMode } from '../../types/option-groups'
import type { TableData } from '../../types/table-data'

import { getFillMinWidth } from './column-flex-style'

interface FillMinWidthOptions {
  useCssFlexDistribution: boolean
  manuallyResizedColumns: Set<string>
  columnSizing?: ColumnSizingState
  fillMode?: NuGridFillMode
}

/**
 * Minimum width for the grid's base in fill mode.
 * The base fills the container but never gets narrower than its columns, so when they don't fit,
 * every row spans the full scroll width and pinned cells stay in view.
 * Returns undefined outside fill mode.
 */
export function useNuGridFillMinWidth<T extends TableData>(
  tableApi: Table<T>,
  tableRef: Ref<HTMLElement | null>,
  flexStyleOptions: Ref<FillMinWidthOptions>,
  rowDragEnabled: () => boolean,
) {
  // The row drag handle sits outside the columns; measured because each theme sizes it differently
  const rowDragHandleWidth = ref(0)

  function measureRowDragHandle() {
    const width =
      flexStyleOptions.value.useCssFlexDistribution && rowDragEnabled()
        ? (tableRef.value?.querySelector<HTMLElement>('[data-row-drag-handle]')?.offsetWidth ?? 0)
        : 0
    if (width !== rowDragHandleWidth.value) rowDragHandleWidth.value = width
  }

  onMounted(measureRowDragHandle)
  onUpdated(measureRowDragHandle)

  return computed(() => {
    if (!flexStyleOptions.value.useCssFlexDistribution) return undefined
    const columns = getFillMinWidth(tableApi.getVisibleLeafColumns(), flexStyleOptions.value)
    return `${columns + rowDragHandleWidth.value}px`
  })
}
