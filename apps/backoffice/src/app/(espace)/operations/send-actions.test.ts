import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-80 « Simuler l'envoi »: back to the list it came from, never to another site.
const write = vi.fn()
vi.mock('../../../lib/core', () => ({ write: (...a: unknown[]) => write(...a) }))
vi.mock('next/cache', () => ({ revalidatePath: () => {} }))
vi.mock('next/navigation', () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`)
  },
}))
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))

const { sendOutgoing } = await import('./send-actions')
const form = (back: string) => {
  const f = new FormData()
  f.set('payment', 'p-1')
  f.set('back', back)
  return f
}
beforeEach(() => {
  write.mockReset()
  write.mockResolvedValue({ status: 200, body: {} })
})

describe('sendOutgoing', () => {
  it('sends the payment, then goes back to the filtered list', async () => {
    await expect(sendOutgoing(form('/operations?sens=envoyer&objet=refund'))).rejects.toThrow(
      'redirect /operations?sens=envoyer&objet=refund&fait=payment.sent',
    )
    expect(write).toHaveBeenCalledWith('payments/p-1/send')
  })
  it('never goes back to another site', async () => {
    for (const back of ['//evil.example', 'https://evil.example/operations', '/admin']) {
      await expect(sendOutgoing(form(back))).rejects.toThrow(
        'redirect /operations?sens=envoyer&fait=payment.sent',
      )
    }
  })
})
