import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'

import type { Column } from '../src/runtime/engine'

import NuGrid from '../src/runtime/components/NuGrid.vue'
import { getFillMinWidth, getFlexCellStyle } from '../src/runtime/composables/_internal'

/**
 * `layout.fillMode` for `autoSize: 'fill'`.
 *
 * 'fit' (default) lets growable columns shrink below their size down to minSize, so the grid
 * always fits. 'grow' makes size each column's floor: growable columns start at their size, never
 * shrink, and share the extra space. In both modes the grid's base gets a min-width equal to the
 * narrowest its columns can lay out, so when they don't fit, rows span the full scroll width and
 * pinned cells stay in view. Layout in a real browser is covered by e2e/fill-pinned.spec.ts.
 */

function column(
  id: string,
  def: { size?: number; minSize?: number; maxSize?: number; grow?: boolean } = {},
  options: { pinned?: 'left' | 'right' | false; size?: number } = {},
) {
  return {
    id,
    columnDef: def,
    getIsPinned: () => options.pinned ?? false,
    getSize: () => options.size ?? def.size ?? 150,
  } as unknown as Column<unknown>
}

const base = { useCssFlexDistribution: true, manuallyResizedColumns: new Set<string>() }

describe('getFlexCellStyle in fill mode', () => {
  it("'grow' starts a growable column at its size and never shrinks it", () => {
    const style = getFlexCellStyle(column('name', { size: 240 }), { ...base, fillMode: 'grow' })
    expect(style).toEqual({ flexGrow: 1, flexShrink: 0, flexBasis: '240px', minWidth: '240px' })
  })

  it("'grow' keeps minSize as the floor when it is above size, and maxSize as the cap", () => {
    const style = getFlexCellStyle(column('name', { size: 40, minSize: 60, maxSize: 400 }), {
      ...base,
      fillMode: 'grow',
    })
    expect(style).toMatchObject({ flexBasis: '60px', minWidth: '60px', maxWidth: '400px' })
  })

  it("'fit' (and no fillMode) shares the container from zero and shrinks to minSize", () => {
    for (const fillMode of ['fit', undefined] as const) {
      const style = getFlexCellStyle(column('name', { size: 240, minSize: 80 }), {
        ...base,
        fillMode,
      })
      expect(style).toEqual({ flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: '80px' })
    }
  })

  it('pinned and grow: false columns keep a fixed width in both modes', () => {
    for (const fillMode of ['fit', 'grow'] as const) {
      expect(
        getFlexCellStyle(column('id', { size: 80 }, { pinned: 'left' }), { ...base, fillMode }),
      ).toEqual({ width: '80px', minWidth: '80px', maxWidth: '80px' })
      expect(
        getFlexCellStyle(column('n', { size: 90, grow: false }), { ...base, fillMode }),
      ).toMatchObject({ width: '90px', maxWidth: '90px', flexShrink: 0 })
    }
  })
})

describe('getFillMinWidth', () => {
  const columns = [
    column('id', { size: 80 }, { pinned: 'left' }),
    column('name', { size: 240, minSize: 100 }),
    column('owner', { size: 140 }),
    column('fixed', { size: 70, grow: false }),
    column('actions', { size: 60 }, { pinned: 'right' }),
  ]

  it("'grow' adds up every column's size", () => {
    expect(getFillMinWidth(columns, { ...base, fillMode: 'grow' })).toBe(80 + 240 + 140 + 70 + 60)
  })

  it("'fit' adds up growable columns' minSize (default 50) and the others' size", () => {
    expect(getFillMinWidth(columns, { ...base, fillMode: 'fit' })).toBe(80 + 100 + 50 + 70 + 60)
  })

  it('uses the current size of resized columns, rounded down so an exact fit does not scroll', () => {
    const resized = [column('name', { size: 240 }, { size: 300.6 }), column('owner', { size: 140 })]
    expect(
      getFillMinWidth(resized, {
        ...base,
        fillMode: 'grow',
        manuallyResizedColumns: new Set(['name']),
      }),
    ).toBe(440)
  })
})

describe('fillMode on a mounted grid', () => {
  const data = [{ id: 1, name: 'Ada', team: 'design' }]
  const columns = [
    { accessorKey: 'id', header: 'ID', size: 80, grow: false },
    { accessorKey: 'name', header: 'Name', size: 240 },
    { accessorKey: 'team', header: 'Team', size: 140 },
  ]

  it("gives growable cells their size as a floor with fillMode 'grow'", async () => {
    const wrapper = await mountSuspended(NuGrid, {
      props: { data, columns, layout: { autoSize: 'fill', fillMode: 'grow' } } as any,
    })
    const cell = wrapper.find('[data-row-id] [data-column-id="name"]')
    expect(cell.attributes('style')).toContain('flex-basis: 240px')
    expect(cell.attributes('style')).toContain('flex-shrink: 0')
    const base = wrapper.find('[data-tbody]').element.parentElement!
    expect(base.style.minWidth).toBe('460px')
  })

  it("defaults to 'fit'", async () => {
    const wrapper = await mountSuspended(NuGrid, {
      props: { data, columns, layout: { autoSize: 'fill' } } as any,
    })
    const cell = wrapper.find('[data-row-id] [data-column-id="name"]')
    expect(cell.attributes('style')).toContain('flex-shrink: 1')
  })
})
