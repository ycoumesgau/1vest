import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { gallerySections } from '../gallery/sections'

// Each text the kit writes is read through `t`. Rendered in English, a component that forgets to
// pass its `locale` on reads the French default: every call to `t` is recorded here.
const calls = vi.hoisted(() => [] as { key: string; locale: string | undefined }[])
vi.mock('@1vest/i18n', async (original) => {
  const i18n = await original<typeof import('@1vest/i18n')>()
  return {
    ...i18n,
    t: (key: Parameters<typeof i18n.t>[0], locale?: Parameters<typeof i18n.t>[1]) => {
      calls.push({ key, locale })
      return i18n.t(key, locale)
    },
  }
})

describe('the locale of the kit', () => {
  for (const locale of ['en', 'fr'] as const)
    it(`each specimen rendered in ${locale} reads every text of the kit in ${locale}`, () => {
      const wrong: string[] = []
      let read = 0
      for (const section of gallerySections)
        for (const { name, Demo } of section.specimens) {
          calls.length = 0
          renderToStaticMarkup(<Demo locale={locale} />)
          read += calls.length
          for (const call of calls)
            if (call.locale !== locale) wrong.push(`${name}: ${call.key} in ${call.locale}`)
        }
      expect(read).toBeGreaterThan(200)
      expect([...new Set(wrong)]).toEqual([])
    })
})
