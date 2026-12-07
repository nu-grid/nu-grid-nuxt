import type { Ref } from 'vue'

import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'

import type { ColumnSizingInfoState, ColumnSizingState, Header, Table } from '../../engine'
import type { NuGridProps } from '../../types'
import type { TableData } from '../../types/table-data'

import { usePropWithDefault } from '../../config/_internal'
import { calculateProportionalSizes } from '../../utils/columnSizingFns'

function isTouchStartEvent(e: unknown): e is TouchEvent {
  return (e as TouchEvent).type === 'touchstart'
}

/**
 * Column resize functionality with cursor locking
 */
export function useNuGridColumnResize<T extends TableData>(
  props: NuGridProps<T>,
  tableApi: Table<T>,
  tableRef: Ref<HTMLElement | null>,
  columnSizingState: Ref<ColumnSizingState>,
  columnSizingInfoState: Ref<ColumnSizingInfoState>,
) {
  // Resolved autoSize using defaults (so fill mode works even when not explicitly set)
  const autoSize = usePropWithDefault(props, 'layout', 'autoSize')

  // Track which group is currently being resized (for visual feedback)
  const resizingGroupId = ref<string | null>(null)
  const resizingColumnId = ref<string | null>(null)

  // Track columns that have been manually resized by the user
  // Used to switch from CSS flex to fixed width after user resize
  const manuallyResizedColumns = ref<Set<string>>(new Set())

  // Fill-mode widths captured from the DOM rather than set by a person, by column id.
  // Those columns sit in manuallyResizedColumns (so they render fixed), but are released and
  // re-measured whenever the column layout or container changes. A column stops counting as
  // captured once anything else (a drag, setState, v-model) writes a different width.
  const autoSizedWidths = new Map<string, number>()

  function captureAutoSizedWidths(columnIds: string[]): void {
    for (const id of columnIds) {
      const width = columnSizingState.value[id]
      if (width !== undefined) autoSizedWidths.set(id, width)
    }
  }

  function isAutoSized(columnId: string): boolean {
    const width = autoSizedWidths.get(columnId)
    return width !== undefined && columnSizingState.value[columnId] === width
  }

  // Store initial sizes when resize starts to detect actual size changes
  const resizeStartSizes = new Map<string, number>()

  /**
   * Sync specific columns' actual DOM widths to columnSizing state.
   * This prevents "jump" when switching from flex to fixed width during resize.
   * Uses getBoundingClientRect for sub-pixel precision to minimize visual jump.
   *
   * IMPORTANT: We measure from BODY CELLS (not headers) because headers and cells
   * are in separate flex containers and can have different widths. Measuring from
   * cells ensures the content doesn't jump when switching to fixed width mode.
   */
  function syncColumnWidthsFromDOM(columnIds: string[]): void {
    if (!tableRef.value) return

    const newSizing: Record<string, number> = {}

    // First, try to find body cells (more stable for content alignment)
    const tbody = tableRef.value.querySelector('[data-tbody]')
    const firstRow = tbody?.querySelector('[data-row-id]')

    for (const columnId of columnIds) {
      let measuredWidth = 0

      // Prefer measuring from first body row cell (content columns)
      if (firstRow) {
        const bodyCell = firstRow.querySelector(`[data-column-id="${columnId}"]`) as HTMLElement
        if (bodyCell) {
          const rect = bodyCell.getBoundingClientRect()
          measuredWidth = rect.width
        }
      }

      // Fallback to header if no body cell found
      if (measuredWidth === 0) {
        const headerCell = tableRef.value!.querySelector(
          `[data-column-id="${columnId}"]`,
        ) as HTMLElement
        if (headerCell) {
          const rect = headerCell.getBoundingClientRect()
          measuredWidth = rect.width
        }
      }

      if (measuredWidth > 0) {
        newSizing[columnId] = measuredWidth
      }
    }

    if (Object.keys(newSizing).length > 0) {
      columnSizingState.value = { ...columnSizingState.value, ...newSizing }
    }
  }

  // Track if state was restored (skip initial sync in that case)
  let stateWasRestored = false

  /**
   * Sync all flex columns' widths from DOM.
   * This prevents header/cell width mismatch caused by sub-pixel flex distribution
   * differences between separate flex containers (thead row vs tbody row).
   *
   * @param forceSync - If true, always sync from DOM (used for container resize).
   *                    If false, skip if state was already restored from persistence.
   */
  function syncInitialFlexWidths(forceSync = false): void {
    if (autoSize.value !== 'fill') return
    if (!tableRef.value) return

    // Skip entirely if state was already restored via ratios (unless forced)
    if (stateWasRestored && !forceSync) {
      stateWasRestored = false
      return
    }

    // On initial load (not forced), check if we have restored sizing from state persistence
    // Mark restored columns as manually resized, then fall through to measure remaining flex columns
    if (!forceSync) {
      const currentSizing = columnSizingState.value
      const restoredColumnIds = Object.keys(currentSizing)
      if (restoredColumnIds.length > 0) {
        manuallyResizedColumns.value = new Set(restoredColumnIds)
        // Don't return — fall through to measure remaining flex columns
        // so we avoid a mixed flex/fixed layout
      }
    }

    const allColumns = tableApi.getVisibleLeafColumns()
    const flexColumns = allColumns
      .filter((col) => {
        const colDef = col.columnDef as { grow?: boolean }
        // Only sync columns that are flex (grow !== false) AND not already manually resized
        return colDef.grow !== false && !manuallyResizedColumns.value.has(col.id)
      })
      .map((col) => col.id)

    if (flexColumns.length === 0) return

    // Sync DOM widths to columnSizing state
    syncColumnWidthsFromDOM(flexColumns)

    // Merge with existing manually resized columns (preserves restored columns)
    manuallyResizedColumns.value = new Set([...manuallyResizedColumns.value, ...flexColumns])
    captureAutoSizedWidths(flexColumns)
  }

  /**
   * Release the widths captured from the DOM so those columns go back to flex,
   * leaving widths a person set (by dragging or restored state) in place.
   */
  function clearAutoSizedColumns(): void {
    if (autoSizedWidths.size === 0) return
    const sizing = { ...columnSizingState.value }
    const resized = new Set(manuallyResizedColumns.value)
    for (const id of autoSizedWidths.keys()) {
      if (!isAutoSized(id)) continue
      delete sizing[id]
      resized.delete(id)
    }
    autoSizedWidths.clear()
    manuallyResizedColumns.value = resized
    columnSizingState.value = sizing
  }

  /**
   * Get the current container width for percentage calculations
   */
  function getContainerWidth(): number {
    if (!tableRef.value) return 0
    const rootEl = tableRef.value.parentElement
    return rootEl?.getBoundingClientRect().width ?? 0
  }

  /**
   * Convert current pixel sizing to percentage ratios
   * Returns a map of columnId -> ratio (0-1)
   */
  function getSizingAsRatios(): Record<string, number> {
    const containerWidth = getContainerWidth()
    if (containerWidth === 0) return {}

    const currentSizing = columnSizingState.value
    const ratios: Record<string, number> = {}

    for (const [columnId, pixelWidth] of Object.entries(currentSizing)) {
      if (isAutoSized(columnId)) continue
      ratios[columnId] = pixelWidth / containerWidth
    }

    return ratios
  }

  /**
   * Column sizing without the widths captured from the DOM, which only reflect the layout at
   * the time and would freeze those columns if restored.
   */
  function getPersistableSizing(): ColumnSizingState {
    if (autoSizedWidths.size === 0) return columnSizingState.value
    const sizing: ColumnSizingState = {}
    for (const [columnId, width] of Object.entries(columnSizingState.value)) {
      if (!isAutoSized(columnId)) sizing[columnId] = width
    }
    return sizing
  }

  /**
   * Apply sizing from percentage ratios
   * Converts ratios back to pixels based on current container width
   */
  function applySizingFromRatios(ratios: Record<string, number>): void {
    const containerWidth = getContainerWidth()
    if (containerWidth === 0) return

    const pixelSizing: Record<string, number> = {}
    const columnIds: string[] = []

    for (const [columnId, ratio] of Object.entries(ratios)) {
      pixelSizing[columnId] = Math.round(ratio * containerWidth)
      columnIds.push(columnId)
    }

    if (Object.keys(pixelSizing).length > 0) {
      // Mark that state was restored to skip initial flex sync
      stateWasRestored = true

      // Apply pixel sizing
      columnSizingState.value = { ...columnSizingState.value, ...pixelSizing }

      // Mark these columns as manually resized so they use fixed widths
      manuallyResizedColumns.value = new Set([...manuallyResizedColumns.value, ...columnIds])
      for (const id of columnIds) autoSizedWidths.delete(id)
    }
  }

  /**
   * Apply restored column sizing (in pixels) and mark columns as manually resized
   */
  function applyRestoredSizing(sizing: Record<string, number>): void {
    if (Object.keys(sizing).length === 0) return

    // Mark that state was restored to skip initial flex sync
    stateWasRestored = true

    // Mark these columns as manually resized so they use fixed widths
    manuallyResizedColumns.value = new Set([
      ...manuallyResizedColumns.value,
      ...Object.keys(sizing),
    ])
    for (const id of Object.keys(sizing)) autoSizedWidths.delete(id)
  }

  // Track container width to detect resize
  let lastContainerWidth = 0
  let resizeObserver: ResizeObserver | null = null
  let rafId: number | null = null

  function handleContainerResize(entries: ResizeObserverEntry[]) {
    const entry = entries[0]
    if (!entry) return

    const newWidth = entry.contentRect.width
    // Only re-sync if width actually changed significantly (more than 1px)
    if (Math.abs(newWidth - lastContainerWidth) > 1) {
      lastContainerWidth = newWidth

      // Use rAF for immediate but batched updates
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
      }
      rafId = requestAnimationFrame(() => {
        rafId = null
        if (autoSize.value === 'fill') {
          // Let captured columns flex again; widths a person dragged stay put
          clearAutoSizedColumns()
        } else {
          // Reset manually resized columns to allow flex recalculation
          manuallyResizedColumns.value = new Set()
          // Also clear columnSizing state so flex can recalculate (SSR check uses this)
          columnSizingState.value = {}
        }
        // Wait for flex to recalculate, then sync widths
        nextTick(() => {
          syncInitialFlexWidths(true) // Force sync on container resize
        })
      })
    }
  }

  // Set once the initial sync has run, so layout changes before then are left to it
  let initialSyncDone = false

  // Sync flex column widths after initial render to prevent header/cell mismatch
  onMounted(() => {
    // Use double nextTick to ensure DOM is fully rendered including virtualized content
    nextTick(() => {
      nextTick(() => {
        syncInitialFlexWidths()
        initialSyncDone = true

        // Set up ResizeObserver to re-sync on container resize
        if (tableRef.value && typeof ResizeObserver !== 'undefined') {
          // Find the root container (parent of tableRef)
          const rootEl = tableRef.value.parentElement
          if (rootEl) {
            lastContainerWidth = rootEl.getBoundingClientRect().width
            resizeObserver = new ResizeObserver(handleContainerResize)
            resizeObserver.observe(rootEl)
          }
        }
      })
    })
  })

  // Re-sync when autoSize mode changes to 'fill'
  watch(autoSize, (newValue, oldValue) => {
    if (newValue === 'fill' && oldValue !== 'fill') {
      // Reset manually resized columns and re-sync
      manuallyResizedColumns.value = new Set()
      autoSizedWidths.clear()
      nextTick(() => {
        nextTick(() => {
          syncInitialFlexWidths()
        })
      })
    }
  })

  // In fill mode, re-measure captured widths when the visible columns, or a column's grow
  // or size, change: a column that grew to fill the space goes back to its own size once
  // more columns arrive.
  watch(
    () =>
      tableApi
        .getVisibleLeafColumns()
        .map((col) => {
          const colDef = col.columnDef as { grow?: boolean; size?: number }
          return `${col.id}:${colDef.grow}:${colDef.size}`
        })
        .join('|'),
    () => {
      if (autoSize.value !== 'fill' || !initialSyncDone) return
      clearAutoSizedColumns()
      nextTick(() => {
        nextTick(() => {
          syncInitialFlexWidths(true)
        })
      })
    },
  )

  // Clean up ResizeObserver
  onUnmounted(() => {
    if (resizeObserver) {
      resizeObserver.disconnect()
      resizeObserver = null
    }
    if (rafId !== null) {
      cancelAnimationFrame(rafId)
    }
  })

  const columnResizeMode = props.columnSizingOptions?.columnResizeMode ?? 'onChange'
  const columnResizeDirection = props.columnSizingOptions?.columnResizeDirection

  function getResizeHandler(header: Header<T>) {
    if (props.layout?.resizeMode === 'shift') {
      return createShiftResizeHandler(
        header,
        tableApi,
        columnSizingState,
        columnSizingInfoState,
        columnResizeMode,
        columnResizeDirection,
      )
    }
    return createStandardResizeHandler(
      header,
      tableApi,
      columnSizingState,
      columnSizingInfoState,
      columnResizeMode,
      columnResizeDirection,
    )
  }

  function handleResizeStart(event: MouseEvent | TouchEvent, header: Header<T>) {
    const resizeHandler = getResizeHandler(header)

    if (resizeHandler) {
      event.stopPropagation()
      document.body.classList.add('is-resizing-column')
      resizingColumnId.value = header.column.id

      // For fill mode, sync actual DOM widths to columnSizing BEFORE switching to fixed width.
      // This prevents "jump" when the flex-rendered width differs from the stored columnSizing value.
      if (autoSize.value === 'fill') {
        // Sync ALL flex columns' widths to freeze the entire row layout.
        // This prevents other flex columns from redistributing when we switch some to fixed.
        const allColumns = tableApi.getVisibleLeafColumns()
        const columnsToSync = allColumns
          .filter((col) => {
            const colDef = col.columnDef as { grow?: boolean }
            // Only sync flex columns (grow !== false) that haven't been manually resized yet
            return colDef.grow !== false && !manuallyResizedColumns.value.has(col.id)
          })
          .map((col) => col.id)

        // Sync DOM widths to columnSizing (this updates getSize() return values)
        syncColumnWidthsFromDOM(columnsToSync)
        captureAutoSizedWidths(columnsToSync)

        // Mark the resized column (and next column in shift mode) as manually resized
        const newSet = new Set(manuallyResizedColumns.value)
        newSet.add(header.column.id)

        // In shift mode, also mark the next column as manually resized
        if (props.layout?.resizeMode === 'shift') {
          const currentIndex = allColumns.findIndex((col) => col.id === header.column.id)
          if (currentIndex >= 0 && currentIndex < allColumns.length - 1) {
            const nextColumn = allColumns[currentIndex + 1]
            if (nextColumn) {
              newSet.add(nextColumn.id)
            }
          }
        }

        manuallyResizedColumns.value = newSet
      }

      // Record initial size AFTER syncing (so it reflects actual DOM width)
      resizeStartSizes.set(header.column.id, header.column.getSize())

      // For shift resize mode, also track the next column since it will be affected
      if (props.layout?.resizeMode === 'shift') {
        const allColumns = tableApi.getVisibleLeafColumns()
        const currentIndex = allColumns.findIndex((col) => col.id === header.column.id)
        if (currentIndex >= 0 && currentIndex < allColumns.length - 1) {
          const nextColumn = allColumns[currentIndex + 1]
          if (nextColumn) {
            resizeStartSizes.set(nextColumn.id, nextColumn.getSize())
          }
        }
      }

      resizeHandler(event)
    }
  }

  function handleGroupResizeStart(event: MouseEvent | TouchEvent, header: Header<T>) {
    // Only handle group headers (colSpan > 1)
    if (header.colSpan <= 1) {
      return handleResizeStart(event, header)
    }

    event.stopPropagation()
    document.body.classList.add('is-resizing-column')
    resizingColumnId.value = null
    resizingGroupId.value = header.id

    // Record initial sizes for all leaf columns in the group
    const leafHeaders = header.getLeafHeaders()
    for (const leafHeader of leafHeaders) {
      resizeStartSizes.set(leafHeader.column.id, leafHeader.column.getSize())
    }

    const resizeHandler = createGroupResizeHandler(
      header,
      tableApi,
      columnSizingState,
      columnSizingInfoState,
      columnResizeMode,
      columnResizeDirection,
    )
    resizeHandler(event)
  }

  function handleResizeEnd() {
    document.body.classList.remove('is-resizing-column')

    // Check if any columns actually changed size and mark them as manually resized
    for (const [columnId, startSize] of resizeStartSizes) {
      const column = tableApi.getColumn(columnId)
      if (column) {
        const currentSize = column.getSize()
        // Only mark as manually resized if size actually changed (with small tolerance)
        if (Math.abs(currentSize - startSize) > 1) {
          manuallyResizedColumns.value = new Set([...manuallyResizedColumns.value, columnId])
        }
      }
    }
    resizeStartSizes.clear()

    resizingColumnId.value = null
    resizingGroupId.value = null
  }

  // Add global event listeners for mouseup and touchend to remove cursor lock
  onMounted(() => {
    document.addEventListener('mouseup', handleResizeEnd)
    document.addEventListener('touchend', handleResizeEnd)
  })

  onUnmounted(() => {
    document.body.classList.remove('is-resizing-column')
    resizeStartSizes.clear()
    document.removeEventListener('mouseup', handleResizeEnd)
    document.removeEventListener('touchend', handleResizeEnd)
  })

  return {
    handleResizeStart,
    handleGroupResizeStart,
    handleResizeEnd,
    resizingGroupId,
    resizingColumnId,
    manuallyResizedColumns,
    // State persistence helpers
    getContainerWidth,
    getSizingAsRatios,
    getPersistableSizing,
    applySizingFromRatios,
    applyRestoredSizing,
  }
}

/**
 * Shift resize handler - redistributes size changes to adjacent columns
 * to maintain the total table width
 */
export function createShiftResizeHandler<TData>(
  header: Header<TData>,
  table: Table<TData>,
  columnSizingState: Ref<ColumnSizingState>,
  columnSizingInfoState: Ref<ColumnSizingInfoState>,
  resizeMode: 'onChange' | 'onEnd' = 'onChange',
  resizeDirection?: 'ltr' | 'rtl',
): (event: MouseEvent | TouchEvent) => void {
  return (e: MouseEvent | TouchEvent) => {
    const column = table.getColumn(header.column.id)
    const canResize = column?.getCanResize()

    if (!column || !canResize) {
      return
    }

    ;(e as any).persist?.()

    if (isTouchStartEvent(e)) {
      // Don't respond to multiple touches
      if (e.touches && e.touches.length > 1) {
        return
      }
    }

    const startSize = header.getSize()

    const allColumns = table.getVisibleLeafColumns()
    const currentColumnIndex = allColumns.findIndex((col) => col.id === column.id)

    const followingColumns = allColumns.slice(currentColumnIndex + 1)

    const columnSizingStart: [string, number][] = [
      [column.id, column.getSize()],
      ...followingColumns.map((col) => [col.id, col.getSize()] as [string, number]),
    ]

    const clientX = isTouchStartEvent(e)
      ? Math.round(e.touches[0]!.clientX)
      : (e as MouseEvent).clientX

    const updateOffset = (eventType: 'move' | 'end', clientXPos?: number) => {
      if (typeof clientXPos !== 'number') {
        return
      }

      const deltaDirection = resizeDirection === 'rtl' ? -1 : 1
      const deltaOffset = (clientXPos - clientX) * deltaDirection

      const currentSize = column.getSize()

      const desiredSize = Math.max(
        column.columnDef.minSize ?? 20,
        Math.min(startSize + deltaOffset, column.columnDef.maxSize ?? Number.MAX_SAFE_INTEGER),
      )

      // Calculate the delta from current size to desired size
      const deltaFromCurrent = desiredSize - currentSize

      // Shift resizing: only the immediately following column is resized
      // This maintains table width by adjusting the next column in the opposite direction
      let constrainedNewSize = desiredSize
      if (followingColumns.length > 0 && deltaFromCurrent !== 0) {
        // Get the immediately following column (the next one)
        const nextColumn = followingColumns[0]

        // Safety check: if nextColumn is null/undefined, don't allow resize
        if (!nextColumn) {
          constrainedNewSize = currentSize
        } else {
          // Check if the next column is resizable
          const nextColumnResizable = nextColumn.columnDef.enableResizing !== false

          if (!nextColumnResizable) {
            // Next column cannot be resized, so don't allow this resize
            constrainedNewSize = currentSize
          } else {
            const nextColumnSize = nextColumn.getSize()
            const nextMinSize = nextColumn.columnDef.minSize ?? 20
            const nextMaxSize = nextColumn.columnDef.maxSize ?? Number.MAX_SAFE_INTEGER

            // When growing the resized column (positive delta), next column must shrink
            if (deltaFromCurrent > 0) {
              // Maximum we can grow is limited by how much the next column can shrink
              const maxNextCanShrink = Math.max(0, nextColumnSize - nextMinSize)

              // Add epsilon check for floating point precision
              if (maxNextCanShrink < 1) {
                // Next column is at or near its minimum, don't allow growth
                constrainedNewSize = currentSize
              } else {
                // Constrain growth to what the next column can provide
                constrainedNewSize = Math.min(desiredSize, currentSize + maxNextCanShrink)
              }
            } else if (deltaFromCurrent < 0) {
              // When shrinking the resized column (negative delta), next column must grow
              const maxNextCanGrow = Math.max(0, nextMaxSize - nextColumnSize)

              // Add epsilon check for floating point precision
              if (maxNextCanGrow < 1) {
                // Next column is at or near its maximum, don't allow shrinking
                constrainedNewSize = currentSize
              } else {
                // Constrain shrinking to what the next column can accommodate
                constrainedNewSize = Math.max(desiredSize, currentSize - maxNextCanGrow)
              }
            }
          }
        }
      }

      // Calculate final actual delta from current size
      const actualDelta = constrainedNewSize - currentSize

      // Apply shift resizing: adjust only the immediately following column
      if (followingColumns.length > 0 && actualDelta !== 0) {
        const newColumnSizing: Record<string, number> = {}
        newColumnSizing[column.id] = constrainedNewSize

        // Only adjust the immediately following column (shift resizing behavior)
        const nextColumn = followingColumns[0]
        // Safety check: if nextColumn is null/undefined, don't allow resize
        if (nextColumn) {
          const nextColumnCurrentSize = nextColumn.getSize()

          // The next column changes by exactly the opposite amount
          // No additional constraints here - we already constrained actualDelta above
          const nextColumnNewSize = nextColumnCurrentSize - actualDelta

          newColumnSizing[nextColumn.id] = nextColumnNewSize
        }

        columnSizingInfoState.value = {
          ...columnSizingInfoState.value,
          startOffset: clientX,
          startSize,
          deltaOffset: constrainedNewSize - startSize, // Store cumulative delta from start
          deltaPercentage: (constrainedNewSize - startSize) / startSize,
          isResizingColumn: column.id,
          columnSizingStart,
        }

        if (resizeMode !== 'onEnd' || eventType === 'end') {
          columnSizingState.value = { ...columnSizingState.value, ...newColumnSizing }
        }
      }
    }

    const onMove = (clientXPos?: number) => updateOffset('move', clientXPos)

    const onEnd = (clientXPos?: number) => {
      updateOffset('end', clientXPos)

      columnSizingInfoState.value = {
        ...columnSizingInfoState.value,
        isResizingColumn: false,
        startOffset: null,
        startSize: null,
        deltaOffset: null,
        deltaPercentage: null,
        columnSizingStart: [],
      }
    }

    const contextDocument = typeof document !== 'undefined' ? document : undefined

    const mouseEvents = {
      moveHandler: (e: MouseEvent) => onMove(e.clientX),
      upHandler: (e: MouseEvent) => {
        contextDocument?.removeEventListener('mousemove', mouseEvents.moveHandler)
        contextDocument?.removeEventListener('mouseup', mouseEvents.upHandler)
        onEnd(e.clientX)
      },
    }

    const touchEvents = {
      moveHandler: (e: TouchEvent) => {
        if (e.cancelable) {
          e.preventDefault()
          e.stopPropagation()
        }
        onMove(e.touches[0]!.clientX)
        return false
      },
      upHandler: (e: TouchEvent) => {
        contextDocument?.removeEventListener('touchmove', touchEvents.moveHandler)
        contextDocument?.removeEventListener('touchend', touchEvents.upHandler)
        if (e.cancelable) {
          e.preventDefault()
          e.stopPropagation()
        }
        onEnd(e.touches[0]?.clientX)
      },
    }

    const passiveIfSupported = { passive: false }

    if (isTouchStartEvent(e)) {
      contextDocument?.addEventListener('touchmove', touchEvents.moveHandler, passiveIfSupported)
      contextDocument?.addEventListener('touchend', touchEvents.upHandler, passiveIfSupported)
    } else {
      contextDocument?.addEventListener('mousemove', mouseEvents.moveHandler, passiveIfSupported)
      contextDocument?.addEventListener('mouseup', mouseEvents.upHandler, passiveIfSupported)
    }

    columnSizingInfoState.value = {
      ...columnSizingInfoState.value,
      startOffset: clientX,
      startSize,
      deltaOffset: 0,
      deltaPercentage: 0,
      isResizingColumn: column.id,
      columnSizingStart,
    }
  }
}

/**
 * Custom resize handler for column groups that resizes all leaf columns proportionately
 */
export function createGroupResizeHandler<TData>(
  header: Header<TData>,
  table: Table<TData>,
  columnSizingState: Ref<ColumnSizingState>,
  columnSizingInfoState: Ref<ColumnSizingInfoState>,
  resizeMode: 'onChange' | 'onEnd' = 'onChange',
  resizeDirection?: 'ltr' | 'rtl',
): (event: MouseEvent | TouchEvent) => void {
  return (e: MouseEvent | TouchEvent) => {
    ;(e as any).persist?.()

    if (isTouchStartEvent(e)) {
      // Don't respond to multiple touches
      if (e.touches && e.touches.length > 1) {
        return
      }
    }

    // Get all leaf headers under this group header
    const leafHeaders = header.getLeafHeaders()

    // Filter to only resizable columns and collect their initial sizes
    const resizableLeafColumns: Array<{
      id: string
      initialSize: number
      minSize: number
      maxSize: number
      proportion: number
    }> = []

    let totalInitialSize = 0

    for (const leafHeader of leafHeaders) {
      const column = table.getColumn(leafHeader.column.id)
      if (!column || column.columnDef.enableResizing === false) {
        continue
      }

      const size = leafHeader.getSize()
      totalInitialSize += size

      resizableLeafColumns.push({
        id: column.id,
        initialSize: size,
        minSize: column.columnDef.minSize ?? 20,
        maxSize: column.columnDef.maxSize ?? Number.MAX_SAFE_INTEGER,
        proportion: 0, // Will be calculated after we know the total
      })
    }

    // If no resizable columns, nothing to do
    if (resizableLeafColumns.length === 0 || totalInitialSize === 0) {
      return
    }

    // Calculate proportions
    for (const col of resizableLeafColumns) {
      col.proportion = col.initialSize / totalInitialSize
    }

    const startGroupSize = totalInitialSize

    const clientX = isTouchStartEvent(e)
      ? Math.round(e.touches[0]!.clientX)
      : (e as MouseEvent).clientX

    const columnSizingStart: [string, number][] = resizableLeafColumns.map((col) => [
      col.id,
      col.initialSize,
    ])

    const updateOffset = (eventType: 'move' | 'end', clientXPos?: number) => {
      if (typeof clientXPos !== 'number') {
        return
      }

      const deltaDirection = resizeDirection === 'rtl' ? -1 : 1
      const deltaOffset = (clientXPos - clientX) * deltaDirection

      // Calculate desired new group size
      const desiredGroupSize = startGroupSize + deltaOffset

      // Calculate the minimum and maximum possible group size based on column constraints
      let minGroupSize = 0
      let maxGroupSize = 0
      for (const col of resizableLeafColumns) {
        minGroupSize += col.minSize
        maxGroupSize += col.maxSize
      }

      // Constrain the group size
      const constrainedGroupSize = Math.max(minGroupSize, Math.min(desiredGroupSize, maxGroupSize))

      // Calculate the actual delta from the start
      const actualDelta = constrainedGroupSize - startGroupSize

      if (actualDelta === 0 && eventType === 'move') {
        return
      }

      // Distribute the delta proportionately to all columns
      const newColumnSizing: Record<string, number> = {}

      // First pass: calculate ideal sizes
      const idealSizes: number[] = []
      for (const col of resizableLeafColumns) {
        const idealSize = col.initialSize + actualDelta * col.proportion
        idealSizes.push(idealSize)
      }

      // Second pass: constrain sizes and track any overflow/underflow
      let overflow = 0
      const constrainedSizes: number[] = []

      for (let i = 0; i < resizableLeafColumns.length; i++) {
        const col = resizableLeafColumns[i]!
        const idealSize = idealSizes[i]!

        if (idealSize < col.minSize) {
          constrainedSizes.push(col.minSize)
          overflow += idealSize - col.minSize
        } else if (idealSize > col.maxSize) {
          constrainedSizes.push(col.maxSize)
          overflow += idealSize - col.maxSize
        } else {
          constrainedSizes.push(idealSize)
        }
      }

      // Third pass: redistribute any overflow to columns that can still adjust
      // This handles cases where some columns hit their min/max constraints
      if (Math.abs(overflow) > 0.5) {
        // Find columns that can still adjust
        for (let iteration = 0; iteration < 3 && Math.abs(overflow) > 0.5; iteration++) {
          const adjustableColumns: number[] = []
          let adjustableTotal = 0

          for (let i = 0; i < resizableLeafColumns.length; i++) {
            const col = resizableLeafColumns[i]!
            const currentSize = constrainedSizes[i]!

            if (overflow < 0) {
              // Need to shrink: can this column shrink more?
              if (currentSize > col.minSize) {
                adjustableColumns.push(i)
                adjustableTotal += col.proportion
              }
            } else {
              // Need to grow: can this column grow more?
              if (currentSize < col.maxSize) {
                adjustableColumns.push(i)
                adjustableTotal += col.proportion
              }
            }
          }

          if (adjustableColumns.length === 0 || adjustableTotal === 0) {
            break
          }

          // Distribute overflow proportionately among adjustable columns
          for (const idx of adjustableColumns) {
            const col = resizableLeafColumns[idx]!
            const share = (col.proportion / adjustableTotal) * overflow

            const newSize = constrainedSizes[idx]! + share

            if (newSize < col.minSize) {
              overflow += newSize - col.minSize
              constrainedSizes[idx] = col.minSize
            } else if (newSize > col.maxSize) {
              overflow += newSize - col.maxSize
              constrainedSizes[idx] = col.maxSize
            } else {
              constrainedSizes[idx] = newSize
              overflow -= share
            }
          }
        }
      }

      // Apply the constrained sizes
      for (let i = 0; i < resizableLeafColumns.length; i++) {
        const col = resizableLeafColumns[i]!
        newColumnSizing[col.id] = Math.round(constrainedSizes[i]!)
      }

      // Update column sizing info (using the first column's id as the "resizing" column for UI purposes)
      columnSizingInfoState.value = {
        ...columnSizingInfoState.value,
        startOffset: clientX,
        startSize: startGroupSize,
        deltaOffset: actualDelta,
        deltaPercentage: actualDelta / startGroupSize,
        isResizingColumn: header.id, // Use header.id for group identification
        columnSizingStart,
      }

      if (resizeMode !== 'onEnd' || eventType === 'end') {
        columnSizingState.value = { ...columnSizingState.value, ...newColumnSizing }
      }
    }

    // Use requestAnimationFrame to batch updates for smoother dragging
    let rafId: number | null = null
    let pendingClientX: number | null = null

    const onMove = (clientXPos?: number) => {
      if (typeof clientXPos !== 'number') return

      pendingClientX = clientXPos

      // Cancel any pending RAF to avoid stacking updates
      if (rafId !== null) return

      rafId = requestAnimationFrame(() => {
        rafId = null
        if (pendingClientX !== null) {
          updateOffset('move', pendingClientX)
        }
      })
    }

    const onEnd = (clientXPos?: number) => {
      // Cancel any pending animation frame
      if (rafId !== null) {
        cancelAnimationFrame(rafId)
        rafId = null
      }

      // Apply final position immediately
      updateOffset('end', clientXPos ?? pendingClientX ?? undefined)

      columnSizingInfoState.value = {
        ...columnSizingInfoState.value,
        isResizingColumn: false,
        startOffset: null,
        startSize: null,
        deltaOffset: null,
        deltaPercentage: null,
        columnSizingStart: [],
      }
    }

    const contextDocument = typeof document !== 'undefined' ? document : undefined

    const mouseEvents = {
      moveHandler: (e: MouseEvent) => onMove(e.clientX),
      upHandler: (e: MouseEvent) => {
        contextDocument?.removeEventListener('mousemove', mouseEvents.moveHandler)
        contextDocument?.removeEventListener('mouseup', mouseEvents.upHandler)
        onEnd(e.clientX)
      },
    }

    const touchEvents = {
      moveHandler: (e: TouchEvent) => {
        if (e.cancelable) {
          e.preventDefault()
          e.stopPropagation()
        }
        onMove(e.touches[0]!.clientX)
        return false
      },
      upHandler: (e: TouchEvent) => {
        contextDocument?.removeEventListener('touchmove', touchEvents.moveHandler)
        contextDocument?.removeEventListener('touchend', touchEvents.upHandler)
        if (e.cancelable) {
          e.preventDefault()
          e.stopPropagation()
        }
        onEnd(e.touches[0]?.clientX)
      },
    }

    const passiveIfSupported = { passive: false }

    if (isTouchStartEvent(e)) {
      contextDocument?.addEventListener('touchmove', touchEvents.moveHandler, passiveIfSupported)
      contextDocument?.addEventListener('touchend', touchEvents.upHandler, passiveIfSupported)
    } else {
      contextDocument?.addEventListener('mousemove', mouseEvents.moveHandler, passiveIfSupported)
      contextDocument?.addEventListener('mouseup', mouseEvents.upHandler, passiveIfSupported)
    }

    // Initial sizing info setup
    columnSizingInfoState.value = {
      ...columnSizingInfoState.value,
      startOffset: clientX,
      startSize: startGroupSize,
      deltaOffset: 0,
      deltaPercentage: 0,
      isResizingColumn: header.id,
      columnSizingStart,
    }
  }
}

/**
 * Standard resize handler — replaces TanStack's header.getResizeHandler().
 * Uses proportional resizing: all leaf columns under a header scale by the same percentage.
 */
export function createStandardResizeHandler<TData>(
  header: Header<TData>,
  table: Table<TData>,
  columnSizingState: Ref<ColumnSizingState>,
  columnSizingInfoState: Ref<ColumnSizingInfoState>,
  resizeMode: 'onChange' | 'onEnd' = 'onChange',
  resizeDirection?: 'ltr' | 'rtl',
): (event: MouseEvent | TouchEvent) => void {
  return (e: MouseEvent | TouchEvent) => {
    const column = table.getColumn(header.column.id)
    const canResize = column?.getCanResize()

    if (!column || !canResize) {
      return
    }

    ;(e as any).persist?.()

    if (isTouchStartEvent(e)) {
      if (e.touches && e.touches.length > 1) {
        return
      }
    }

    const startSize = header.getSize()

    const columnSizingStart: [string, number][] = header
      ? header.getLeafHeaders().map((d) => [d.column.id, d.column.getSize()])
      : [[column.id, column.getSize()]]

    const clientX = isTouchStartEvent(e)
      ? Math.round(e.touches[0]!.clientX)
      : (e as MouseEvent).clientX

    let newColumnSizing: Record<string, number> = {}

    const updateOffset = (eventType: 'move' | 'end', clientXPos?: number) => {
      if (typeof clientXPos !== 'number') {
        return
      }

      const deltaDirection = resizeDirection === 'rtl' ? -1 : 1
      const startOffset = columnSizingInfoState.value.startOffset ?? clientX
      const deltaOffset = (clientXPos - startOffset) * deltaDirection
      const deltaPercentage = Math.max(
        deltaOffset / (columnSizingInfoState.value.startSize ?? startSize),
        -0.999999,
      )

      newColumnSizing = calculateProportionalSizes(
        columnSizingInfoState.value.columnSizingStart ?? columnSizingStart,
        deltaPercentage,
      )

      columnSizingInfoState.value = {
        ...columnSizingInfoState.value,
        deltaOffset,
        deltaPercentage,
      }

      if (resizeMode === 'onChange' || eventType === 'end') {
        columnSizingState.value = { ...columnSizingState.value, ...newColumnSizing }
      }
    }

    const onMove = (clientXPos?: number) => updateOffset('move', clientXPos)

    const onEnd = (clientXPos?: number) => {
      updateOffset('end', clientXPos)

      columnSizingInfoState.value = {
        ...columnSizingInfoState.value,
        isResizingColumn: false,
        startOffset: null,
        startSize: null,
        deltaOffset: null,
        deltaPercentage: null,
        columnSizingStart: [],
      }
    }

    const contextDocument = typeof document !== 'undefined' ? document : undefined

    const mouseEvents = {
      moveHandler: (e: MouseEvent) => onMove(e.clientX),
      upHandler: (e: MouseEvent) => {
        contextDocument?.removeEventListener('mousemove', mouseEvents.moveHandler)
        contextDocument?.removeEventListener('mouseup', mouseEvents.upHandler)
        onEnd(e.clientX)
      },
    }

    const touchEvents = {
      moveHandler: (e: TouchEvent) => {
        if (e.cancelable) {
          e.preventDefault()
          e.stopPropagation()
        }
        onMove(e.touches[0]!.clientX)
        return false
      },
      upHandler: (e: TouchEvent) => {
        contextDocument?.removeEventListener('touchmove', touchEvents.moveHandler)
        contextDocument?.removeEventListener('touchend', touchEvents.upHandler)
        if (e.cancelable) {
          e.preventDefault()
          e.stopPropagation()
        }
        onEnd(e.touches[0]?.clientX)
      },
    }

    const passiveIfSupported = { passive: false }

    if (isTouchStartEvent(e)) {
      contextDocument?.addEventListener('touchmove', touchEvents.moveHandler, passiveIfSupported)
      contextDocument?.addEventListener('touchend', touchEvents.upHandler, passiveIfSupported)
    } else {
      contextDocument?.addEventListener('mousemove', mouseEvents.moveHandler, passiveIfSupported)
      contextDocument?.addEventListener('mouseup', mouseEvents.upHandler, passiveIfSupported)
    }

    columnSizingInfoState.value = {
      ...columnSizingInfoState.value,
      startOffset: clientX,
      startSize,
      deltaOffset: 0,
      deltaPercentage: 0,
      columnSizingStart,
      isResizingColumn: column.id,
    }
  }
}
