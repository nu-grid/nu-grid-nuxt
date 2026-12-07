import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import NuGrid from '../src/runtime/components/NuGrid.vue'

/**
 * Fill layout ('grow') re-measures the widths it captured from the DOM when the set of visible
 * columns changes, so a column that grew to fill the space goes back to its own size once more
 * columns arrive. Widths a person dragged stay put through column changes and container resizes.
 *
 * happy-dom has no layout, so getBoundingClientRect is stubbed with a small flex model: each row's
 * cells share CONTAINER_WIDTH, fixed cells take their width and growing cells their flex-basis
 * plus a share of what is left.
 */

const CONTAINER_WIDTH = 1000

function px(value: string): number {
  return Number.parseFloat(value) || 0
}

function flexWidth(el: HTMLElement): number {
  const cells = [...(el.parentElement?.children ?? [])].filter((c) =>
    c.hasAttribute('data-column-id'),
  ) as HTMLElement[]
  let used = 0
  let totalGrow = 0
  for (const cell of cells) {
    if (cell.style.width) used += px(cell.style.width)
    else {
      used += px(cell.style.flexBasis)
      totalGrow += px(cell.style.flexGrow)
    }
  }
  if (el.style.width) return px(el.style.width)
  const leftover = Math.max(0, CONTAINER_WIDTH - used)
  const grow = px(el.style.flexGrow)
  return px(el.style.flexBasis) + (totalGrow > 0 ? (leftover * grow) / totalGrow : 0)
}

function rect(width: number): DOMRect {
  return { width, height: 30, top: 0, left: 0, right: width, bottom: 30, x: 0, y: 0 } as DOMRect
}

let resizeCallbacks: ResizeObserverCallback[] = []

beforeEach(() => {
  resizeCallbacks = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return rect(this.hasAttribute('data-column-id') ? flexWidth(this) : CONTAINER_WIDTH)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function settle() {
  for (let i = 0; i < 4; i++) await nextTick()
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)))
}

const data = [{ id: 1, name: 'Ada', products: 'Kite', perch: 'yes', status: 'ok' }]
const firstColumns = [
  { accessorKey: 'id', header: 'ID', size: 80, grow: false },
  { accessorKey: 'name', header: 'Name', size: 200, grow: false },
  { accessorKey: 'products', header: 'Products', size: 170 },
]
// Wide enough that Products no longer has room to grow
const allColumns = [
  ...firstColumns,
  { accessorKey: 'perch', header: 'Perch', size: 400, grow: false },
  { accessorKey: 'status', header: 'Status', size: 400, grow: false },
]

async function mountFillGrid(stateKey?: string) {
  return mountSuspended(NuGrid, {
    props: {
      data,
      columns: firstColumns,
      layout: { autoSize: 'fill', fillMode: 'grow' },
      ...(stateKey ? { state: { key: stateKey } } : {}),
    } as any,
  })
}

function sizeOf(wrapper: Awaited<ReturnType<typeof mountFillGrid>>, id: string): number {
  return (wrapper.vm as any).tableApi.getColumn(id).getSize()
}

async function dragProductsNarrower(
  wrapper: Awaited<ReturnType<typeof mountFillGrid>>,
  by: number,
) {
  const resizer = wrapper.find('[data-column-id="products"] .col-resizer')
  expect(resizer.exists()).toBe(true)
  resizer.element.parentElement!.dispatchEvent(
    new MouseEvent('mousedown', { clientX: 900, bubbles: true }),
  )
  document.dispatchEvent(new MouseEvent('mousemove', { clientX: 900 - by }))
  document.dispatchEvent(new MouseEvent('mouseup', { clientX: 900 - by }))
  await settle()
}

async function resizeContainer() {
  expect(resizeCallbacks.length).toBeGreaterThan(0)
  for (const callback of resizeCallbacks) {
    callback(
      [{ contentRect: { width: CONTAINER_WIDTH - 200 } } as ResizeObserverEntry],
      {} as ResizeObserver,
    )
  }
  await nextFrame()
  await settle()
}

describe('fill layout when the visible columns change', () => {
  it('returns a growing column to its own size once more columns arrive', async () => {
    const wrapper = await mountFillGrid()
    await settle()
    // Alone, Products grows to fill what ID and Name leave
    expect(sizeOf(wrapper, 'products')).toBe(CONTAINER_WIDTH - 80 - 200)

    await wrapper.setProps({ columns: allColumns } as any)
    await settle()

    expect(sizeOf(wrapper, 'products')).toBe(170)
    const cell = wrapper.find('[data-row-id] [data-column-id="products"]')
    expect(cell.attributes('style')).not.toContain(`${CONTAINER_WIDTH - 80 - 200}px`)
  })

  it('re-measures when a column is shown again from hiding', async () => {
    const wrapper = await mountSuspended(NuGrid, {
      props: {
        data,
        columns: allColumns,
        columnVisibility: { perch: false, status: false },
        layout: { autoSize: 'fill', fillMode: 'grow' },
      } as any,
    })
    await settle()
    expect(sizeOf(wrapper, 'products')).toBe(CONTAINER_WIDTH - 80 - 200)

    ;(wrapper.vm as any).tableApi.setColumnVisibility({ perch: true, status: true })
    await settle()

    expect(sizeOf(wrapper, 'products')).toBe(170)
  })

  it('keeps a width the user dragged through a column change and a container resize', async () => {
    const wrapper = await mountFillGrid()
    await settle()
    expect(sizeOf(wrapper, 'products')).toBe(CONTAINER_WIDTH - 80 - 200)

    await dragProductsNarrower(wrapper, 100)
    expect(sizeOf(wrapper, 'products')).toBe(620)

    await wrapper.setProps({ columns: allColumns } as any)
    await settle()
    expect(sizeOf(wrapper, 'products')).toBe(620)

    await resizeContainer()
    expect(sizeOf(wrapper, 'products')).toBe(620)
  })

  it('keeps a restored width through a column change and a container resize', async () => {
    const wrapper = await mountFillGrid('fill-restored-width')
    await settle()
    ;(wrapper.vm as any).setState({ columnSizing: { products: 300 } })
    await settle()
    expect(sizeOf(wrapper, 'products')).toBe(300)

    await wrapper.setProps({ columns: allColumns } as any)
    await settle()
    expect(sizeOf(wrapper, 'products')).toBe(300)

    await resizeContainer()
    expect(sizeOf(wrapper, 'products')).toBe(300)
  })

  it('saves widths the user dragged but not widths captured from the screen', async () => {
    // Name and Products both grow, sharing what ID leaves: (1000 - 80 - 200 - 170) / 2 each
    const wrapper = await mountSuspended(NuGrid, {
      props: {
        data,
        columns: [
          { accessorKey: 'id', header: 'ID', size: 80, grow: false },
          { accessorKey: 'name', header: 'Name', size: 200 },
          { accessorKey: 'products', header: 'Products', size: 170 },
        ],
        layout: { autoSize: 'fill', fillMode: 'grow' },
        state: { key: 'fill-saved-widths' },
      } as any,
    })
    await settle()
    expect(sizeOf(wrapper, 'name')).toBe(475)
    expect(sizeOf(wrapper, 'products')).toBe(445)
    const saved = (wrapper.vm as any).getState()
    expect(saved.columnSizing).toBeUndefined()

    await dragProductsNarrower(wrapper, 100)
    expect(sizeOf(wrapper, 'products')).toBe(345)
    const afterDrag = (wrapper.vm as any).getState()
    expect(afterDrag.columnSizing).toEqual({ products: 345 })
    expect(Object.keys(afterDrag.columnSizingRatios ?? {})).toEqual(['products'])
  })

  it('does not bring back a stretched width after a reload', async () => {
    const first = await mountFillGrid('fill-reload')
    await settle()
    expect(sizeOf(first, 'products')).toBe(CONTAINER_WIDTH - 80 - 200)
    // State saves only after the grid has settled; any later change (here a sort) saves it
    await new Promise((resolve) => setTimeout(resolve, 150))
    ;(first.vm as any).tableApi.setSorting([{ id: 'name', desc: false }])
    await settle()
    expect(localStorage.getItem('nugrid-state-fill-reload')).toContain('sorting')
    first.unmount()

    const reloaded = await mountFillGrid('fill-reload')
    await settle()
    await reloaded.setProps({ columns: allColumns } as any)
    await settle()
    expect(sizeOf(reloaded, 'products')).toBe(170)
  })
})
