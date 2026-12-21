import { describe, expect, it } from 'vitest'
import { shownInHistory } from './lines'

describe('what a history leaves out', () => {
  it('leaves out reads and the saved drafts of her test, keeps the rest', () => {
    expect(shownInHistory('file.read')).toBe(false)
    expect(shownInHistory('suitability.draft_saved')).toBe(false)
    expect(shownInHistory('file.aid_draft_saved')).toBe(false)
    expect(shownInHistory('file.aid_draft_dropped')).toBe(false)
    expect(shownInHistory('suitability.attempted')).toBe(true)
    expect(shownInHistory('task.done')).toBe(true)
  })
})
