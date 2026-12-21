'use client'

import type { Locale } from '@1vest/i18n'
import { useShellPlatform } from '@1vest/portal/native'
import { type FaceIdSigning, useFaceIdSignature } from '@1vest/portal/native/face-id'
import { failedText } from '@1vest/portal/refusal'
import {
  Button,
  Check,
  ConfirmCard,
  ConfirmPage,
  Icon,
  type JourneyStep,
  OtpField,
  StatusBanner,
  TextButton,
} from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useTransition } from 'react'
import type { RecapCard } from '../../lib/recap'
import { cardBack } from '../app-card'
import { Journey, type JourneyTexts } from '../journey'
import { StepHead } from './step-head'

export type RecapTexts = {
  title: string
  lead: string
  blocks: string
  state: { done: string; confirm: string; complete: string }
  confirm: string
  privacyTitle: string
  privacy: string
  privacyMore: string
  commitTitle: string
  commit: string
  certify: string
  certifyHelp: string
  codeNote: string
  ask: string
  codeLabel: string
  /** « Code envoyé à {{to}}, valable 10 minutes. Trois essais. » */
  sent: string
  resend: string
  send: string
  /** « Code incorrect. Il vous reste {{n}} essais. », one and many. */
  wrong: { one: string; other: string }
  attempts: { title: string; body: string }
  expired: { title: string; body: string }
  failed: string
}

type Phase = { to: string; wrong: number; refused?: 'attempts' | 'expired' } | null

type Row = { label: string; value: string }

/** « Identité, coordonnées, situation et résidence fiscale. »: the blocks' titles in one sentence. */
export function blockList(titles: string[], locale: Locale): string {
  const lower = titles.map((t, i) => (i === 0 ? t : t.charAt(0).toLowerCase() + t.slice(1)))
  return `${new Intl.ListFormat(locale === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' }).format(lower)}.`
}

/** The file's sheet in the app (D1 v239 `MRecapDossierFaceId` and its states, #455). */
export type FileFaceId = {
  challenge: () => Promise<string | number | null>
  sign: (message: string, proof: string) => Promise<{ ok: boolean }>
  texts: {
    /** « Confirmer avec Face ID », or Android's words. */
    face: { faceid: string; android: string }
    /** « Recevoir un code par e-mail ». */
    code: string
    /** The investor, the blocks confirmed (« {{n}} sur {{total}}, à l'instant »), the declaration. */
    holder: Row
    blocks: Row
    /** « {{n}} sur {{total}} », when some blocks were confirmed on an earlier day. */
    blocksEarlier: string
    declaration: Row
    /** While `core` records the confirmation; while it sends the code, « Envoi du code à
     * i•••••@exemple.fr… »; when it could not (D1 v254 `MFeuilleAttenteEtats`). */
    saving: string
    sending: string
    codeFailed: string
    /** « Vos cinq blocs sont confirmés », « Votre bloc est confirmé »; the numbers in words. */
    all: { many: string; one: string }
    numbers: Record<number, string>
    note: string
    failed: { faceid: string; android: string }
    doneTitle: string
    /** « Dossier confirmé avec Face ID le {{date}} à {{time}}. Nos équipes le vérifient. » */
    done: { faceid: string; android: string }
    continue: string
  }
}

/**
 * INV-48 « Récapitulatif du dossier » without the automatic reading (D1 v208 `RecapDossierSaisi`,
 * `RecapDossierCode`, `RecapDossierCodeEtats`): one card per block, each confirmed by the holder;
 * the foot counts the blocks left and leads to the next; once none is left and « Je certifie… »
 * is ticked, « Confirmer avec un code » asks `core` for the code, which the box then takes, with
 * « Confirmer mon dossier »: the file is confirmed and submitted. In the app, with `faceId`,
 * « Confirmer avec Face ID » opens the file's sheet, and its code by e-mail comes in the same
 * sheet (D1 v239 #455).
 */
export function Recap({
  steps,
  cards: given,
  confirmBlocks,
  requestCode,
  confirmFile,
  base,
  done: after,
  savedAt,
  appCard,
  faceId,
  texts,
  journey,
  locale,
}: {
  steps: JourneyStep[]
  cards: RecapCard[]
  confirmBlocks: (blockIds: string[]) => Promise<{ ok: boolean; status?: number }>
  requestCode: () => Promise<{ ok: boolean; to?: string; status?: number }>
  confirmFile: (
    code: string,
  ) => Promise<{ ok: true } | { ok: false; code?: string; status?: number }>
  /** Where the steps live: `/dossier` or `/souscrire/{id}`. */
  base: string
  /** Where a confirmed file goes: the home, or the amount of the order. */
  done: string
  savedAt?: string
  /** The app card under « Confirmer votre dossier » (PRD 1.13, D1 v239 #397). */
  appCard?: ReactNode
  faceId?: FileFaceId
  texts: RecapTexts
  journey: JourneyTexts
  locale: Locale
}) {
  const router = useRouter()
  const [now, setNow] = useState<string[]>([])
  const [certified, setCertified] = useState(false)
  const [phase, setPhase] = useState<Phase>(null)
  const [code, setCode] = useState('')
  // The code `core` just refused: « Confirmer mon dossier » waits for another (D1 v208).
  const [refusedCode, setRefusedCode] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // `core`'s status when it refused (a Face ID challenge, #897): its own text, not « Réessayez ».
  const [refusal, setRefusal] = useState<number | undefined>()
  const fail = (ok: boolean, status?: number) => {
    setRefusal(ok ? undefined : status)
    setFailed(!ok)
  }
  const [pending, start] = useTransition()
  const cards = given.map((c) =>
    c.state === 'confirm' && now.includes(c.id) ? { ...c, state: 'done' as const } : c,
  )
  const left = cards.filter((c) => c.state !== 'done')
  const first = left[0]
  // As the bar in a browser: the file is confirmed once no block is left and the box is ticked.
  const ready = certified && left.length === 0

  const confirm = (card: RecapCard) =>
    start(async () => {
      const result = await confirmBlocks(card.blockIds)
      fail(result.ok, result.status)
      if (result.ok) setNow((ids) => [...ids, card.id])
    })
  const ask = () =>
    start(async () => {
      const result = await requestCode()
      fail(result.ok, result.status)
      if (result.ok) {
        setCode('')
        setPhase({ to: result.to ?? '', wrong: 0 })
      }
    })
  const send = () =>
    start(async () => {
      const result = await confirmFile(code)
      if (result.ok) {
        cardBack()
        router.push(after)
        return
      }
      if (result.code === 'attempts' || result.code === 'expired')
        setPhase((p) => p && { ...p, refused: result.code as 'attempts' | 'expired' })
      else if (result.code === 'invalid') {
        setRefusedCode(code)
        const wrong = (phase?.wrong ?? 0) + 1
        setPhase((p) => p && { ...p, wrong, refused: wrong >= 3 ? 'attempts' : undefined })
      } else fail(false, result.status)
    })
  const remaining = 3 - (phase?.wrong ?? 0)
  const platform = useShellPlatform() === 'android' ? 'android' : 'faceid'

  const f = faceId?.texts
  const signing: FaceIdSigning | undefined =
    faceId && f
      ? {
          sheet: {
            title: texts.confirm,
            rows: [
              f.holder,
              {
                label: f.blocks.label,
                // « à l'instant » only when every block was confirmed now, on this page.
                value: (now.length === cards.length - left.length
                  ? f.blocks.value
                  : f.blocksEarlier
                )
                  .replace('{{n}}', String(cards.length - left.length))
                  .replace('{{total}}', String(cards.length)),
              },
              f.declaration,
            ],
            texts: { face: f.face[platform], failed: f.failed[platform] },
            doneTitle: f.doneTitle,
            doneText: (at) =>
              f.done[platform].replace('{{date}}', at.date).replace('{{time}}', at.time),
            doneRows: [],
            doneAction: f.continue,
            doneVariant: 'primary',
            saving: f.saving,
          },
          note: f.note,
          challenge: faceId.challenge,
          sign: faceId.sign,
        }
      : undefined

  const codeBox = phase && (
    <>
      <div className="iv-sign__code">
        {/* Refused, the code's label stays above its banner (D1 v208 `RecapDossierCodeEtats`). */}
        {phase.refused && <span className="iv-field__label">{texts.codeLabel}</span>}
        {phase.refused === 'attempts' ? (
          <StatusBanner tone="warning" title={texts.attempts.title} wide locale={locale}>
            {texts.attempts.body}
          </StatusBanner>
        ) : phase.refused === 'expired' ? (
          <StatusBanner icon="clock" title={texts.expired.title} wide locale={locale}>
            {texts.expired.body} <TextButton onClick={ask}>{texts.resend}</TextButton>
          </StatusBanner>
        ) : (
          <>
            <OtpField
              label={texts.codeLabel}
              value={code}
              onChange={setCode}
              error={
                phase.wrong > 0
                  ? (remaining === 1 ? texts.wrong.one : texts.wrong.other).replace(
                      '{{n}}',
                      String(remaining),
                    )
                  : undefined
              }
              locale={locale}
            />
            <p className="iv-sign__hint">
              {texts.sent.replace('{{to}}', phase.to)}{' '}
              <TextButton onClick={ask}>{texts.resend}</TextButton>
            </p>
          </>
        )}
      </div>
      <div>
        <Button
          busy={pending}
          // The box stays open with the code (D1 v208): unticked, the file is not sent.
          disabled={
            !certified || code.length < 6 || code === refusedCode || phase.refused !== undefined
          }
          onClick={send}
        >
          {texts.send}
        </Button>
      </div>
    </>
  )

  const face = useFaceIdSignature({
    signing,
    next: after,
    onCode: ask,
    onRefused: (status) => fail(false, status),
    onDone: () => {
      cardBack()
      router.push(after)
    },
    // The code of `RecapDossierCode` in the same sheet: while `core` sends it, the address with
    // the kit's small spinner; not sent, the failure and « Renvoyer le code » (D1 v254).
    code:
      codeBox ||
      (pending && f ? (
        <p className="iv-signsheet__msg" role="status">
          <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
          <span>{f.sending}</span>
        </p>
      ) : failed && f ? (
        <p className="iv-signsheet__msg" role="alert">
          <Icon name="error" />
          <span>
            {f.codeFailed} <TextButton onClick={ask}>{texts.resend}</TextButton>
          </span>
        </p>
      ) : null),
    busy: pending,
    locale,
  })
  const inApp = face.active && f

  return (
    <Journey
      steps={steps}
      // With the code, the box holds the only action (D1 v208 `RecapDossierCode`).
      next={
        phase
          ? undefined
          : {
              href: '#h-conf',
              // In the app, the bar leads to the box, whose button opens the sheet (D1 v239).
              label: inApp ? f.face[platform] : texts.ask,
              held: !certified,
              waitsFor: 'inv-recap-certify',
              busy: pending,
              onClick: inApp ? undefined : ask,
            }
      }
      left={
        phase
          ? undefined
          : {
              left: left.length,
              nature: 'blocks',
              next: first && { name: first.title, href: `#${first.id}` },
            }
      }
      texts={journey}
      locale={locale}
    >
      <div className="inv-journey-body inv-top inv-recap">
        <StepHead
          title={texts.title}
          lead={texts.lead}
          view={{ state: 'saved', at: savedAt ?? null, fields: {} }}
          onRetry={() => undefined}
          locale={locale}
        />
        {inApp && cards.length > 0 && left.length === 0 && (
          // D1 v239 `MRecapDossierFaceId`: every block confirmed, named in one sentence.
          <StatusBanner
            tone="success"
            wide
            title={
              cards.length === 1
                ? f.all.one
                : f.all.many.replace('{{count}}', f.numbers[cards.length] ?? String(cards.length))
            }
            locale={locale}
          >
            {blockList(
              cards.map((c) => c.title),
              locale,
            )}
          </StatusBanner>
        )}
        {failed && (
          <StatusBanner tone="error" wide locale={locale}>
            {failedText(refusal, texts.failed, locale)}
          </StatusBanner>
        )}
        <section className="inv-stack inv-gap16" aria-labelledby="h-blocs">
          <h2 className="iv-t-title-3" id="h-blocs">
            {texts.blocks}
          </h2>
          <ConfirmPage pairs due locale={locale}>
            {cards.map((card) => (
              <ConfirmCard
                key={card.id}
                id={card.id}
                title={card.title}
                status={
                  card.state === 'done'
                    ? { tone: 'success', label: texts.state.done }
                    : card.state === 'complete'
                      ? { tone: 'info', label: texts.state.complete }
                      : { tone: 'warning', label: texts.state.confirm }
                }
                items={card.items}
                keepFrom
                confirmedNow={now.includes(card.id)}
                confirmedOn={now.includes(card.id) ? undefined : card.confirmedOn}
                onConfirm={card.state === 'confirm' && !phase ? () => confirm(card) : undefined}
                // « Modifier » stays while the code is typed (D1 v208 `RecapDossierCode`).
                onEdit={() => router.push(`${base}/${card.step}`)}
                locale={locale}
              />
            ))}
          </ConfirmPage>
        </section>
        <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-conf">
          <h2 className="iv-t-headline" id="h-conf">
            {texts.confirm}
          </h2>
          <p className="iv-t-footnote iv-muted inv-flat">
            <b>{texts.privacyTitle}</b> {texts.privacy}{' '}
            <a className="iv-link iv-nowrap" href="/donnees-personnelles">
              {texts.privacyMore}
            </a>
          </p>
          <p className="iv-t-footnote iv-muted inv-flat">
            <b>{texts.commitTitle}</b> {texts.commit}
          </p>
          <Check
            id="inv-recap-certify"
            label={texts.certify}
            description={texts.certifyHelp}
            checked={certified}
            onChange={(event) => setCertified(event.currentTarget.checked)}
          />
          {inApp && !(phase && !face.expanded) ? (
            // In the app: Face ID, and the code by e-mail in its sheet (D1 v239 `MRecapDossierFaceId`).
            <div className="iv-sign__face">
              <span className="iv-sign__faceicon">
                <Icon name="face" />
              </span>
              <Button
                size="lg"
                disabled={!ready || pending}
                aria-expanded={face.expanded}
                onClick={face.open}
              >
                {f.face[platform]}
              </Button>
              <Button
                variant="tertiary"
                size="sm"
                disabled={!ready || pending}
                // From the box, the code comes in the box, as in a browser.
                onClick={ask}
              >
                {f.code}
              </Button>
            </div>
          ) : !phase ? (
            <p className="iv-t-footnote iv-muted inv-flat">{texts.codeNote}</p>
          ) : (
            codeBox
          )}
        </section>
        {appCard}
        {face.sheet}
      </div>
    </Journey>
  )
}
