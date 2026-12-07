import theme from '#build/ui/table'

export const nuGridTheme = {
  ...theme,
  slots: {
    ...theme.slots,
    // Root container - extends base with height to fill parent container
    // min-h-0 and min-w-0 allow shrinking in flex contexts (overrides default min-height/width: auto)
    // Without min-w-0, the root expands to fit content instead of scrolling horizontally
    // isolate scopes the grid's sticky header, group row and pinned-cell z-indexes to the grid,
    // so they never compete with the host page's own layers (e.g. a sticky page header)
    root: 'relative isolate overflow-auto h-full min-h-0 min-w-0',
    // style the checkboxes to match compact theme
    checkboxBase: '',
    checkboxIndicator: '',
    checkboxContainer: '',
    checkboxIcon: '',
    // Base slots with div mode styles merged in - pb-3 provides space for horizontal scrollbar
    // overflow-visible! overrides Nuxt UI table's overflow-clip, allowing content to extend for horizontal scrolling
    base: 'flex flex-col pb-3 w-max min-w-0 overflow-visible!',
    // Scrollbar styling - uses tailwind-scrollbar plugin
    scrollbar:
      'scrollbar-thin scrollbar-track-transparent scrollbar-thumb-(--ui-border-accented) hover:scrollbar-thumb-(--ui-text-dimmed) scrollbar-thumb-rounded',
    th: 'flex shrink-0 items-stretch p-0! group text-left rtl:text-right text-sm font-semibold text-highlighted py-2 first:rounded-l-lg last:rounded-r-lg border-y border-default first:border-l last:border-r',
    td: 'flex shrink-0 items-center overflow-hidden p-4 whitespace-nowrap text-sm text-muted outline-none! focus-visible:outline-none! border-b border-default',
    // Rows paint --nugrid-row-bg and set it per state, so pinned cells can repaint the same colour
    tr: 'flex bg-[color:var(--nugrid-row-bg,transparent)] outline-none! focus-visible:outline-none!',
    loading: 'flex-1',
    empty: 'flex-1',
    separator: 'flex-1 h-0',
    // Additional NuGrid-specific slots
    rowDragHandle: 'flex shrink-0 items-center justify-center px-2 w-10 min-w-10 max-w-10',
    colResizeHandle:
      'flex items-center justify-center w-4 h-full cursor-col-resize select-none touch-none opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200 hover:bg-primary/10 [&:hover_.col-resizer]:bg-primary/80',
    colResizer: 'w-0.5 h-3/5 rounded-sm transition-colors duration-200 bg-(--ui-border-accented) col-resizer',
    rowDragHeaderHandle: 'shrink-0 w-10 min-w-10 max-w-10',
    // px-4 matches td's p-4, so header labels line up with the cell text beneath them (px-3 sat 4px left).
    thInner: 'flex flex-1 items-center px-4 py-2 truncate',
    sortHandle:
      'flex shrink-0 items-center px-1 cursor-pointer select-none opacity-100 hover:text-primary transition-opacity duration-200',
    sortHandleHover:
      'flex shrink-0 items-center px-1 cursor-pointer select-none text-dimmed opacity-0 group-hover:opacity-100 focus-within:opacity-100 hover:text-primary transition-opacity duration-200',
    sortHandleStale: 'text-warning',
    rowDragIcon: 'inline-block w-4 h-4',
    headerContainer: 'relative flex items-stretch w-full h-full',
    headerControls: 'absolute right-0 inset-y-0 flex items-center z-10 bg-inherit',
    // Compact header overlay — applied to inner wrapper, not headerControls itself.
    // Changing headerControls class after mount causes a browser reflow gap bug,
    // so compact styling uses a nested element with static classes.
    headerControlsCompact:
      'flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 has-[[data-state=open]]:opacity-100 min-w-max z-20 transition-opacity duration-200',
    columnMenu: 'flex items-center px-1 transition-opacity duration-200',
    footerContent: 'w-full truncate',
    groupHeader:
      'flex items-stretch cursor-pointer bg-primary/10 hover:bg-primary/15 transition-colors',
    // Split group gap - visual spacing between groups
    splitGroupGap: 'h-4 bg-default',
    groupHeaderLeft:
      'sticky left-0 z-50 flex items-center gap-3 px-4 py-3 border-b-0 border-l-4 border-primary',
    groupIcon: 'shrink-0 w-5 h-5 text-primary transition-transform',
    groupLabel: 'text-sm font-medium text-muted',
    groupHeaderSpacer: 'flex-1',
    collapsedHeaderCell:
      'flex shrink-0 items-center overflow-hidden px-3 py-2 border-r border-default/50',
    collapsedText: 'w-full truncate text-sm italic text-muted',
    expandedText: 'w-full truncate text-sm text-muted',
    stickyGroupHeader: 'sticky top-0 z-30 bg-default',
    stickyColumnHeader: 'sticky top-0 z-20 bg-default',
    // Column group header styling (for multi-level headers)
    thGroup:
      'group flex shrink-0 items-stretch overflow-hidden p-0! bg-elevated border-b-2 border-primary/30',
    thGroupInner:
      'flex flex-1 items-center px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted',
    // Editor container slots - control the wrapper around editors in edit mode
    editorContainer: '-ml-3 w-full',
    editorContainerBoolean: 'w-full',
    editorContainerTextarea: 'absolute inset-0 -mx-2.5 -my-2',
    // Editor validation error styling
    editorErrorRing: 'ring-error ring-1',
    validationPopoverContent: 'p-2 text-xs',
    validationPopoverInner: 'flex items-center gap-1.5 text-error',
    // Multi-row layout slots
    multiRowHeaderRow: 'flex flex-row',
    multiRowContainer: 'flex flex-col outline-none',
    multiRowDragHandle: 'flex items-center justify-center self-stretch',
    multiRowContent: 'flex flex-col flex-1 min-w-0',
    visualRow: 'flex flex-row',
    // Aligned mode layout slots
    alignedLayout: 'flex flex-row flex-1 min-w-0',
    alignedPinnedLeft: 'flex flex-row shrink-0 sticky left-0 z-10 bg-elevated',
    alignedPinnedRight: 'flex flex-row shrink-0 sticky right-0 z-10 bg-elevated',
    alignedContent: 'flex flex-col flex-1 min-w-0',
    alignedFiller: 'bg-transparent',
    // Row animation slot - uses CSS variables --nugrid-animation-duration and --nugrid-animation-easing
    // Override this slot to customize the animation effect (e.g., different keyframes or timing)
    rowAnimation: 'animate-nugrid-refresh',
    // Add row indicator - shown when add row is idle (not focused or editing)
    addRowIndicator:
      'absolute inset-0 flex items-center px-3 pointer-events-none text-sm text-muted z-10',
    // Search panel styling
    searchPanel: 'flex items-center gap-2 px-4 py-2 border-b border-default bg-elevated',
    searchInput: 'w-full min-w-[200px] max-w-sm',
    // Search highlight styling for matching text in cells (uses primary color by default)
    searchHighlight: 'text-inherit bg-primary/20 dark:bg-primary/30 rounded-sm px-0.5 -mx-0.5',
  },
  variants: {
    ...theme.variants,
    // Replaces Nuxt UI's translucent bg-default/75: pinned cells paint their row's background
    // (nugrid-pinned in the compound variant below)
    pinned: {
      true: {
        th: 'sticky',
        td: 'sticky',
      },
    },
    // Override Nuxt UI's virtualize variant to prevent overflow-clip on base
    virtualize: {
      false: {
        base: '', // Don't add overflow-clip - we use overflow-visible in base slot
        tbody: 'divide-y divide-default',
      },
      true: {},
    },
    gridFocused: {
      true: {},
      false: {},
    },
    focusCell: {
      true: {
        td: 'z-1 shadow-[inset_2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_-2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_-2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent)]',
      },
      false: {},
    },
    focusRow: {
      true: {
        tr: '[--nugrid-row-bg:color-mix(in_oklab,var(--ui-primary)_10%,transparent)] ring-2 ring-inset ring-primary/50',
        td: 'bg-primary/10',
      },
      false: {},
    },
    rowInvalid: {
      true: {
        td: 'bg-error/10 text-error dark:bg-error/20',
      },
      false: {},
    },
    hasLeftBorder: {
      true: {},
    },
    hasRightBorder: {
      true: {},
    },
    activeRow: {
      true: {
        td: 'bg-primary/5!',
      },
      false: {},
    },
    colResizing: {
      true: {
        colResizeHandle: 'opacity-100! bg-primary/20',
        colResizer: 'bg-primary w-1',
      },
      false: {
        colResizeHandle: '',
        colResizer: '',
      },
    },
    colDraggable: {
      true: {
        thInner: 'transition-transform duration-300 ease-in-out',
      },
    },
    colSortable: {
      true: {
        thInner: 'cursor-pointer',
      },
    },
    // compactHeader variant removed — now uses data-[compact] attribute in base slot
    // to avoid TV class regeneration after mount (causes browser reflow gap bug)
    colDragging: {
      true: {
        th: 'bg-primary/10 opacity-50 transition-[opacity,background-color] duration-200 ease-linear',
      },
    },
    colDropTarget: {
      true: {
        th: 'bg-primary/5! data-[drop-position=left]:shadow-[inset_3px_0_0_0_color-mix(in_oklab,var(--ui-primary)_80%,transparent)] data-[drop-position=right]:shadow-[inset_-3px_0_0_0_color-mix(in_oklab,var(--ui-primary)_80%,transparent)] transition-shadow duration-200 ease-linear',
      },
    },
    // Row slot marker - enables shadow-based focus on tr instead of per-cell td shadows
    // Adds border-b to tr (matching td base class) since row slot bypasses td wrappers
    rowSlot: {
      true: {
        tr: 'border-b border-default',
      },
      false: {},
    },
    // Multi-row focused state (row focus mode with multi-row layout)
    focusMultiRow: {
      true: {
        multiRowContainer: 'bg-primary/10 ring-2 ring-inset ring-primary rounded',
      },
      false: {},
    },
  },
  compoundVariants: [
    ...theme.compoundVariants,
    {
      pinned: true,
      class: {
        th: 'sticky z-10 nugrid-pinned',
        td: 'sticky z-10 nugrid-pinned',
        thGroup: 'sticky z-10 bg-elevated nugrid-pinned',
      },
    },
    // Row invalid styling - apply early to ensure it takes precedence
    {
      rowInvalid: true,
      activeRow: true,
      class: {
        td: '!bg-error/10 !text-error dark:!bg-error/20',
      },
    },
    {
      rowInvalid: true,
      activeRow: false,
      focusRow: false,
      focusCell: false,
      gridFocused: true,
      class: {
        td: '!bg-error/10 !text-error dark:!bg-error/20',
      },
    },
    {
      rowInvalid: true,
      activeRow: false,
      focusRow: false,
      focusCell: false,
      gridFocused: false,
      class: {
        td: '!bg-error/10 !text-error dark:!bg-error/20',
      },
    },
    // Unfocused grid background
    {
      focusCell: true,
      gridFocused: false,
      rowInvalid: false,
      class: { td: 'bg-primary/20! dark:bg-primary/30!' },
    },
    {
      focusRow: true,
      gridFocused: false,
      pinned: false,
      rowInvalid: false,
      class: { td: 'bg-primary/20! dark:bg-primary/30!' },
    },
    {
      focusRow: true,
      gridFocused: false,
      pinned: true,
      rowInvalid: false,
      class: { td: 'z-10 bg-primary/20! dark:bg-primary/30!' },
    },
    // Focus row outline borders
    {
      focusRow: true,
      hasLeftBorder: true,
      class: {
        td: 'shadow-[inset_2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_-2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent)]',
      },
    },
    {
      focusRow: true,
      hasRightBorder: true,
      class: {
        td: 'shadow-[inset_-2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_-2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent)]',
      },
    },
    {
      focusRow: true,
      hasLeftBorder: false,
      hasRightBorder: false,
      class: {
        td: 'shadow-[inset_0_2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_-2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent)]',
      },
    },
    {
      focusRow: true,
      rowInvalid: true,
      class: {
        td: 'bg-error/10 text-error dark:bg-error/20 shadow-none',
      },
    },
    {
      focusCell: true,
      rowInvalid: true,
      class: {
        td: 'bg-error/10 text-error dark:bg-error/20 shadow-none',
      },
    },
    // Row slot: focused row (grid focused) - shadow-based focus on tr instead of ring
    {
      rowSlot: true,
      focusRow: true,
      gridFocused: true,
      rowInvalid: false,
      class: {
        tr: 'ring-0 border-b-transparent bg-primary/10 shadow-[inset_2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_-2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_-2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent)]',
      },
    },
    // Row slot: focused row (grid NOT focused) - muted background with shadow
    {
      rowSlot: true,
      focusRow: true,
      gridFocused: false,
      rowInvalid: false,
      class: {
        tr: 'ring-0 border-b-transparent bg-primary/20! dark:bg-primary/30! shadow-[inset_2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_-2px_0_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent),inset_0_-2px_0_0_color-mix(in_oklab,var(--ui-primary)_70%,transparent)]',
      },
    },
    // Row slot: active row (not focused)
    {
      rowSlot: true,
      focusRow: false,
      activeRow: true,
      class: {
        tr: 'bg-primary/5!',
      },
    },
    // Row slot: invalid row
    {
      rowSlot: true,
      rowInvalid: true,
      class: {
        tr: 'bg-error/10 text-error dark:bg-error/20',
      },
    },
  ],
}
