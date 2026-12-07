import type { Page } from '@playwright/test'

import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * E2E tests for `layout.fillMode: 'grow'` and pinned-cell backgrounds
 *
 * Demo columns (playgrounds/nuxt/app/pages/fill-pinned-demo.vue): ID pinned left (80px, fixed),
 * five growable columns, and an actions column pinned right (50px, raised to the 60px default
 * minSize). Their sizes add up to 910px.
 *
 * - Narrow fill: in a 1200px container the grid is exactly 1200px wide, growable columns share the
 *   extra space and never drop below their size, and the grid does not scroll sideways
 * - Wide overflow: in a 600px container columns keep their sizes, the grid scrolls sideways, and
 *   the left- and right-pinned columns stay at the edges of the view, on top
 * - Headers line up with their cells, and the header row spans the full width
 * - A pinned cell shows the same colour as an unpinned cell in its row at rest, on hover, when
 *   selected (themed by the app through --nugrid-row-bg) and when focused, and covers the cells
 *   scrolling beneath it
 */

const SIZES: Record<string, number> = {
  id: 80,
  name: 240,
  owner: 140,
  language: 140,
  stars: 100,
  updated: 150,
  actions: 60,
}
const TOTAL = Object.values(SIZES).reduce((a, b) => a + b, 0)

async function openDemo(
  goto: (url: string, options: any) => Promise<unknown>,
  page: Page,
  query: string,
) {
  await goto(`/fill-pinned-demo?${query}`, { waitUntil: 'hydration' })
  await expect(page.locator('[data-row-id]').first()).toBeVisible()
}

/** Geometry of the grid's scroll root, its header row and the first body row */
function measure(page: Page) {
  return page.evaluate(() => {
    const container = document.querySelector('[data-testid="grid-container"]')!
    const root = [...container.querySelectorAll<HTMLElement>('*')].find((el) =>
      ['auto', 'scroll'].includes(getComputedStyle(el).overflowX),
    )!
    const box = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, right: r.right, width: r.width }
    }
    const rootBox = root.getBoundingClientRect()
    const viewLeft = rootBox.left + root.clientLeft
    const headers = [...root.querySelectorAll('[data-column-id]')].filter(
      (el) => !el.closest('[data-row-id]'),
    )
    const row = root.querySelector('[data-row-id]')!
    const cells = [...row.querySelectorAll('[data-column-id]')]
    const byId = (els: Element[]) =>
      Object.fromEntries(els.map((el) => [el.getAttribute('data-column-id')!, box(el)]))
    // The topmost element at the middle of each pinned cell must be that cell (or inside it)
    const onTop = (el: Element) => {
      const r = el.getBoundingClientRect()
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      return !!hit && el.contains(hit)
    }
    return {
      clientWidth: root.clientWidth,
      scrollWidth: root.scrollWidth,
      view: { left: viewLeft, right: viewLeft + root.clientWidth },
      headerRow: box(headers[0]!.parentElement!),
      bodyRow: box(row),
      headers: byId(headers),
      cells: byId(cells),
      pinnedOnTop: {
        headerLeft: onTop(headers.find((el) => el.getAttribute('data-column-id') === 'id')!),
        headerRight: onTop(headers.find((el) => el.getAttribute('data-column-id') === 'actions')!),
        cellLeft: onTop(cells.find((el) => el.getAttribute('data-column-id') === 'id')!),
        cellRight: onTop(cells.find((el) => el.getAttribute('data-column-id') === 'actions')!),
      },
    }
  })
}

function scrollGrid(page: Page, to: 'middle' | 'end') {
  return page.evaluate(async (to) => {
    const container = document.querySelector('[data-testid="grid-container"]')!
    const root = [...container.querySelectorAll<HTMLElement>('*')].find((el) =>
      ['auto', 'scroll'].includes(getComputedStyle(el).overflowX),
    )!
    const max = root.scrollWidth - root.clientWidth
    root.scrollLeft = to === 'end' ? max : Math.round(max / 2)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return root.scrollLeft
  }, to)
}

function expectHeadersAligned(m: Awaited<ReturnType<typeof measure>>) {
  for (const id of Object.keys(SIZES)) {
    expect(m.headers[id]!.left, `${id} header left`).toBeCloseTo(m.cells[id]!.left, 0)
    expect(m.headers[id]!.width, `${id} header width`).toBeCloseTo(m.cells[id]!.width, 0)
  }
  expect(m.headerRow.width).toBeCloseTo(m.bodyRow.width, 0)
}

/** RGB of one screen pixel */
async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } })
  return page.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3))
  }, png.toString('base64'))
}

/** Colour of a cell's background, sampled in its left padding, clear of text and borders */
async function cellColour(page: Page, rowId: string | null, columnId: string) {
  const selector = rowId
    ? `[data-row-id="${rowId}"] [data-column-id="${columnId}"]`
    : `[data-column-id="${columnId}"]:not([data-row-id] *)`
  const box = (await page.locator(selector).first().boundingBox())!
  return pixel(page, Math.round(box.x + 3), Math.round(box.y + box.height / 2))
}

/** Pinned left and right cells show the same colour as an unpinned cell of the same row */
async function expectPinnedMatchRow(page: Page, rowId: string | null, state: string) {
  const unpinned = await cellColour(page, rowId, 'name')
  for (const pinned of ['id', 'actions']) {
    const colour = await cellColour(page, rowId, pinned)
    for (let i = 0; i < 3; i++) {
      expect(
        Math.abs(colour[i]! - unpinned[i]!),
        `${state}: ${pinned} rgb(${colour}) vs unpinned rgb(${unpinned})`,
      ).toBeLessThanOrEqual(2)
    }
  }
  return unpinned
}

for (const theme of ['default', 'compact'] as const) {
  test.describe(`NuGrid fill 'grow' (${theme} theme)`, () => {
    test('narrow fill: grid is exactly as wide as the container, columns share the extra space', async ({
      goto,
      page,
    }) => {
      await openDemo(goto, page, `theme=${theme}&width=1200`)
      const m = await measure(page)

      expect(m.scrollWidth).toBe(m.clientWidth)
      expect(m.headerRow.width).toBeCloseTo(m.clientWidth, 0)
      expect(m.bodyRow.width).toBeCloseTo(m.clientWidth, 0)
      // Fixed and pinned columns keep their size; growable columns grow from theirs
      for (const id of ['id', 'actions']) expect(m.cells[id]!.width).toBeCloseTo(SIZES[id]!, 0)
      for (const id of ['name', 'owner', 'language', 'stars', 'updated']) {
        expect(m.cells[id]!.width, id).toBeGreaterThan(SIZES[id]! + 10)
      }
      const sum = Object.values(m.cells).reduce((s, c) => s + c.width, 0)
      expect(sum).toBeCloseTo(m.clientWidth, 0)
      expectHeadersAligned(m)
    })

    for (const virtual of [false, true]) {
      test(`wide overflow${virtual ? ' (virtualized)' : ''}: scrolls sideways with both pinned columns visible`, async ({
        goto,
        page,
      }) => {
        await openDemo(goto, page, `theme=${theme}&width=600${virtual ? '&virtual=1' : ''}`)
        const m = await measure(page)

        expect(m.scrollWidth).toBe(TOTAL)
        expect(m.headerRow.width).toBeCloseTo(TOTAL, 0)
        expect(m.bodyRow.width).toBeCloseTo(TOTAL, 0)
        for (const id of Object.keys(SIZES))
          expect(m.cells[id]!.width, id).toBeCloseTo(SIZES[id]!, 0)
        expectHeadersAligned(m)

        for (const to of ['middle', 'end'] as const) {
          expect(await scrollGrid(page, to)).toBeGreaterThan(0)
          const s = await measure(page)
          for (const where of [s.headers, s.cells]) {
            expect(where.id!.left, `${to}: left-pinned left edge`).toBeCloseTo(s.view.left, 0)
            expect(where.actions!.right, `${to}: right-pinned right edge`).toBeCloseTo(
              s.view.right,
              0,
            )
          }
          expect(s.pinnedOnTop).toEqual({
            headerLeft: true,
            headerRight: true,
            cellLeft: true,
            cellRight: true,
          })
          expectHeadersAligned(s)
        }
      })
    }

    test('group layout overflows the same way', async ({ goto, page }) => {
      await openDemo(goto, page, `theme=${theme}&width=600&mode=group`)
      expect(await scrollGrid(page, 'end')).toBeGreaterThan(0)
      const s = await measure(page)
      expect(s.scrollWidth).toBe(TOTAL)
      expect(s.cells.id!.left).toBeCloseTo(s.view.left, 0)
      expect(s.cells.actions!.right).toBeCloseTo(s.view.right, 0)
      expectHeadersAligned(s)
    })
  })

  test.describe(`NuGrid pinned cell backgrounds (${theme} theme)`, () => {
    for (const colorScheme of ['light', 'dark'] as const) {
      test.describe(colorScheme, () => {
        test.use({ colorScheme })

        test('pinned cells take their row background at rest, on hover, selected and focused', async ({
          goto,
          page,
        }) => {
          await openDemo(goto, page, `theme=${theme}&width=600`)
          await page.mouse.move(1, 1)

          const rest = await expectPinnedMatchRow(page, '2', 'rest')
          await expectPinnedMatchRow(page, null, 'header')

          // Selected: the demo themes selected rows with --nugrid-row-bg
          const selected = await expectPinnedMatchRow(page, '3', 'selected')
          expect(selected).not.toEqual(rest)

          const name2 = (await page
            .locator('[data-row-id="2"] [data-column-id="name"]')
            .boundingBox())!
          await page.mouse.move(name2.x + 60, name2.y + name2.height / 2)
          await expectPinnedMatchRow(page, '2', 'hover')

          const header = (await page
            .locator('[data-column-id="name"]:not([data-row-id] *)')
            .first()
            .boundingBox())!
          await page.mouse.move(header.x + 30, header.y + header.height / 2)
          await expectPinnedMatchRow(page, null, 'header hover')

          const name5 = (await page
            .locator('[data-row-id="5"] [data-column-id="name"]')
            .boundingBox())!
          await page.mouse.click(name5.x + 60, name5.y + name5.height / 2)
          await page.mouse.move(1, 1)
          await expect(page.locator('[data-row-id="5"]')).toHaveAttribute(
            'data-focused-row',
            'true',
          )
          const focused = await expectPinnedMatchRow(page, '5', 'focused')
          expect(focused).not.toEqual(rest)
        })

        test('pinned cells cover the cells scrolling beneath them', async ({ goto, page }) => {
          await openDemo(goto, page, `theme=${theme}&width=600`)
          await page.mouse.move(1, 1)
          const id = page.locator('[data-row-id="2"] [data-column-id="id"]')
          const box = (await id.boundingBox())!
          const strip = async () => {
            const colours: string[] = []
            // Right part of the ID cell: its own text ("2") sits at the left
            for (let x = box.x + 40; x < box.x + box.width - 4; x += 3) {
              colours.push(
                String(await pixel(page, Math.round(x), Math.round(box.y + box.height / 2))),
              )
            }
            return colours
          }
          const before = await strip()
          expect(new Set(before).size).toBe(1)
          // Repository names ("repository-with-a-long-name-2") now pass under the ID cell
          expect(await scrollGrid(page, 'middle')).toBeGreaterThan(100)
          expect(await strip()).toEqual(before)
        })
      })
    }
  })
}
