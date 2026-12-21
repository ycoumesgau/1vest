'use client'

import type { Locale } from '@1vest/i18n'
import { useShellPlatform } from '@1vest/portal/native'
import { type FaceIdSigning, useFaceIdSignature } from '@1vest/portal/native/face-id'
import { failedText, refusalOf } from '@1vest/portal/refusal'
import { Button, Dialog, Icon, OtpField, PaymentCard, StatusBanner, TextButton } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { type ComponentProps, Fragment, type ReactNode, useState } from 'react'
import type { Done } from '@/lib/done'
import type { MandateSigned } from '@/lib/face-id-acts'

type Card = Omit<ComponentProps<typeof PaymentCard>, 'locale' | 'id' | 'onSwitch' | 'switchTo'>

type Texts = {
  ribFailed: string
  failed: string
  toTransfer: { title: string; body: string; units: string; keep: string; go: string; done: string }
  toDebit: {
    title: string
    body: string
    mandate: string
    rows: { label: string; value: string }[]
    only: string
    keep: string
    code: string
    unavailable: string
  }
  code: {
    title: string
    body: string
    label: string
    sent: string
    back: string
    sign: string
    invalid: string
    expired: string
    attempts: string
    short: string
  }
  signed: { title: string; body: string }
}

/** The mandate's sheet in the app (D1 v239 `MReglementMandatFaceId` and its states, #455). */
export type MandateFaceId = {
  challenge: () => Promise<string | number | null>
  sign: (message: string, proof: string) => Promise<MandateSigned>
  texts: {
    title: string
    rows: { label: string; value: string }[]
    note: string
    /** « Face ID ne vous a pas reconnue… », or Android's words. */
    failed: { faceid: string; android: string }
    doneTitle: string
    /** « Mandat signé avec Face ID le {{date}} à {{time}}. », or Android's words. */
    done: { faceid: string; android: string }
    reference: string
    /** « {{reference}} (fictif) ». */
    referenceValue: string
    account?: { label: string; value: string }
    date: string
    close: string
    /** While `core` sends the code: « Envoi du code à c•••••@exemple.fr… »; when it could not,
     * the failure and « Renvoyer le code » (D1 v254 `MFeuilleAttenteEtats`). */
    sending: string
    codeFailed: string
    resend: string
  }
}

/**
 * INV-57's payment card and its change of method (D1 `Reglement`, `ReglementChoixVirement`,
 * `ReglementChoixPrelevement`, `ReglementMandatCode`): a debit becomes a transfer after one
 * confirmation; a transfer becomes a debit once the client signs a mandate, and only the
 * mandate, with a code received by e-mail. `core` decides; a refusal is said in the Dialog.
 * In the app, with `faceId`, « Régler par prélèvement » opens the mandate's sheet instead: Face ID
 * signs it, the code by e-mail stays in the same sheet (D1 v239 #455).
 */
export function PaymentPanel({
  card,
  switchTo,
  switchOff,
  rib,
  ribFailed,
  toTransfer,
  requestCode,
  toDebit,
  faceId,
  texts,
  locale,
}: {
  card: Card
  /** The method offered, or none (debited already, or the debit not offered for this order). */
  switchTo: 'transfer' | 'direct_debit' | null
  /** « Régler par prélèvement » cannot open yet: the button stays inactive with this (#897). */
  switchOff?: ReactNode
  /** The address of the bank details as a PDF, while a transfer is expected. */
  rib: string | null
  ribFailed: boolean
  toTransfer: () => Promise<Done>
  requestCode: () => Promise<Done & { to?: string }>
  toDebit: (code: string) => Promise<Done>
  faceId?: MandateFaceId
  texts: Texts
  locale: Locale
}) {
  const router = useRouter()
  const [open, setOpen] = useState<null | 'transfer' | 'debit' | 'code'>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [to, setTo] = useState('')
  const [code, setCode] = useState('')
  const [said, setSaid] = useState<null | 'transfer' | 'debit'>(null)
  // `core`'s status when it refused the mandate (0: none came back): its class picks the text.
  const [refused, setRefused] = useState<number | false>(false)
  // The code asked in the sheet and refused: its status (a cap is not a connection to check).
  const [codeRefused, setCodeRefused] = useState(0)
  const [mandate, setMandate] = useState<{ reference?: string; debitOn?: string }>({})
  // Once the sheet opened, it stays this mandate's: the page, refreshed by the signature, no
  // longer offers the debit, but the sheet still says it is signed until « Fermer ».
  const [inSheet, setInSheet] = useState(false)
  // The code asked in the sheet: being sent, or not sent (D1 v254).
  const [codeAsk, setCodeAsk] = useState<null | 'sending' | 'failed'>(null)
  const platform = useShellPlatform() === 'android' ? 'android' : 'faceid'

  const close = () => {
    if (busy) return
    setOpen(null)
    setError('')
    setCode('')
  }

  const goTransfer = async () => {
    setBusy(true)
    setError('')
    const result = await toTransfer().catch(() => null)
    setBusy(false)
    if (!result?.ok) return setError(failedText(result?.status, texts.failed, locale))
    setOpen(null)
    setSaid('transfer')
    router.refresh()
  }

  const askCode = async () => {
    setBusy(true)
    setError('')
    const result = await requestCode().catch(() => null)
    setBusy(false)
    if (!result?.ok)
      return setError(
        result?.status === 404
          ? texts.toDebit.unavailable
          : failedText(result?.status, texts.failed, locale),
      )
    setTo(result.to ?? '')
    setCode('')
    setOpen('code')
  }

  const sign = async (typed = code) => {
    if (typed.length !== 6) return setError(texts.code.short)
    setBusy(true)
    setError('')
    const result = await toDebit(typed).catch(() => null)
    setBusy(false)
    if (!result) return setError(texts.failed)
    if (!result.ok) {
      const why = result.fields?.code
      return setError(
        why === 'expired'
          ? texts.code.expired
          : why === 'attempts'
            ? texts.code.attempts
            : why
              ? texts.code.invalid
              : failedText(result.status, texts.failed, locale),
      )
    }
    setOpen(null)
    face.close()
    setInSheet(false)
    setSaid('debit')
    router.refresh()
  }

  // In the sheet, « Recevoir un code par e-mail » asks `core` for the mandate's code there.
  const askInSheet = async () => {
    setRefused(false)
    setCodeRefused(0)
    setBusy(true)
    setError('')
    setCode('')
    setCodeAsk('sending')
    const result = await requestCode().catch(() => null)
    setBusy(false)
    if (!result?.ok) {
      if (result?.status === 404) {
        setCodeAsk(null)
        return setError(texts.toDebit.unavailable)
      }
      setCodeRefused(result?.status ?? 0)
      return setCodeAsk('failed')
    }
    setCodeAsk(null)
    setTo(result.to ?? '')
  }

  const f = faceId?.texts
  const signing: FaceIdSigning | undefined =
    faceId && f && (switchTo === 'direct_debit' || inSheet)
      ? {
          sheet: {
            title: f.title,
            rows: f.rows,
            texts: { failed: f.failed[platform] },
            doneTitle: f.doneTitle,
            doneText: (at) =>
              f.done[platform].replace('{{date}}', at.date).replace('{{time}}', at.time),
            doneRows: [
              ...(mandate.reference
                ? [
                    {
                      label: f.reference,
                      value: f.referenceValue.replace('{{reference}}', mandate.reference),
                    },
                  ]
                : []),
              ...(f.account ? [f.account] : []),
              ...(mandate.debitOn ? [{ label: f.date, value: mandate.debitOn }] : []),
            ],
            doneAction: f.close,
            doneVariant: 'secondary',
          },
          note: f.note,
          challenge: faceId.challenge,
          sign: async (message, proof) => {
            const result = await faceId.sign(message, proof)
            if (result.ok) setMandate({ reference: result.reference, debitOn: result.debitOn })
            return result
          },
        }
      : undefined

  // The code of `ReglementMandatCode`, in the sheet's place for its buttons (D1 v239); while it
  // is sent, the address with the kit's small spinner; not sent, the failure (D1 v254).
  const codeInSheet =
    codeAsk === 'sending' && f ? (
      <p className="iv-signsheet__msg" role="status">
        <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />
        <span>{f.sending}</span>
      </p>
    ) : codeAsk === 'failed' && f ? (
      <p className="iv-signsheet__msg" role="alert">
        <Icon name="error" />
        <span>
          {refusalOf(codeRefused) ? (
            failedText(codeRefused, f.codeFailed, locale)
          ) : (
            <>
              {f.codeFailed} <TextButton onClick={() => void askInSheet()}>{f.resend}</TextButton>
            </>
          )}
        </span>
      </p>
    ) : (
      <div className="inv-stack inv-gap12">
        <p className="iv-t-footnote inv-flat">{texts.code.body}</p>
        <div className="iv-sign__code">
          <OtpField
            label={texts.code.label}
            value={code}
            onChange={(value) => {
              setCode(value)
              if (error) setError('')
            }}
            onComplete={(value) => void sign(value)}
            help={to ? texts.code.sent.replace('{{to}}', to) : undefined}
            error={error || undefined}
            locale={locale}
          />
        </div>
        <Button size="lg" block onClick={() => sign()} busy={busy}>
          {texts.code.sign}
        </Button>
        <Button
          variant="tertiary"
          onClick={() => {
            setError('')
            face.open()
          }}
          disabled={busy}
        >
          {texts.code.back}
        </Button>
      </div>
    )

  const face = useFaceIdSignature({
    signing,
    next: '',
    onCode: () => void askInSheet(),
    onRefused: (status) => {
      setInSheet(false)
      setRefused(status ?? 0)
    },
    onDone: () => {
      setInSheet(false)
      setSaid('debit')
      router.refresh()
    },
    code: codeInSheet,
    busy,
    locale,
  })

  return (
    <>
      {said === 'debit' && (
        <StatusBanner tone="success" wide title={texts.signed.title} locale={locale}>
          {texts.signed.body}
        </StatusBanner>
      )}
      {said === 'transfer' && (
        <StatusBanner tone="success" wide locale={locale}>
          {texts.toTransfer.done}
        </StatusBanner>
      )}
      {refused !== false && (
        <StatusBanner tone="error" wide locale={locale}>
          {failedText(refused, texts.failed, locale)}
        </StatusBanner>
      )}
      {ribFailed && (
        <StatusBanner tone="error" wide locale={locale}>
          {texts.ribFailed}
        </StatusBanner>
      )}
      <PaymentCard
        id="py-reg"
        wide
        {...card}
        switchTo={switchTo ?? undefined}
        switchOff={switchTo ? switchOff : undefined}
        onSwitch={
          switchTo
            ? () => {
                setRefused(false)
                if (switchTo === 'direct_debit' && face.active) {
                  setInSheet(true)
                  face.open()
                } else setOpen(switchTo === 'transfer' ? 'transfer' : 'debit')
              }
            : undefined
        }
        switchExpanded={face.active ? face.expanded : undefined}
        onDownloadRib={
          rib
            ? () => {
                window.location.href = rib
              }
            : undefined
        }
        locale={locale}
      />

      <Dialog
        open={open === 'transfer'}
        onClose={close}
        title={texts.toTransfer.title}
        wide
        stack
        actions={
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>
              {texts.toTransfer.keep}
            </Button>
            <Button onClick={goTransfer} busy={busy}>
              {texts.toTransfer.go}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{texts.toTransfer.body}</p>
        <p className="iv-t-footnote iv-muted">{texts.toTransfer.units}</p>
        {error && (
          <StatusBanner tone="error" locale={locale}>
            {error}
          </StatusBanner>
        )}
      </Dialog>

      <Dialog
        open={open === 'debit'}
        onClose={close}
        title={texts.toDebit.title}
        wide
        stack
        actions={
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>
              {texts.toDebit.keep}
            </Button>
            <Button onClick={askCode} busy={busy}>
              {texts.toDebit.code}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{texts.toDebit.body}</p>
        <section className="iv-box iv-flat inv-stack" aria-labelledby="cp-m">
          <h3 className="iv-t-label" id="cp-m">
            {texts.toDebit.mandate}
          </h3>
          <dl className="iv-kv">
            {texts.toDebit.rows.map((row) => (
              <Fragment key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
        <p className="iv-t-footnote iv-muted">{texts.toDebit.only}</p>
        {error && (
          <StatusBanner tone="error" locale={locale}>
            {error}
          </StatusBanner>
        )}
      </Dialog>

      <Dialog
        open={open === 'code'}
        onClose={close}
        title={texts.code.title}
        wide
        stack
        actions={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setError('')
                setOpen('debit')
              }}
              disabled={busy}
            >
              {texts.code.back}
            </Button>
            <Button onClick={() => sign()} busy={busy}>
              {texts.code.sign}
            </Button>
          </>
        }
        locale={locale}
      >
        <p>{texts.code.body}</p>
        <div className="iv-sign__code">
          <OtpField
            label={texts.code.label}
            value={code}
            onChange={(value) => {
              setCode(value)
              if (error) setError('')
            }}
            onComplete={(value) => void sign(value)}
            help={to ? texts.code.sent.replace('{{to}}', to) : undefined}
            error={error || undefined}
            locale={locale}
          />
        </div>
      </Dialog>
      {face.sheet}
    </>
  )
}
