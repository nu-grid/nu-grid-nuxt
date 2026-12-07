import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick, ref } from 'vue'

import type { NuGridColumn } from '../src/runtime/types'

import NuGrid from '../src/runtime/components/NuGrid.vue'
import {
  RENDER_STABILITY_DOCS_URL,
  useNuGridRenderStabilityWarning,
} from '../src/runtime/composables/_internal/useNuGridRenderStabilityWarning'

/**
 * NuGridFlexRender renders a column's header/cell with `h(fn)`, so a new function for the same
 * column remounts every header/cell of it. In development the grid warns, once per column id.
 */
let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

const stabilityWarnings = () =>
  warn.mock.calls.filter((c: unknown[]) => String(c[0]).includes(RENDER_STABILITY_DOCS_URL))

const nameColumns = (cell: NuGridColumn<any>['cell']): NuGridColumn<any>[] => [
  { accessorKey: 'name', header: 'Name', cell },
  { accessorKey: 'team', header: 'Team' },
]

describe('useNuGridRenderStabilityWarning', () => {
  it('warns once when a column cell function changes identity, naming the column', async () => {
    const columns = ref(nameColumns(() => 'a'))
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = nameColumns(() => 'b')
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(1)
    expect(String(stabilityWarnings()[0]![0])).toContain("Column 'name'")
    expect(String(stabilityWarnings()[0]![0])).toContain('cell')

    columns.value = nameColumns(() => 'c')
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(1)
  })

  it('warns when a header function changes identity', async () => {
    const make = (): NuGridColumn<any>[] => [{ id: 'name', header: () => 'Name' }]
    const columns = ref(make())
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = make()
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(1)
    expect(String(stabilityWarnings()[0]![0])).toContain('header')
  })

  it('does not warn when the function is identical', async () => {
    const cell = () => 'a'
    const columns = ref(nameColumns(cell))
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = nameColumns(cell)
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(0)
  })

  it('does not warn for string headers or for added and removed columns', async () => {
    const columns = ref<NuGridColumn<any>[]>([{ accessorKey: 'name', header: 'Name' }])
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = [
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'team', header: 'Team', cell: () => 'x' },
    ]
    await nextTick()
    columns.value = [{ accessorKey: 'other', header: 'Other', cell: () => 'y' }]
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(0)
  })

  it('checks nested group columns', async () => {
    const make = (): NuGridColumn<any>[] => [
      { id: 'info', header: 'Info', columns: [{ accessorKey: 'name', cell: () => 'a' }] },
    ]
    const columns = ref(make())
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = make()
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(1)
  })

  it('does nothing in production', async () => {
    const columns = ref(nameColumns(() => 'a'))
    useNuGridRenderStabilityWarning(columns, false)

    columns.value = nameColumns(() => 'b')
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(0)
  })
})

describe('useNuGridRenderStabilityWarning footers', () => {
  const footerColumns = (footer: NuGridColumn<any>['footer']): NuGridColumn<any>[] => [
    { accessorKey: 'qty', header: 'Qty', footer },
    { accessorKey: 'name', header: 'Name' },
  ]

  it('warns once when a footer function changes identity, naming the column', async () => {
    const columns = ref(footerColumns(() => 'total 1'))
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = footerColumns(() => 'total 2')
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(1)
    expect(String(stabilityWarnings()[0]![0])).toContain("Column 'qty'")
    expect(String(stabilityWarnings()[0]![0])).toContain('footer')

    columns.value = footerColumns(() => 'total 3')
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(1)
  })

  it('does not warn for an identical footer function or a string footer', async () => {
    const footer = () => 'total'
    const columns = ref(footerColumns(footer))
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = footerColumns(footer)
    await nextTick()
    columns.value = footerColumns('Total')
    await nextTick()
    columns.value = footerColumns('Total')
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(0)
  })

  it('does not warn for footers on added or removed columns', async () => {
    const columns = ref<NuGridColumn<any>[]>([{ accessorKey: 'name', header: 'Name' }])
    useNuGridRenderStabilityWarning(columns, true)

    columns.value = [
      { accessorKey: 'name', header: 'Name' },
      { accessorKey: 'qty', header: 'Qty', footer: () => 'a' },
    ]
    await nextTick()
    columns.value = [{ accessorKey: 'other', header: 'Other', footer: () => 'b' }]
    await nextTick()
    expect(stabilityWarnings()).toHaveLength(0)
  })

  it('warns from a mounted grid when its footer functions are rebuilt', async () => {
    const data = [{ id: 'a', name: 'Ada', qty: 2 }]
    const make = () => footerColumns(() => 'total')
    const wrapper = await mountSuspended(NuGrid, {
      props: { data, columns: make(), rowId: 'id' } as any,
    })

    await wrapper.setProps({ columns: make() } as any)
    await wrapper.setProps({ columns: make() } as any)
    expect(stabilityWarnings()).toHaveLength(1)
    expect(String(stabilityWarnings()[0]![0])).toContain("Column 'qty'")
  })
})

describe('NuGrid render stability warning', () => {
  it('warns once per column id per grid when columns are rebuilt with new cell functions', async () => {
    const data = [{ id: 'a', name: 'Ada', team: 'design' }]
    const make = () => nameColumns(({ row }: any) => h('b', row.original.name))
    const wrapper = await mountSuspended(NuGrid, {
      props: { data, columns: make(), rowId: 'id' } as any,
    })

    await wrapper.setProps({ columns: make() } as any)
    await wrapper.setProps({ columns: make() } as any)
    expect(stabilityWarnings()).toHaveLength(1)
    expect(String(stabilityWarnings()[0]![0])).toContain("Column 'name'")
  })
})

describe('nu-grid generated cell renderers', () => {
  // With dataTypeInference on, the processed columns read the data, so they are rebuilt on every
  // data change. The renderers nu-grid generates for them must keep their identity across that.
  // name: inferred text (fallback renderer); price: currency (formatter); stars: custom type with
  // only a defaultCellRenderer.
  const columns: NuGridColumn<any>[] = [
    { accessorKey: 'name', header: 'Name' },
    { accessorKey: 'price', header: 'Price', cellDataType: 'currency' },
    { accessorKey: 'stars', header: 'Stars', cellDataType: 'stars' },
  ]
  const cellTypes = [
    { name: 'stars', defaultCellRenderer: (ctx: any) => `stars ${ctx.getValue()}` },
  ]
  const rows = (n: number) => [{ id: 'a', name: `Ada ${n}`, price: n * 100, stars: n }]
  const mountGrid = () =>
    mountSuspended(NuGrid, {
      props: { data: rows(1), columns, cellTypes, rowId: 'id', dataTypeInference: true } as any,
    })

  const textNodes = (root: Element) => {
    const nodes: Node[] = []
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent?.trim()) nodes.push(node)
    }
    return nodes
  }

  it('do not trigger the warning when the data changes', async () => {
    const wrapper = await mountGrid()
    for (let n = 2; n <= 4; n++) await wrapper.setProps({ data: rows(n) } as any)
    expect(wrapper.text()).toContain('Ada 4')
    expect(stabilityWarnings()).toHaveLength(0)
  })

  it('keep default-rendered cells mounted when the data array changes', async () => {
    const wrapper = await mountGrid()
    const row = wrapper.element.querySelector('[data-row-id="a"]')!
    const before = textNodes(row)
    expect(before.map((n) => n.textContent?.trim())).toEqual(
      expect.arrayContaining(['Ada 1', 'stars 1']),
    )

    await wrapper.setProps({ data: rows(2) } as any)

    // A remounted cell renders a new text node; a patched one updates the same node in place
    const after = textNodes(row)
    expect(after.map((n) => n.textContent?.trim())).toEqual(
      expect.arrayContaining(['Ada 2', 'stars 2']),
    )
    expect(after).toHaveLength(before.length)
    after.forEach((node, i) => expect(node).toBe(before[i]))
  })
})
