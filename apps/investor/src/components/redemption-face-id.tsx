'use client'

import type { FaceIdSigning } from '@1vest/portal/native/face-id'
import { Button, Icon } from '@1vest/ui'
import type { ReactNode } from 'react'

// INV-26 in the app (D1 v256 `MRachatFaceId`, `MRachatConfirmerFaceId`, `MRachatFaceIdEtats`,
// #641): the request confirmed with Face ID in the kit's sign sheet, its code by e-mail in the
// same sheet. What the page's server wrote, and the sheet the request's figures complete.

export type Row = { label: ReactNode; value: ReactNode }
type Biometric = 'faceid' | 'android'
type Both = Record<Biometric, string>

/** What the page's server gives when the session's phone confirms with Face ID. */
export type RedemptionFaceId = {
  /** « Préparée par » and « Fonds et part », before the request's figures. */
  before: Row[]
  /** « Centralisation » and « Compte crédité », after them. */
  after: Row[]
  texts: {
    /** « Confirmer avec Face ID », or Android's words. */
    face: Both
    failed: Both
    refused: Both
    /** « Demande confirmée avec Face ID le {{date}} à {{time}}. Vous pouvez l'annuler … » */
    done: Both
    title: string
    doneTitle: string
    note: string
    saving: string
    see: string
    /** D1 v254 `MFeuilleAttenteEtats`: the code being sent, or not sent. */
    sending: string
    codeFailed: string
  }
}

/** The sheet's flow for the request: its rows, its states' words, and its acts. */
export function redemptionSigning(
  f: RedemptionFaceId,
  figures: Row[],
  biometric: Biometric,
  challenge: () => Promise<string | number | null>,
  sign: (message: string, proof: string) => Promise<{ ok: boolean }>,
): FaceIdSigning {
  return {
    sheet: {
      title: f.texts.title,
      rows: [...f.before, ...figures, ...f.after],
      texts: { face: f.texts.face[biometric], failed: f.texts.failed[biometric] },
      saving: f.texts.saving,
      doneTitle: f.texts.doneTitle,
      doneText: (at) =>
        f.texts.done[biometric].replace('{{date}}', at.date).replace('{{time}}', at.time),
      doneAction: f.texts.see,
      doneVariant: 'primary',
      savingInPlace: true,
      doneAfterRows: true,
      refused: f.texts.refused[biometric],
    },
    note: f.texts.note,
    challenge,
    sign,
  }
}

/** « Confirmer avec Face ID » in the page's box: it opens the sheet (D1 v256). */
export function FaceIdButton({
  label,
  expanded,
  disabled,
  onClick,
}: {
  label: string
  expanded: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <div className="iv-sign__face">
      <span className="iv-sign__faceicon">
        <Icon name="face" />
      </span>
      <Button size="lg" disabled={disabled} aria-expanded={expanded} onClick={onClick}>
        {label}
      </Button>
    </div>
  )
}

/**
 * The code by e-mail in the sheet (D1 v256, v254): once sent, the field with « Confirmer ma
 * demande » and « Confirmer avec Face ID »; while `core` sends it, the line with the small
 * spinner; not sent, the failure with « Renvoyer le code ». The page's banners otherwise.
 */
export function SheetCode({
  codeBox,
  sent,
  sending,
  failed,
  hour,
  banner,
  confirm,
  resend,
  retry,
  faceOff,
  texts,
}: {
  codeBox: ReactNode
  sent: boolean
  sending: boolean
  failed: boolean
  /** The hour's cap of codes: Face ID stays her way on (D1 v250 `RachatCodeEtats`). */
  hour: boolean
  banner: ReactNode
  confirm: { label: string; busy: boolean; disabled: boolean; onClick: () => void }
  resend: { label: string; onClick: () => void }
  retry: { label: string; onClick: () => void }
  /**
   * The phone's hour of Face ID spent (429): « Confirmer avec Face ID » is not offered (#897). Read
   * at render, as the sheet's hook that knows it is built with this very element.
   */
  faceOff?: () => boolean
  texts: { sending: string; codeFailed: string }
}) {
  const off = faceOff?.() ?? false
  const faceAgain = off ? null : (
    <Button variant="tertiary" disabled={confirm.busy} onClick={retry.onClick}>
      {retry.label}
    </Button>
  )
  if (sent)
    return (
      <>
        {banner}
        {codeBox}
        <div className="iv-signsheet__face">
          <Button
            size="lg"
            busy={confirm.busy}
            disabled={confirm.disabled}
            onClick={confirm.onClick}
          >
            {confirm.label}
          </Button>
          {faceAgain}
        </div>
      </>
    )
  if (sending)
    return (
      <p className="iv-signsheet__msg" role="status">
        <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
        <span>{texts.sending}</span>
      </p>
    )
  if (failed)
    return (
      <>
        <p className="iv-signsheet__msg" role="alert">
          <Icon name="error" />
          <span>{texts.codeFailed}</span>
        </p>
        <div className="iv-signsheet__face">
          <Button size="lg" onClick={resend.onClick}>
            {resend.label}
          </Button>
          {faceAgain}
        </div>
      </>
    )
  // The hour's cap (D1 v250 `RachatCodeEtats`): no code, Face ID again, unless its own is spent.
  if (hour && off) return banner ?? null
  if (hour)
    return (
      <>
        {banner}
        <div className="iv-signsheet__face">
          <Button size="lg" onClick={retry.onClick}>
            {retry.label}
          </Button>
        </div>
      </>
    )
  // A request that moved: its banner alone.
  return banner ?? null
}
