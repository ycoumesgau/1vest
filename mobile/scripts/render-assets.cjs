// Renders the shell's images from the kit (packages/ui/design-system): the logo, the icon and
// splash placeholders, and the icons the native screens use, as PNG (React Native draws no SVG
// without another module). Run from the repository root with the Playwright of the cloud
// environment: `node mobile/scripts/render-assets.cjs`. Its outputs are committed; it is not part
// of `npm run check`, since it needs a browser.
const { chromium } = require('playwright')
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs')
const { join } = require('node:path')

const root = join(__dirname, '..', '..')
const kit = join(root, 'packages/ui/design-system')
const out = join(root, 'mobile/assets')
const ICONS = [
  'face',
  'lock',
  'notifications',
  'download',
  'wifi-off',
  'refresh',
  'close',
  'camera',
  'id-card',
  'check-circle',
]

// The document illustration of MOB-03 and MOB-05 (`iv-illu`, its state at rest), its strokes as
// the kit draws them at 120 px (`lg`) and at 40 px (`sm`), in black for the screen to tint.
const DOCUMENT =
  '<path class="ln" d="M34 18h38l18 18v62a4 4 0 0 1-4 4H34a4 4 0 0 1-4-4V22a4 4 0 0 1 4-4z"></path><path class="ln" d="M72 18v18h18"></path><path class="ln" d="M42 50h30M42 62h36"></path><path class="ln" d="M42 74h36M42 86h22"></path>'
const illustration = (stroke) =>
  `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><style>.ln{fill:none;stroke:#000;stroke-width:${stroke};stroke-linecap:round;stroke-linejoin:round}</style>${DOCUMENT}</svg>`

const iconSvg = (name) => {
  const css = readFileSync(join(kit, 'components/bundle.css'), 'utf8')
  const found = css.match(new RegExp(`--iv-icon-${name}:url\\(data:image/svg\\+xml,([^)]*)\\)`))
  if (!found) throw new Error(`no icon ${name}`)
  // Black, so that the screen tints it (`tintColor`).
  return decodeURIComponent(found[1]).replace(/fill="[^"]*"/g, 'fill="#000"')
}

const shot = async (browser, svg, file, { width, height, background, inner }) => {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
  const fill = background ?? 'transparent'
  const sized = svg.replace('<svg', '<svg style="width:100%;height:auto;display:block"')
  await page.setContent(
    `<html><body style="margin:0;width:${width}px;height:${height}px;display:grid;place-items:center;background:${fill}"><div style="width:${inner}px">${sized}</div></body></html>`,
  )
  await page.screenshot({ path: join(out, file), omitBackground: !background })
  await page.close()
}

;(async () => {
  mkdirSync(join(out, 'icons'), { recursive: true })
  const browser = await chromium.launch()
  const logo = readFileSync(join(kit, 'assets/Logos/onevest-logo.svg'), 'utf8')
  // 28 px high at 3x (the logo's ratio is 239.08 / 55.2).
  await shot(browser, logo, 'logo.png', { width: 364, height: 84, inner: 364 })
  // Placeholders until the icon and the launch screen are drawn (needs-design).
  await shot(browser, logo, 'icon.png', {
    width: 1024,
    height: 1024,
    background: '#ffffff',
    inner: 760,
  })
  await shot(browser, logo, 'splash-icon.png', { width: 1024, height: 1024, inner: 760 })
  await shot(browser, illustration(2), 'illustration-document.png', {
    width: 360,
    height: 360,
    inner: 360,
  })
  await shot(browser, illustration(4.5), 'illustration-document-sm.png', {
    width: 120,
    height: 120,
    inner: 120,
  })
  for (const name of ICONS)
    await shot(browser, iconSvg(name), `icons/${name}.png`, { width: 120, height: 120, inner: 120 })
  await browser.close()
  writeFileSync(
    join(out, 'icons/README.md'),
    `Rendered by \`mobile/scripts/render-assets.cjs\` from the kit's icons: ${ICONS.join(', ')}.\n`,
  )
})()
