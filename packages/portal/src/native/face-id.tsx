'use client'

// Face ID inside the app (MOB-04): INV-54's signature (D1 `MSignature`), INV-57's mandate and
// INV-48's file (D1 v239 `MReglementMandatFaceId`, `MRecapDossierFaceId`, #455). The kit's
// `SignSheet`, hosted as a modal sheet (D0 v103, #458), `core`'s challenge, the phone's Face ID,
// then the act with its proof. The page keeps its code by e-mail as the fallback; in a browser
// this does nothing.
import type { Locale } from '@1vest/i18n'
import { SignSheet, type SignSheetTexts } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { failedText } from '../refusal'
import { useInShell, useShellPlatform } from './use-shell'
import { faceIdInShell, postToShell } from './web'

type Row = { label: ReactNode; value: ReactNode }
type Stamp = { date: string; time: string }

/**
 * What the page gives when the session's phone confirms with Face ID: what the sheet says again,
 * the challenge asked of `core` for this act, and the act with the phone's proof. An order says
 * its fund, amount and total (INV-54); a mandate or a file gives its own `sheet` (#455).
 */
export type FaceIdSigning = {
  fund?: string
  amount?: number
  total?: number
  sheet?: {
    title: ReactNode
    rows: Row[]
    texts?: Omit<SignSheetTexts, 'done'>
    /** While `core` records the act: « Enregistrement de la signature… » by default. */
    saving?: ReactNode
    /** Once done: the sheet's title, its sentence with the time, its rows, and its button. */
    doneTitle?: ReactNode
    doneText?: (at: Stamp) => ReactNode
    doneRows?: Row[]
    /** « Fermer », « Continuer »: done, the sheet waits for it; without it, it goes after a second. */
    doneAction?: ReactNode
    /** « Fermer » is secondary, « Continuer » primary (D1 v239). */
    doneVariant?: 'primary' | 'secondary'
    /**
     * A redemption's sheet (D1 v256 #641): the waiting line in the buttons' place while `core`
     * records; done, the rows before its line; 1vest refusing Face ID, the sheet says so with
     * the code by e-mail (`refused`) instead of closing.
     */
    savingInPlace?: boolean
    doneAfterRows?: boolean
    refused?: ReactNode
  }
  /** The line under the sheet: the fund's withdrawal sentence, « Vous signez seulement ce mandat… ». */
  note?: ReactNode
  /** The text Face ID signs, `core`'s status when it refused the challenge, or null. */
  challenge: () => Promise<string | number | null>
  /** A refusal gives its status back: the page says its class (#897 lot E). */
  sign: (message: string, proof: string) => Promise<{ ok: boolean; status?: number }>
}

type Sheet = 'ask' | 'failed' | 'done' | 'code' | 'refused'

/** D0 v103: under 300 ms, nothing changes; then the sheet says what it waits for. */
export const WAIT_SHOWN_AFTER = 300

/** The date and the time an act was recorded, in Paris, in the page's language. */
export const stamp = (locale: Locale, at = new Date()): Stamp => {
  const f = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      ...o,
    }).format(at)
  return {
    date: f({ day: '2-digit', month: '2-digit', year: 'numeric' }),
    time: f({ hour: '2-digit', minute: '2-digit' }),
  }
}

/**
 * The sheet's flow. `active` when the page runs in the shell and `signing` is given: the page then
 * shows the gesture `open` opens (with `aria-expanded={expanded}`), and renders `sheet`. Cancelled,
 * the sheet stays; Face ID failed, it says so with the same choice; `core` refusing the challenge
 * or the act, or the phone without its secret, closes it and the page says the act failed
 * (`onRefused`, with its code as the way on); with the sheet's `refused`, the sheet says so
 * itself, its code by e-mail the one way on (D1 v256), unless `core` refused the act outright
 * (403, 404, 409). A 429 is the phone's hour: Face ID is not offered again (`capped`). While Face ID or `core` answers, the sheet waits
 * (D0 v103) and neither Escape nor the scrim closes it. Done, it says so; then `next` after a
 * second, or, with `doneAction`, when that button is pressed (`onDone`, else `next`).
 * « Recevoir un code par e-mail » closes the sheet for the page's code, or, with `code`, shows it
 * in the sheet (D1 v239: « dans la même feuille »). The shell's haptics follow `core`'s answer,
 * not Face ID's (PRD 11.2, rule 6).
 */
export function useFaceIdSignature({
  signing,
  next,
  onCode,
  onRefused,
  onDone,
  code,
  busy = false,
  locale,
}: {
  signing: FaceIdSigning | undefined
  next: string
  onCode: () => void
  /** `core`'s status when it refused the act; none when the challenge or the phone failed. */
  onRefused: (status?: number) => void
  onDone?: () => void
  /** The code by e-mail inside the sheet, once asked: the field, its help and its button. */
  code?: ReactNode
  /** The page's own call in the sheet (the code by e-mail being checked): the sheet holds. */
  busy?: boolean
  locale: Locale
}): {
  active: boolean
  open: () => void
  close: () => void
  expanded: boolean
  sheet: ReactNode
  biometric: 'faceid' | 'android'
  /** Face ID again from the code in the sheet (« Confirmer avec Face ID », D1 v256). */
  retry: () => void
  /**
   * `core` refused the challenge for the phone's hour (429, ten an hour): Face ID is not offered
   * again on this page; a sheet with `refused` keeps its code by e-mail (#897).
   */
  capped: boolean
} {
  const app = useInShell()
  // Android says « empreinte ou visage » where the iPhone says Face ID (owner, 2026-12-01, #375).
  const biometric = useShellPlatform() === 'android' ? 'android' : 'faceid'
  const router = useRouter()
  const [state, setState] = useState<Sheet | null>(null)
  const [signedAt, setSignedAt] = useState<Stamp | undefined>()
  const [waiting, setWaiting] = useState<'biometric' | 'saving' | undefined>()
  const [shown, setShown] = useState(false)
  const [capped, setCapped] = useState(false)
  // While `core` or Face ID is answering, the sheet asks nothing again: the act may still be
  // signed. A ref, set at the tap, so that a second tap before React renders is held.
  const pending = useRef(false)
  // The page keeps `signing` while its sheet is open, even once the act it recorded no longer
  // offers it (a mandate signed): the done state then still says what was signed.
  const given = signing
  // The phone's hour spent, a page without the sheet's own refusal takes its code by e-mail, as in
  // a browser: its Face ID would be refused again (#897).
  const active = app && Boolean(given) && !(capped && given?.sheet?.refused === undefined)

  // The waiting line shows only past 300 ms (D0 v103); the sheet holds from the tap. The page's
  // own wait (`busy`: a code checked or sent) shows the same way.
  const held = waiting ?? (busy ? 'saving' : undefined)
  useEffect(() => {
    if (!held) return setShown(false)
    const timer = setTimeout(() => setShown(true), WAIT_SHOWN_AFTER)
    return () => clearTimeout(timer)
  }, [held])

  const close = () => {
    if (pending.current || busy) return
    setState(null)
  }
  const refused = (status?: number) => {
    postToShell({ type: 'haptic', kind: 'error' })
    if (status === 429) setCapped(true)
    // The sheet's own refusal offers the code by e-mail, saying the phone's hour when it is spent;
    // an act `core` refuses outright (403, 404, 409) would refuse the code too: the page says it
    // instead (#897).
    const outright = status === 403 || status === 404 || status === 409
    if (given?.sheet?.refused !== undefined && !outright) return setState('refused')
    setState(null)
    onRefused(status)
  }
  const finish = () => {
    if (onDone) {
      setState(null)
      onDone()
    } else router.push(next)
  }

  const withFaceId = async () => {
    // Held while the page waits on `core` too: the code and Face ID never sign the act twice.
    if (!given || pending.current || busy) return
    pending.current = true
    setWaiting('biometric')
    try {
      await flow(given)
    } finally {
      pending.current = false
      setWaiting(undefined)
    }
  }

  const flow = async (given: FaceIdSigning) => {
    const message = await given.challenge().catch(() => null)
    // `core` refusing the challenge says why, as a refused act does (#897).
    if (typeof message === 'number') return refused(message)
    if (!message) return refused()
    const answer = await faceIdInShell(message)
    if (!answer.ok) {
      // A cancel is not a failure; Face ID failed says so on the sheet (the shell's haptic).
      if (answer.reason === 'cancelled') return setState('ask')
      if (answer.reason === 'failed') return setState('failed')
      return refused()
    }
    setWaiting('saving')
    const result: { ok: boolean; status?: number } = await given
      .sign(message, answer.proof)
      .catch(() => ({ ok: false }))
    if (!result.ok) return refused(result.status)
    postToShell({ type: 'haptic', kind: 'signature' })
    setSignedAt(stamp(locale))
    setState('done')
    if (given.sheet?.doneAction) return
    await new Promise((resolve) => setTimeout(resolve, 1000))
    router.push(next)
  }

  const custom = given?.sheet
  const sheet =
    active && given ? (
      <SignSheet
        open={state !== null}
        onClose={close}
        fund={given.fund}
        amount={given.amount}
        total={given.total}
        title={custom?.title}
        rows={custom?.rows}
        state={state ?? 'ask'}
        signedAt={signedAt}
        waiting={held}
        waitShown={shown}
        saving={custom?.saving}
        note={given.note}
        code={code}
        texts={{
          ...custom?.texts,
          done: custom?.doneText && signedAt ? custom.doneText(signedAt) : undefined,
          refused:
            capped && custom?.refused !== undefined ? failedText(429, '', locale) : custom?.refused,
        }}
        savingInPlace={custom?.savingInPlace}
        doneAfterRows={custom?.doneAfterRows}
        doneTitle={custom?.doneTitle}
        doneRows={custom?.doneRows}
        doneAction={
          custom?.doneAction
            ? { label: custom.doneAction, onClick: finish, variant: custom.doneVariant }
            : undefined
        }
        onFaceId={() => void withFaceId()}
        biometric={biometric}
        onCode={() => {
          if (pending.current || busy) return
          if (code === undefined) setState(null)
          else setState('code')
          onCode()
        }}
        locale={locale}
      />
    ) : null

  return {
    active,
    // The phone's hour spent: the sheet opens on its code by e-mail, not on Face ID.
    open: () => setState(capped ? 'refused' : 'ask'),
    // Closes the sheet once the page's own act is done; a Face ID still answering keeps it open.
    close: () => {
      if (!pending.current) setState(null)
    },
    expanded: state !== null,
    sheet,
    biometric,
    // From the code in the sheet: Face ID's states again, then the waiting line (D1 v256).
    retry: () => {
      if (pending.current || busy || capped) return
      setState('ask')
      void withFaceId()
    },
    capped,
  }
}
