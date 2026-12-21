import { describe, expect, it, vi } from 'vitest'

// `core` and Next stood in for: the body `requirementAction` sends for a piece (#689, #322).
const core = vi.hoisted(() => ({ write: vi.fn(), subscriptionOf: vi.fn() }))
vi.mock('../../lib/core', () => core)
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ cookies: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { requirementAction } = await import('./actions')

const form = (values: Record<string, string>) => {
  const data = new FormData()
  for (const [k, v] of Object.entries(values)) data.set(k, v)
  return data
}

describe('a decision on a piece', () => {
  it('sends the panel’s code and its words to core', async () => {
    core.write.mockResolvedValue({ status: 200, body: {} })
    await expect(
      requirementAction(
        form({
          requirement: 'r1',
          action: 'reject',
          back: '/souscriptions/s1',
          code: 'wrong_person',
          reason: 'Pas la personne : Autre nom.',
        }),
      ),
    ).rejects.toThrow(/redirect/)
    expect(core.write).toHaveBeenLastCalledWith('requirements/r1/actions/reject', {
      reason: 'wrong_person',
      message: 'Pas la personne : Autre nom.',
    })
  })

  describe('BO-41 « Accepter » goes on to the next piece still to decide', () => {
    const decide = async (values: Record<string, string>, status = 200) => {
      core.write.mockResolvedValue({ status, body: status === 200 ? {} : { error: 'conflict' } })
      const to = await requirementAction(
        form({ requirement: 'r1', back: '/conformite/dossiers/f1?piece=r1', ...values }),
      ).catch((e: Error) => e.message)
      return String(to).replace(/^redirect /, '')
    }
    const next = '/conformite/dossiers/f1?piece=r2'

    it('opens the next piece once accepted', async () => {
      expect(await decide({ action: 'accept', next })).toMatch(
        /^\/conformite\/dossiers\/f1\?piece=r2&fait=/,
      )
    })

    it('stays on the piece when refused, or when core refuses the decision', async () => {
      expect(await decide({ action: 'reject', code: 'blurry', next })).toMatch(/piece=r1&fait=/)
      expect(await decide({ action: 'accept', next }, 409)).toMatch(/piece=r1&erreur=/)
    })

    it('never leaves the portal for a next piece named elsewhere', async () => {
      for (const elsewhere of ['//evil.example/x', 'https://evil.example/', '/\\evil.example']) {
        expect(await decide({ action: 'accept', next: elsewhere })).toMatch(
          /^\/conformite\/dossiers\/f1\?piece=r1&fait=/,
        )
      }
    })

    // D3 v210 states 3, 4 and 6: a waiver's panel stays open on its error, closes on success, and
    // its toast says the waiver given or refused; a word outside the two is the action's own.
    it('closes a waiver’s panel on success, never elsewhere, with its own toast', async () => {
      const after = '/conformite/dossiers/f1?piece=r1'
      const back = `${after}&dispense=donner`
      const waive = (values: Record<string, string>, status = 200) =>
        decide({ action: 'waive', reason: 'Sans objet', back, ...values }, status)
      expect(await waive({ after, told: 'waiver_given' })).toBe(
        `${after}&fait=requirement.waiver_given`,
      )
      expect(
        await decide({ action: 'reject', reason: 'Déposez-le.', after, told: 'waiver_refused' }),
      ).toBe(`${after}&fait=requirement.waiver_refused`)
      expect(await waive({ after, told: 'accept' })).toBe(`${after}&fait=requirement.waive`)
      expect(await waive({ after }, 409)).toMatch(/dispense=donner&erreur=/)
      for (const elsewhere of ['//evil.example/x', 'https://evil.example/', '/\\evil.example']) {
        expect(await waive({ after: elsewhere })).toMatch(
          /^\/conformite\/dossiers\/f1\?piece=r1&dispense=donner&fait=/,
        )
      }
    })
  })
})
