import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import configPromise from '../payload.config'

/** The 1vest favicon.ico (the symbol tile, ink and bronze): six images, 256 to 16 px. */
const SHA256 = 'ac4e27de0de64ded66b1ec313a454b0957ab8a677853ef7792f60597ca1edf57'

const sha256 = (file: string) =>
  existsSync(file) ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'missing'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')

/** The 1vest favicon on every web app (#423): the portals by Next's file convention, the CMS admin by Payload's meta. */
describe('the 1vest favicon', () => {
  it('is a file convention of each portal', () => {
    const wrong = ['investor', 'partner', 'backoffice'].filter(
      (app) => sha256(path.join(root, 'apps', app, 'src/app/favicon.ico')) !== SHA256,
    )
    expect(wrong).toEqual([])
  })

  it("replaces Payload's icon in the CMS admin with a file core serves", async () => {
    const config = await configPromise
    const icons = config.admin.meta.icons
    const urls = (Array.isArray(icons) ? icons : []).map((icon) =>
      typeof icon === 'object' && icon !== null && 'url' in icon ? String(icon.url) : '',
    )
    expect(urls).toEqual(['/favicon.ico'])
    expect(sha256(path.join(root, 'apps/core/public/favicon.ico'))).toBe(SHA256)
  })
})
