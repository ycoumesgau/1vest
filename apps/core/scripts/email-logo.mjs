/**
 * Draws the e-mail's logo (#99): the design system's `onevest-logo.svg`, never redrawn, at
 * twice its drawn size in the e-mail (`LOGO` in `apps/core/src/email/layout.ts`), by a headless
 * browser, into `apps/core/public/email/onevest-logo.png`. Run it when either changes:
 * `node apps/core/scripts/email-logo.mjs`; `layout.test.ts` holds the SVG's digest and the PNG's size.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const at = (path) => fileURLToPath(new URL(`../../../${path}`, import.meta.url))
const svg = readFileSync(at('packages/ui/design-system/assets/Logos/onevest-logo.svg'), 'utf8')
const layout = readFileSync(at('apps/core/src/email/layout.ts'), 'utf8')
const size = /export const LOGO = \{ width: (\d+), height: (\d+) \}/.exec(layout)
if (!size) throw new Error('LOGO not found in layout.ts')
const [width, height] = [Number(size[1]), Number(size[2])]

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 })
await page.setContent(
  `<html><body style="margin:0;background:transparent">${svg.replace(
    '<svg ',
    `<svg width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet" `,
  )}</body></html>`,
)
await page.screenshot({
  path: at('apps/core/public/email/onevest-logo.png'),
  omitBackground: true,
  clip: { x: 0, y: 0, width, height },
})
await browser.close()
