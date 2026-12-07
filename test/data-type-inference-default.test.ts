import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'

import NuGrid from '../src/runtime/components/NuGrid.vue'

/**
 * `dataTypeInference` defaults to true. Vue casts an absent boolean prop to false, so without an
 * explicit undefined default the grid's `?? true` fallback never fired and inference was off.
 * A boolean column is the visible case: inferred, it renders the boolean cell type instead of "true".
 */
const data = [{ id: 'a', name: 'Ada', active: true }]
const columns = [
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'active', header: 'Active' },
]

const mount = (props: Record<string, unknown> = {}) =>
  mountSuspended(NuGrid, { props: { data, columns, rowId: 'id', ...props } as any })

const activeCellText = (wrapper: Awaited<ReturnType<typeof mount>>) =>
  wrapper.find('[data-row-id="a"]').text().replace('Ada', '').trim()

describe('dataTypeInference default', () => {
  it('infers cell types when the prop is omitted', async () => {
    const wrapper = await mount()
    expect(activeCellText(wrapper)).not.toBe('true')
  })

  it('leaves values as text when inference is turned off', async () => {
    const wrapper = await mount({ dataTypeInference: false })
    expect(activeCellText(wrapper)).toBe('true')
  })
})
