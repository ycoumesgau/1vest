import { onTextRead, t } from '@1vest/i18n'
import { afterEach, describe, expect, it, vi } from 'vitest'

const read = vi.fn(async () => ({ fr: {}, en: {} }))
vi.mock('payload', () => ({ getPayload: vi.fn(async () => ({})) }))
vi.mock('../../payload.config', () => ({ default: {} }))
vi.mock('./read', () => ({ readReplacements: () => read() }))

afterEach(() => onTextRead(null))

const settle = () => new Promise((resolve) => setTimeout(resolve, 10))

describe('core’s own texts', () => {
  it('are read from the CMS once a route or an e-mail asks, never because a module was imported', async () => {
    const { keepTextsFresh } = await import('./load')
    t('portal.signin.title')
    await settle()
    // A test, or a server's start, that only imports the e-mails loads no CMS.
    expect(read.mock.calls.length).toBe(0)
    keepTextsFresh()
    t('portal.signin.title')
    await settle()
    expect(read.mock.calls.length).toBe(1)
  })
})
