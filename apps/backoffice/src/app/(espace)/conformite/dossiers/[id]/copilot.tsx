'use client'

import type { Locale } from '@1vest/i18n'
import { type CopilotOffice, CopilotPanel } from '@1vest/portal/assistant'
import { BottomSheet } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useRef, useSyncExternalStore } from 'react'
import '../../../_parts/copilot-draft.css'
import { dismissDraft, draftStates } from '../../../copilot-actions'

const ACTIONS = { dismiss: dismissDraft, states: draftStates }

/** A phone, as D3 v150 has it: under 800 px of window (`copilot.css` hides the empty column). */
const PHONE = '(max-width: 799.98px)'

/** Whether the window is a phone's; null until the browser says (the server cannot). */
function usePhone(): boolean | null {
  return useSyncExternalStore(
    (change) => {
      const media = window.matchMedia(PHONE)
      media.addEventListener('change', change)
      return () => media.removeEventListener('change', change)
    },
    () => window.matchMedia(PHONE).matches,
    () => null,
  )
}

/**
 * BO-46 beside BO-41's file review (D3 v145 `BO-46-copilote`; BO-42 is not a page of its own yet):
 * the copilot's panel, opened by the head's « IA Copilote » (`?copilote=1`), closed by its own
 * « Fermer ». Its column is the kit's PageColumns side, 420 px and kept in view (`stay`). On a
 * phone it is a full-screen sheet over the review, the panel's own head its only head; closing it
 * brings the review back where it was (D3 v150 `BO-46-copilote-390`).
 */
export function CopilotSide({
  fileId,
  close,
  office,
  label,
  locale,
}: {
  fileId: string
  close: string
  office: CopilotOffice
  /** « Claire, copilote conformité »: the sheet's name on a phone. */
  label: string
  locale: Locale
}) {
  const router = useRouter()
  const phone = usePhone()
  // Escape and « Fermer » close once: the sheet stays until the page answers.
  const leaving = useRef(false)
  const leave = () => {
    if (leaving.current) return
    leaving.current = true
    router.push(close, { scroll: false })
  }
  // Mounted once, where it belongs: a phone's panel never starts in the column first.
  if (phone === null) return null
  const panel = <CopilotPanel fileId={fileId} onClose={leave} drafts={ACTIONS} office={office} />
  if (phone)
    return (
      <BottomSheet
        open
        size="full"
        bare
        className="bo-sheet--chat"
        title={label}
        onClose={leave}
        locale={locale}
      >
        {panel}
      </BottomSheet>
    )
  return <div className="bo-chat--fixed">{panel}</div>
}
