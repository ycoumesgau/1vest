// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const { InvitationAnswer } = await import('./firm-invitation')

describe('INV-03’s answer, as the guide’s J4 reads it', () => {
  // J4's last step points at the switch still off, then « Accepter » (`J4_SHOW`, steps.ts): with
  // no way named, the bubble had none once she answered (the replay after #1028).
  it('shows the switch to point at while off, then « Accepter »', async () => {
    const SWITCH = '.inv-switch-lead input[role="switch"]:not(:checked)'
    const ACCEPT = '.inv-firminv-buttons .iv-button--primary'
    const host = document.createElement('div')
    document.body.append(host)
    await act(async () =>
      createRoot(host).render(
        <InvitationAnswer
          what={null}
          labelledBy="t"
          texts={{
            switchLabel: 'Montrer',
            switchHelp: '',
            accept: 'Accepter',
            decline: 'Décliner',
            nothing: '',
            failed: '',
          }}
          withSwitch
          answer={async () => ({ ok: true })}
          locale="fr"
        />,
      ),
    )
    const toggle = host.querySelector<HTMLInputElement>(SWITCH)
    expect(toggle).not.toBeNull()
    expect(host.querySelector(ACCEPT)?.textContent).toBe('Accepter')
    await act(async () => toggle?.click())
    expect(host.querySelector(SWITCH)).toBeNull()
    expect(host.querySelector('.inv-switch-lead input[role="switch"]')).not.toBeNull()
  })
})
