import { describe, expect, it } from 'vitest'
import { cmsSubjectId } from '../domain/register/cms'
import { changedFields, kept, lockBeforeChange } from './register'

/**
 * The CMS's changes in the register (`docs/adr/2026-12-14-register-cms.md`): every collection a
 * builder edits carries the hooks. The connector's own collections keep their journal instead.
 */
const WITHOUT_REGISTER = new Set(['mcp-connections', 'mcp-codes', 'mcp-journal'])

describe('the CMS in the register', () => {
  it('is carried by every collection of the CMS but the connector’s own', async () => {
    const config = await (await import('../payload.config')).default
    const own = config.collections.filter((c) => !c.slug.startsWith('payload-'))
    expect(own.length > WITHOUT_REGISTER.size).toBe(true)
    const missing = own
      .filter((c) => !WITHOUT_REGISTER.has(c.slug))
      .filter(
        (c) =>
          !c.hooks.beforeOperation?.includes(lockBeforeChange) ||
          (c.hooks.afterChange?.length ?? 0) === 0 ||
          (c.hooks.afterDelete?.length ?? 0) === 0,
      )
      .map((c) => c.slug)
    expect(missing).toEqual([])
  })

  it('names the fields that changed, not the ones Payload sets', () => {
    expect(
      changedFields(
        { id: 1, text: 'a', code: 'x', updatedAt: '1' },
        { id: 1, text: 'b', code: 'x', updatedAt: '2' },
      ),
    ).toEqual(['text'])
    expect(changedFields({ aliases: [{ form: 'a' }] }, { aliases: [{ form: 'a' }] })).toEqual([])
  })

  it('gives one document one subject, and two documents two', () => {
    const id = cmsSubjectId('texts', 4)
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(cmsSubjectId('texts', 4)).toBe(id)
    expect(cmsSubjectId('texts', 5)).not.toBe(id)
    expect(cmsSubjectId('glossary', 4)).not.toBe(id)
  })

  it('keeps a value well formed for jsonb, a long one cut on a whole character', () => {
    const long = `x${'😀'.repeat(1500)}`
    const cut = kept(long) as string
    expect(cut.endsWith('…')).toBe(true)
    expect(cut.length).toBe(2001)
    expect(
      /[\uD800-\uDFFF](?![\uDC00-\uDFFF])/.test(cut.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '')),
    ).toBe(false)
    expect(kept('a\uD800b')).toBe('a\uFFFDb')
    expect(kept({ forms: ['\uDC00'] })).toEqual({ forms: ['\uFFFD'] })
    expect(kept(null)).toBe(null)
  })
})
