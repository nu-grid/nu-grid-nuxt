import type { Ref } from 'vue'

import { watch } from 'vue'

import type { NuGridColumn } from '../../types'

import { resolveColumnId } from '../../engine/column'

export const RENDER_STABILITY_DOCS_URL =
  'https://www.nu-grid.dev/essentials/columns#keep-render-functions-stable'

type RenderKey = 'header' | 'cell' | 'footer'
type RenderFn = (...args: any[]) => any
const RENDER_KEYS: RenderKey[] = ['header', 'cell', 'footer']

function collectRenderFns(
  columns: NuGridColumn<any>[] | undefined,
  out = new Map<string, Partial<Record<RenderKey, RenderFn>>>(),
) {
  for (const column of columns ?? []) {
    // '' means the column has no id the grid can track
    const id = resolveColumnId(column as any)
    if (id) {
      const fns: Partial<Record<RenderKey, RenderFn>> = {}
      for (const key of RENDER_KEYS) {
        if (typeof column[key] === 'function') fns[key] = column[key] as RenderFn
      }
      out.set(id, fns)
    }
    if (column.columns) collectRenderFns(column.columns, out)
  }
  return out
}

/**
 * Dev-only: warn when a column keeps its id but gets a new `header`, `cell` or `footer`
 * function.
 * NuGridFlexRender renders those with `h(fn)`, so Vue treats each new function as a new
 * component and remounts everything it draws in that column. Warns once per column id.
 */
export function useNuGridRenderStabilityWarning(
  columns: Ref<NuGridColumn<any>[] | undefined>,
  enabled: boolean = import.meta.dev || !!import.meta.test,
) {
  if (!enabled) return

  const warned = new Set<string>()
  let previous = collectRenderFns(columns.value)

  watch(columns, (next) => {
    const current = collectRenderFns(next)
    for (const [id, fns] of current) {
      if (warned.has(id)) continue
      const before = previous.get(id)
      if (!before) continue
      const changed = RENDER_KEYS.filter(
        (key) => before[key] && fns[key] && before[key] !== fns[key],
      )
      if (changed.length === 0) continue
      warned.add(id)
      console.warn(
        `[NuGrid] Column '${id}' received a new ${changed.join(' and ')} render function. ` +
          `Vue treats each new function as a new component, so every ${changed.join(' and ')} in this column is unmounted and re-created. ` +
          `Define columns once, or cache render functions per column id: ${RENDER_STABILITY_DOCS_URL}`,
      )
    }
    previous = current
  })
}
