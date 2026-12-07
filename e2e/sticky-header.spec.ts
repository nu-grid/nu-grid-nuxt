import type { Page } from '@playwright/test'

import { expect, test } from '@nuxt/test-utils/playwright'

/**
 * E2E tests for the edge between the grid's top and its sticky header
 *
 * Safari composites a sticky header as its own layer and moves it apart from the rows scrolling
 * beneath it. With the grid at a fractional device-pixel offset on the page, the two layers can
 * round to different device pixels: the header lands one device pixel below the grid's top, and
 * the rows show through the seam above it. No headless engine composites that way, so these tests
 * put the header one device pixel low themselves (`translate`, as the compositor would) and check
 * that nothing from the rows shows in the strip at the top of the grid as they scroll beneath it.
 *
 * Demo: playgrounds/nuxt/app/pages/sticky-header-demo.vue, which mirrors Owlwatch's grid
 * (fill/grow/expand, row selection, compact theme with a 1.2 header line height).
 */

// Runs in the chromium and webkit projects (playwright.config.ts)
const scales = [1, 2] as const
// kicker: header text on a 1.2 line height (Zoo UI Forest, as Owlwatch uses), a fractional header height
const cases = [
  { theme: 'default', mode: 'div', virtual: false, kicker: false },
  { theme: 'default', mode: 'div', virtual: true, kicker: false },
  { theme: 'default', mode: 'group', virtual: false, kicker: false },
  { theme: 'compact', mode: 'div', virtual: true, kicker: false },
  { theme: 'compact', mode: 'group', virtual: true, kicker: false },
  { theme: 'compact', mode: 'div', virtual: true, kicker: true },
] as const

async function openDemo(
  goto: (url: string, options: any) => Promise<unknown>,
  page: Page,
  query: string,
) {
  await goto(`/sticky-header-demo?${query}`, { waitUntil: 'hydration' })
  await expect(page.locator('[data-row-id]').first()).toBeVisible()
}

/**
 * Scrolls the grid, puts the sticky element at its top one device pixel low, and returns the clip
 * of the strip one CSS pixel tall at the top of the grid's scrollport
 */
function scrollAndDropHeader(page: Page, scrollTop: number) {
  return page.evaluate(async (scrollTop) => {
    const container = document.querySelector('[data-testid="grid-container"]')!
    const root = [...container.querySelectorAll<HTMLElement>('*')].find((el) =>
      ['auto', 'scroll'].includes(getComputedStyle(el).overflowY),
    )!
    root.scrollTop = scrollTop
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

    // The outermost sticky element holding the column header (group mode wraps it)
    let stuck = root.querySelector<HTMLElement>('[data-sticky-header="true"]')!
    while (
      stuck.parentElement !== root &&
      getComputedStyle(stuck.parentElement!).position === 'sticky'
    ) {
      stuck = stuck.parentElement!
    }
    stuck.style.translate = `0 ${1 / window.devicePixelRatio}px`
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

    // From the first device pixel wholly inside the scrollport: at 1x a top of 26.5px paints from
    // pixel 27, and a clip from 26.5 would capture the page above the grid
    const box = root.getBoundingClientRect()
    const dpr = window.devicePixelRatio
    return {
      x: box.left + root.clientLeft,
      y: Math.ceil((box.top + root.clientTop) * dpr) / dpr,
      width: root.clientWidth,
      height: 1,
      scrolled: root.scrollTop,
    }
  }, scrollTop)
}

for (const deviceScaleFactor of scales) {
  test.describe(`NuGrid sticky header top edge (${deviceScaleFactor}x)`, () => {
    test.use({ deviceScaleFactor })

    for (const { theme, mode, virtual, kicker } of cases) {
      test(`no row shows above the header (${theme} theme, ${mode} mode${virtual ? ', virtual' : ''}${kicker ? ', 1.2 header line height' : ''})`, async ({
        goto,
        page,
      }) => {
        // A fractional offset above the grid, as a toolbar of fractional height leaves it
        await openDemo(
          goto,
          page,
          `theme=${theme}&mode=${mode}&virtual=${virtual ? 1 : 0}&kicker=${kicker ? 1 : 0}&offset=10.5`,
        )

        // Row text crosses the strip at some of these positions, row borders at others
        const strips: Buffer[] = []
        for (const scrollTop of [97, 101, 106, 110, 115, 119, 124, 128]) {
          const clip = await scrollAndDropHeader(page, scrollTop)
          expect(clip.scrolled).toBeGreaterThan(90)
          strips.push(await page.screenshot({ clip }))
        }

        // The strip only ever shows the header's own background, whatever is scrolling beneath
        const differing = strips.filter((s) => !s.equals(strips[0]!)).length
        expect(differing).toBe(0)
      })
    }
  })
}
