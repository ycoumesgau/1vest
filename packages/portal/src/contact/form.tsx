'use client'

import type { Locale } from '@1vest/i18n'
import {
  Button,
  ButtonLink,
  Combobox,
  FieldsNote,
  FileDrop,
  fill,
  formatDate,
  Icon,
  jpegOf,
  KeyValue,
  RadioCard,
  RadioCards,
  TextArea,
} from '@1vest/ui'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'

/** The request as `core` keeps it: what the sent state shows (v239 `AideContactEtats`). */
export type SentRequest = {
  reference: string
  createdAt: string
  subject: string
  message: string
  attachment: { name: string } | null
}

export type SendAnswer =
  | { ok: true; sent: SentRequest }
  /**
   * `fields`: a field `core` refused (the subject, the message, the attachment); `capped`: the
   * day's limit; `down`: anything else, the message staying on the page (v239's error state).
   */
  | { ok: false; error: 'fields'; fields: Record<string, string> }
  | { ok: false; error: 'capped' | 'down' }
  /**
   * « Écrire à mon conseiller » (#1258, D1 v66 4 a): `gone`, the client has no adviser any more;
   * `changed`, another adviser follows her now, named, and the button takes the new name.
   */
  | { ok: false; error: 'gone' }
  | { ok: false; error: 'changed'; name: string; id: string; firm: string }

/** Step 1 of the attachment, a server action of the portal: `core` signs its upload. */
export type PrepareAttachment = (file: {
  mimeType: string
  sizeBytes: number
}) => Promise<
  { ok: true; key: string; url: string } | { ok: false; capped?: boolean; refused?: boolean }
>

/**
 * « Envoyer », a server action of the portal: `onBehalfOf`, an LP's group or entity; `about`, an
 * adviser's subscription or client (D2 PAR-80-aide).
 */
export type SendRequest = (input: {
  subject: string
  message: string
  onBehalfOf?: string | null
  about?: string | null
  /** « Écrire à mon conseiller »: the adviser the button names, refused by `core` if no longer hers. */
  adviserId?: string | null
  attachment?: { key: string; name: string; mimeType: string } | null
}) => Promise<SendAnswer>

/**
 * D2 PAR-80-aide: the field a subject brings under the subjects (« Souscription concernée » for
 * « Une souscription », « Client concerné » for « Un client »), optional; none for the others.
 */
export type AboutField = {
  label: string
  help: string
  /** The search field's placeholder (« Nom du client ou référence »). */
  placeholder: string
  /** Said when `core` no longer finds the choice: emptied, the field says why. */
  gone: string
  /** D1 v66 1 d: said when the subject needs a choice and none was made. */
  required?: string
  /** Not marked optional (D1 v66: « Souscription concernée » is required). */
  needed?: boolean
  /** D1 v66 1 a: the kit's select-like combobox, full width, no search field nor placeholder. */
  select?: boolean
  /**
   * Each choice, its label searched from each word (the client's name, the reference); `for`, the
   * « Au nom de » choice it belongs to, listed only when that one is chosen (D1 v66 3 c).
   */
  entries: { value: string; label: string; meta?: string; for?: string }[]
}

/** The texts of the form, said by the page in the session's language. */
export type ContactTexts = {
  title: string
  /** The sentence under the title: retail, a team's, or a reader of one entity's, named. */
  lead: string
  onBehalf: string
  /** « Tout le groupe », under the group's card. */
  groupDesc: string
  subject: string
  /** Each subject's label, by its key, in the frame's order. */
  subjects: { key: string; label: string }[]
  message: string
  placeholder: string
  attachment: string
  attachmentSent: string
  /** « Aucune », the summary's attachment when none was sent. */
  none: string
  dropTitle: string
  dropHint: string
  /** « {{name}} pèse {{size}} : 20 Mo au plus… », filled here. */
  tooHeavy: string
  /** v281: « {{name}} n'a pas été accepté… », the file `core` refused after « Envoyer ». */
  refused: string
  /** v281: a name over 200 characters, said at the file's choice. */
  nameTooLong: string
  /** « Choisir un autre fichier », the drop zone's button after a refused file. */
  chooseAnother: string
  /** « {{n}} Mo ». */
  size: string
  progress: string
  replace: string
  /** « Retirer {{name}} ». */
  remove: string
  /** The lock's note above « Envoyer » (INV-105); none in PAR-80-aide. */
  note?: string
  /** PAR-80-aide: the caption beside « Envoyer » (« …une demande suivie, avec un numéro »). */
  footNote?: string
  /** PAR-80-aide: the message's help, always shown (« 2 000 caractères au plus. »). */
  messageHelp?: string
  /**
   * PAR-80-aide, state 1: the banner says the number and the time (`{{reference}}`, `{{date}}`,
   * `{{time}}` in `sentBody`), the summary keeps the subject, the message and a file sent.
   */
  sentInline?: boolean
  /** Whether « * obligatoire » heads the fields (INV-105); PAR-80-aide marks the optional ones. */
  fieldsNote?: boolean
  send: string
  sending: string
  retry: string
  sentTitle: string
  /** The banner's sentence once sent: the team's, or a team's contact named. */
  sentBody: string
  reference: string
  fictive: string
  sentOn: string
  /** « {{date}} à {{time}} ». */
  sentAt: string
  again: string
  downTitle: string
  downBody: string
  cappedBody: string
  errorSubject: string
  errorMessage: string
  errorOnBehalf: string
  /** « Votre message dépasse 2 000 caractères. Raccourcissez-le de {{n}} caractères. » */
  tooLong: string
  /** « {{n}} caractères sur 2 000 ». */
  counter: string
  /** Between the subject and what it names, in the sent summary: « · ». */
  aboutJoin?: string
  /**
   * « Écrire à mon conseiller » (#1258, D1 v66): the send button with the adviser's name
   * (« Envoyer à {{name}} »), the sent summary's « À » line (`to`, `{{name}}` and the firm in
   * `recipient`), its « Voir mes messages », and the states when the adviser is gone or changed.
   */
  sendTo?: string
  to?: string
  seeAll?: { label: string; href: string }
  goneTitle?: string
  goneBody?: string
  goneAction?: { label: string; href: string }
  goneReason?: string
  /** D1 v66 1 g: the reason under the disabled button (« Limite du jour atteinte… »). */
  cappedReason?: string
  /** D1 suite v67 4 b: `{{name}}` the new adviser; with `.firm` the new firm (`{{firm}}`), elided
   * before a vowel; the body names who left (`{{former}}`). */
  changedTitle?: string
  changedTitleFirm?: string
  changedTitleFirmVowel?: string
  changedBody?: string
}

/** What « Écrire à 1vest avec ce message » carries to INV-105 (D1 v66 4 a), for the tab only. */
export const CARRIED = 'iv-contact-carried'
/** « d'Hélianthe Patrimoine », « de Cabinet Morel »: the elision before a vowel or a mute h. */
const VOWEL = /^[aeiouyhàâäéèêëîïôöûüù]/i
export type Carried = {
  message: string
  attachment: { key: string; name: string; mimeType: string; sizeBytes: number } | null
}

/** A card of « Au nom de »: the group (« Tout le groupe » under it), or one of its entities. */
export type OnBehalf = {
  id: string
  name: string
  group?: boolean
  /** The line under the name (D1 suite v69 3 a: « Vous la représentez : au titre de … »). */
  description?: string
  /** The writer herself (« Vous, … », 3 a): the sent summary names no « Au nom de » for it. */
  self?: boolean
}

/** The file chosen, or one carried from another form, already uploaded (`key`, no bytes here). */
type Chosen = { name: string; size: number; type: string; file?: File; key?: string }
const chosenOf = (file: File): Chosen => ({
  name: file.name,
  size: file.size,
  type: file.type,
  file,
})

const MAX = 20 * 1024 * 1024
const LONGEST = 2000
/** `core`'s longest attachment name (`contact/service.ts`). */
const NAME_MAX = 200
const ACCEPT = 'application/pdf,image/jpeg,image/png'

/** « 1,2 Mo »: a size as the frames write it, in megabytes with one decimal. */
function sizeOf(bytes: number, locale: Locale, unit: string) {
  const mb = bytes / (1024 * 1024)
  const n = new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
    maximumFractionDigits: 1,
    minimumFractionDigits: mb < 10 ? 1 : 0,
  }).format(mb)
  return fill(unit, { n })
}

/** « 2 140 »: a count with the frames' non-breaking space between thousands. */
function countOf(n: number, locale: Locale) {
  return new Intl.NumberFormat(locale === 'en' ? 'en-GB' : 'fr-FR')
    .format(n)
    .replace(/[\u202f\u00a0]/g, '\u00a0')
}

/** Puts the bytes in the bucket at the URL `core` signed, with their progress. */
function putBytes(url: string, file: File, progress: (pct: number) => void) {
  return new Promise<boolean>((resolve) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.setRequestHeader('content-type', file.type)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress((event.loaded / event.total) * 100)
    }
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300)
    xhr.onerror = () => resolve(false)
    xhr.send(file)
  })
}

/**
 * v280: the error of a group of cards sits under the cards, outside their grid (`RadioCards`
 * writes it inside), tied to the group by `aria-describedby`.
 */
function Choices({ error, children }: { error?: string; children: ReactNode }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const group = box.current?.querySelector('fieldset')
    if (!group) return
    if (error) group.setAttribute('aria-describedby', `${id}-e`)
    else group.removeAttribute('aria-describedby')
  }, [error, id])
  return (
    <div className="iv-portal-contact__choices" ref={box}>
      {children}
      {error && (
        <p className="iv-field__error iv-portal-flush" id={`${id}-e`} role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * INV-105 « Écrire à 1vest » (D1 v239 `AideContact`, `AideContactEtats`, `AideContactInstit`,
 * `MAideContact`, and v280's states, #803): « Au nom de » for an LP team (none for a reader of one
 * entity, the sentence naming it); the subject; the message with dictation, never cut, its counter
 * shown with its error; one optional file, its row with « Remplacer » and « Retirer », uploaded at
 * « Envoyer » with its bar; then the platform's own reference. On a failure nothing is sent later
 * on its own: the message and the file stay on the page.
 */
export function ContactForm({
  texts,
  onBehalf,
  about: aboutFields,
  subject: chosenOnArrival,
  aboutOnArrival,
  onBehalfOnArrival,
  prepare,
  send,
  locale,
  adviser,
  adviserId,
  recipient,
  aboutApart,
  onChanged,
}: {
  texts: ContactTexts
  /** « Au nom de »: the group, then its entities, or the entities read; absent for retail. */
  onBehalf?: OnBehalf[]
  /** An adviser's: the field each subject brings, by the subject's key (D2 PAR-80-aide). */
  about?: Record<string, AboutField>
  /** The subject chosen on arrival (« Écrire à 1vest » from INV-101: « Mon dossier »). */
  subject?: string
  /** The subscription named on arrival (« Écrire à mon conseiller » from a subscription). */
  aboutOnArrival?: string
  /** D1 v66 3 c: the entity « Au nom de » starts on (the section's, from its banner). */
  onBehalfOnArrival?: string
  prepare: PrepareAttachment
  send: SendRequest
  locale: Locale
  /** « Écrire à mon conseiller »: the adviser's name the button and the summary say. */
  adviser?: string
  /** That adviser's id, sent with the message; the new one's after « changed ». */
  adviserId?: string
  /** The firm after the name in the summary's « À » (« Julien Abadie, Hélianthe Patrimoine »). */
  recipient?: string
  /** The sent summary gives what the subject names its own line, under its field's label. */
  aboutApart?: boolean
  /** After « changed », so the page around names the new adviser at once (D1 suite v67 4 b). */
  onChanged?: () => void
}) {
  const options = onBehalf ?? []
  const lp = options.length > 0
  // One entity and no group: no choice to make, the sentence under the title names it.
  const only = options.length === 1 && !options[0]?.group ? options[0] : null
  const [forWhom, setForWhom] = useState<string | null>(
    only?.id ??
      (onBehalfOnArrival && options.some((o) => o.id === onBehalfOnArrival)
        ? onBehalfOnArrival
        : options[0]?.group
          ? options[0].id
          : null),
  )
  const [subject, setSubject] = useState<string | null>(chosenOnArrival ?? null)
  // The subscription or client named, kept by subject: changing the subject hides it, not loses it.
  const [named, setNamed] = useState<Record<string, string | null>>(() =>
    chosenOnArrival && aboutOnArrival && aboutFields?.[chosenOnArrival]
      ? { [chosenOnArrival]: aboutOnArrival }
      : {},
  )
  const field = subject ? aboutFields?.[subject] : undefined
  // D1 v66 3 c: « Une souscription » lists the chosen entity's own.
  const aboutField = field
    ? { ...field, entries: field.entries.filter((e) => !e.for || e.for === forWhom) }
    : undefined
  const kept = subject && aboutField ? (named[subject] ?? null) : null
  // A subscription of another entity than the one chosen is not one to send (3 c).
  const about =
    kept && field?.entries.some((e) => e.value === kept && e.for && e.for !== forWhom) ? null : kept
  const [message, setMessage] = useState('')
  const [chosen, setChosen] = useState<Chosen | null>(null)
  // INV-105 opened by « Écrire à 1vest avec ce message »: the message and its file, once.
  useEffect(() => {
    if (adviser) return
    let carried: Carried | null = null
    try {
      const raw = sessionStorage.getItem(CARRIED)
      sessionStorage.removeItem(CARRIED)
      carried = raw ? (JSON.parse(raw) as Carried) : null
    } catch {
      carried = null
    }
    if (!carried || typeof carried.message !== 'string') return
    setMessage(carried.message)
    const a = carried.attachment
    if (a && typeof a.key === 'string' && typeof a.name === 'string')
      setChosen({ name: a.name, size: Number(a.sizeBytes) || 0, type: a.mimeType, key: a.key })
  }, [adviser])
  // D1 v66 4 a: whose name the button says, and whether the adviser is gone or changed.
  const [named_, setNamedAdviser] = useState(adviser ?? null)
  const [lost, setLost] = useState<'gone' | 'changed' | null>(null)
  const [to, setTo] = useState(adviserId ?? null)
  const [firm, setFirm] = useState(recipient ?? null)
  // D1 suite v67 4 b: who left, and whether the firm changed with them.
  const [former, setFormer] = useState<{ name: string; firmChanged: boolean } | null>(null)
  // The subscription `core` no longer finds (said by `gone`), apart from one never chosen.
  const [aboutGone, setAboutGone] = useState(false)
  /** « Écrire à 1vest avec ce message » (4 a): the message and file as they are at the click. */
  const carry = () => {
    try {
      sessionStorage.setItem(
        CARRIED,
        JSON.stringify({
          message,
          attachment:
            chosen?.key && chosen.type
              ? {
                  key: chosen.key,
                  name: chosen.name,
                  mimeType: chosen.type,
                  sizeBytes: chosen.size,
                }
              : null,
        } satisfies Carried),
      )
    } catch {}
  }
  // The file refused, said under the drop zone: too heavy or its name too long at its choice
  // (v239, v281), or refused by `core` after « Envoyer » (v281, #803 point 7).
  const [refusal, setRefusal] = useState<string | null>(null)
  const refusalId = useId()
  const [progress, setProgress] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<'down' | 'capped' | null>(null)
  const reasonId = useId()
  const sendLabel = named_ && texts.sendTo ? fill(texts.sendTo, { name: named_ }) : texts.send
  const [errors, setErrors] = useState<{
    onBehalf?: boolean
    subject?: boolean
    about?: boolean
    message?: boolean
  }>({})
  // Shown once « Envoyer » met a message over 2 000 characters; it leaves under the limit.
  const [long, setLong] = useState(false)
  const [sent, setSent] = useState<
    (SentRequest & { onBehalf: string | null; about: string | null }) | null
  >(null)
  const head = useRef<HTMLHeadingElement>(null)
  const form = useRef<HTMLElement>(null)
  const replacing = useRef<HTMLInputElement>(null)

  const pick = (files: File[]) => {
    const file = files[0]
    if (!file) return
    if (file.size > MAX) {
      setRefusal(
        fill(texts.tooHeavy, { name: file.name, size: sizeOf(file.size, locale, texts.size) }),
      )
      setChosen(null)
      return
    }
    if (file.name.length > NAME_MAX) {
      setRefusal(texts.nameTooLong)
      setChosen(null)
      return
    }
    setRefusal(null)
    setChosen(chosenOf(file))
  }

  /** v281 (#803 point 7): the file removed, the drop zone says why, the focus on it. */
  const refuse = (why: string) => {
    setChosen(null)
    setRefusal(why)
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>('.iv-field--error > .iv-field__error')?.focus(),
    )
  }

  const over = message.length > LONGEST
  const submit = async () => {
    if (busy || failed === 'capped' || lost === 'gone') return
    const missing = {
      ...(lp && !forWhom ? { onBehalf: true } : {}),
      ...(subject ? {} : { subject: true }),
      ...(aboutField?.needed && !about ? { about: true } : {}),
      ...(message.trim() ? {} : { message: true }),
    }
    setErrors(missing)
    setLong(over)
    if (Object.keys(missing).length > 0 || over) {
      // The focus goes to the first field in error, in the page's order.
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>(
            '.iv-radiocards--error input, .iv-field--error input, .iv-field--error textarea',
          )
          ?.focus(),
      )
      return
    }
    setBusy(true)
    setFailed(null)
    let attachment: { key: string; name: string; mimeType: string } | null = null
    if (chosen) {
      let key = chosen.key
      if (!key && chosen.file) {
        const file = chosen.file
        const signed = await prepare({ mimeType: file.type, sizeBytes: file.size })
        if (!signed.ok) {
          setBusy(false)
          // Only the service reads the content (v281): an empty file is refused here.
          if (signed.refused) refuse(fill(texts.refused, { name: chosen.name }))
          else setFailed(signed.capped ? 'capped' : 'down')
          return
        }
        setProgress(0)
        const put = await putBytes(signed.url, file, setProgress)
        setProgress(null)
        if (!put) {
          setBusy(false)
          setFailed('down')
          return
        }
        key = signed.key
        // Uploaded once: « Réessayer » sends the request again with the same object.
        setChosen({ ...chosen, key })
      }
      if (key) attachment = { key, name: chosen.name, mimeType: chosen.type }
    }
    let answer: SendAnswer
    try {
      answer = await send({
        subject: subject as string,
        message,
        onBehalfOf: lp ? forWhom : null,
        ...(aboutFields ? { about } : {}),
        ...(to ? { adviserId: to } : {}),
        attachment,
      })
    } catch {
      answer = { ok: false, error: 'down' }
    }
    setBusy(false)
    if (!answer.ok && answer.error === 'gone') {
      setLost('gone')
      if (attachment && chosen) setChosen({ ...chosen, key: attachment.key })
      requestAnimationFrame(() => head.current?.focus())
      return
    }
    if (!answer.ok && answer.error === 'changed') {
      // Nothing leaves without a new click on the new name.
      setLost('changed')
      setFormer((f) => ({
        name: f?.name ?? named_ ?? '',
        firmChanged: (f?.firmChanged ?? false) || answer.firm !== firm,
      }))
      setNamedAdviser(answer.name)
      setTo(answer.id)
      setFirm(answer.firm)
      onChanged?.()
      requestAnimationFrame(() => head.current?.focus())
      return
    }
    if (answer.ok) {
      setSent({
        ...answer.sent,
        onBehalf: (() => {
          const o = options.find((x) => x.id === forWhom)
          return o && !o.self ? o.name : null
        })(),
        about: aboutField?.entries.find((e) => e.value === about)?.label ?? null,
      })
      requestAnimationFrame(() => head.current?.focus())
      return
    }
    if (answer.error === 'fields') {
      const f = answer.fields
      // A subscription or client `core` no longer finds: the choice is emptied and the page says it.
      if (f.subscriptionId || f.clientId) {
        if (subject) setNamed((n) => ({ ...n, [subject]: null }))
        setAboutGone(true)
        setErrors((e) => ({ ...e, about: true }))
        return
      }
      if (f.subject || f.message || f.onBehalfOf) {
        setErrors({
          ...(f.onBehalfOf ? { onBehalf: true } : {}),
          ...(f.subject ? { subject: true } : {}),
          ...(f.message ? { message: true } : {}),
        })
        setLong(f.message === 'too_long')
        return
      }
      // v281 (#803 point 7): the file `core` refused, removed; the drop zone says why, the focus
      // on it; no banner, no « Réessayer », which would send the same file again.
      // No bucket (`unavailable`) says nothing of the file: the platform is down, kept as such.
      const content = f.attachment === 'unavailable' ? undefined : f.attachment
      const why = content ?? f['attachment.mimeType'] ?? f['attachment.name']
      if (chosen && why) {
        refuse(
          f['attachment.name'] && !content
            ? texts.nameTooLong
            : fill(texts.refused, { name: chosen.name }),
        )
        return
      }
      // A key `core` no longer takes (already used, never uploaded): sent again without it, or
      // left out when it was carried from another form with no bytes here.
      if (chosen) setChosen(chosen.file ? chosenOf(chosen.file) : null)
    }
    setFailed(answer.error === 'capped' ? 'capped' : 'down')
  }

  const again = () => {
    setSent(null)
    setSubject(null)
    setNamed({})
    setMessage('')
    setChosen(null)
    setRefusal(null)
    setErrors({})
    setLong(false)
    setFailed(null)
    setLost(null)
    setAboutGone(false)
    requestAnimationFrame(() => head.current?.focus())
  }

  if (sent) {
    const label = texts.subjects.find((s) => s.key === sent.subject)?.label ?? sent.subject
    const sentAboutLabel = aboutFields?.[sent.subject]?.label
    const time = new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'fr-FR', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(sent.createdAt))
    return (
      <section className="iv-box iv-portal-contact" aria-labelledby="h-ecrire">
        <h2 className="iv-t-headline" id="h-ecrire" ref={head} tabIndex={-1}>
          {texts.title}
        </h2>
        <div className="iv-banner iv-banner--success iv-wide" role="status">
          <Icon name="check-circle" />
          <div className="iv-banner__body">
            <b>{texts.sentTitle}</b>
            {texts.sentInline
              ? fill(texts.sentBody, {
                  reference: sent.reference,
                  date: formatDate(sent.createdAt, locale),
                  time,
                })
              : named_
                ? fill(texts.sentBody, { name: named_ })
                : texts.sentBody}
          </div>
        </div>
        <KeyValue
          items={[
            ...(texts.sentInline
              ? []
              : [
                  { label: texts.reference, value: `${sent.reference} ${texts.fictive}` },
                  {
                    label: texts.sentOn,
                    value: fill(texts.sentAt, { date: formatDate(sent.createdAt, locale), time }),
                  },
                ]),
            ...(texts.to && named_
              ? [
                  {
                    label: texts.to,
                    value: firm ? `${named_}, ${firm}` : named_,
                  },
                ]
              : []),
            ...(sent.onBehalf ? [{ label: texts.onBehalf, value: sent.onBehalf }] : []),
            {
              label: texts.subject,
              value:
                sent.about && !aboutApart
                  ? `${label}${texts.aboutJoin ?? ' · '}${sent.about}`
                  : label,
            },
            ...(sent.about && aboutApart && sentAboutLabel
              ? [{ label: sentAboutLabel, value: sent.about }]
              : []),
            { label: texts.message, value: sent.message },
            ...(texts.sentInline && !sent.attachment
              ? []
              : [{ label: texts.attachmentSent, value: sent.attachment?.name ?? texts.none }]),
          ]}
        />
        <div className="iv-box__foot">
          {/* D1 v66 2 a: « Voir mes messages » secondary, « Écrire un autre message » tertiary. */}
          {texts.seeAll && (
            <ButtonLink href={texts.seeAll.href} variant="secondary">
              {texts.seeAll.label}
            </ButtonLink>
          )}
          <Button variant={texts.seeAll ? 'tertiary' : 'secondary'} onClick={again}>
            {texts.again}
          </Button>
        </div>
      </section>
    )
  }

  const file = chosen
  const size = file ? sizeOf(file.size, locale, texts.size) : ''
  return (
    <section className="iv-box iv-portal-contact" aria-labelledby="h-ecrire" ref={form}>
      <h2 className="iv-t-headline" id="h-ecrire" ref={head} tabIndex={-1}>
        {texts.title}
      </h2>
      {lost === 'gone' && texts.goneTitle && (
        <div className="iv-banner iv-banner--warning iv-wide" role="alert">
          <Icon name="warning" />
          <div className="iv-banner__body">
            <b>{texts.goneTitle}</b>
            {texts.goneBody}
            {texts.goneAction && (
              <div className="iv-banner__actions">
                <ButtonLink
                  href={texts.goneAction.href}
                  variant="secondary"
                  size="sm"
                  onClick={carry}
                >
                  {texts.goneAction.label}
                </ButtonLink>
              </div>
            )}
          </div>
        </div>
      )}
      {lost === 'changed' && named_ && texts.changedTitle && (
        <div className="iv-banner iv-banner--warning iv-wide" role="alert">
          <Icon name="warning" />
          <div className="iv-banner__body">
            <b>
              {fill(
                (former?.firmChanged &&
                  firm &&
                  (VOWEL.test(firm) ? texts.changedTitleFirmVowel : texts.changedTitleFirm)) ||
                  texts.changedTitle,
                { name: named_, firm: firm ?? '' },
              )}
            </b>
            {texts.changedBody
              ? fill(texts.changedBody, { name: named_, former: former?.name ?? '' })
              : null}
          </div>
        </div>
      )}
      {failed === 'down' && (
        <div className="iv-banner iv-banner--error iv-wide" role="alert">
          <Icon name="error" />
          <div className="iv-banner__body">
            <b>{texts.downTitle}</b>
            {texts.downBody}
          </div>
        </div>
      )}
      <p className="iv-t-subhead iv-muted">{texts.lead}</p>
      {failed === 'capped' && (
        <div className="iv-banner iv-banner--error iv-wide" role="alert">
          <Icon name="error" />
          <div className="iv-banner__body">
            <b>{texts.downTitle}</b>
            {texts.cappedBody}
          </div>
        </div>
      )}
      {texts.fieldsNote !== false && <FieldsNote locale={locale} />}
      {lp && !only && (
        <Choices error={errors.onBehalf ? texts.errorOnBehalf : undefined}>
          <RadioCards
            legend={texts.onBehalf}
            row
            className={errors.onBehalf ? 'iv-radiocards--error' : undefined}
          >
            {options.map((o) => (
              <RadioCard
                key={o.id}
                name="pour"
                label={o.name}
                description={o.description ?? (o.group ? texts.groupDesc : undefined)}
                checked={forWhom === o.id}
                onChange={() => {
                  setForWhom(o.id)
                  // A subscription of another entity is no longer one to name.
                  setNamed((n) =>
                    Object.fromEntries(
                      Object.entries(n).filter(([k, v]) => {
                        const entry = aboutFields?.[k]?.entries.find((e) => e.value === v)
                        return !entry?.for || entry.for === o.id
                      }),
                    ),
                  )
                  setErrors((e) => ({ ...e, onBehalf: undefined }))
                }}
              />
            ))}
          </RadioCards>
        </Choices>
      )}
      <Choices error={errors.subject ? texts.errorSubject : undefined}>
        <RadioCards
          legend={texts.subject}
          row
          className={errors.subject ? 'iv-radiocards--error' : undefined}
        >
          {texts.subjects.map((s) => (
            <RadioCard
              key={s.key}
              name="sujet"
              label={s.label}
              checked={subject === s.key}
              onChange={() => {
                setSubject(s.key)
                setErrors((e) => ({ ...e, subject: undefined, about: undefined }))
              }}
            />
          ))}
        </RadioCards>
      </Choices>
      {subject && aboutField && (
        <Combobox
          key={subject}
          label={aboutField.label}
          optional={!aboutField.needed}
          entries={aboutField.entries}
          value={about}
          onChange={(value) => {
            setNamed((n) => ({ ...n, [subject]: value }))
            setAboutGone(false)
            setErrors((e) => ({ ...e, about: undefined }))
          }}
          help={aboutField.help}
          error={
            errors.about
              ? aboutField.needed && !about && aboutField.required && !aboutGone
                ? aboutField.required
                : aboutField.gone
              : undefined
          }
          {...(aboutField.select ? {} : { finder: { placeholder: aboutField.placeholder } })}
          className={aboutField.select ? 'iv-portal-contact__about' : undefined}
          locale={locale}
        />
      )}
      <TextArea
        label={texts.message}
        rows={long && over ? 8 : 5}
        placeholder={texts.placeholder}
        value={message}
        onChange={(v) => {
          setMessage(v)
          if (v.trim()) setErrors((e) => ({ ...e, message: undefined }))
          if (v.length <= LONGEST) setLong(false)
        }}
        error={
          long && over
            ? fill(texts.tooLong, { n: countOf(message.length - LONGEST, locale) })
            : errors.message
              ? texts.errorMessage
              : undefined
        }
        help={
          long && over
            ? fill(texts.counter, { n: countOf(message.length, locale) })
            : texts.messageHelp
        }
        keepHelp
        locale={locale}
      />
      <div
        className={
          refusal
            ? 'iv-field iv-field--error iv-portal-contact__attach'
            : 'iv-field iv-portal-contact__attach'
        }
      >
        <span className="iv-field__label">{texts.attachment}</span>
        {file && (progress !== null || failed === 'down') ? (
          <ul className="iv-uploads">
            <li className={progress === null ? 'iv-upload iv-upload--done' : 'iv-upload'}>
              <Icon name="document" />
              <span className="iv-upload__name" title={file.name}>
                {file.name}
              </span>
              <span className="iv-upload__state">
                {progress === null
                  ? size
                  : fill(texts.progress, { size, pct: String(Math.round(progress)) })}
              </span>
              {progress !== null && (
                <span
                  className="iv-upload__bar"
                  role="progressbar"
                  aria-label={file.name}
                  aria-valuenow={Math.round(progress)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <span style={{ width: `${Math.round(progress)}%` }} />
                </span>
              )}
            </li>
          </ul>
        ) : file ? (
          <div className="iv-file">
            <span className="iv-file__thumb">
              <Icon name="document" />
            </span>
            <span className="iv-file__text">
              <span className="iv-file__name">{file.name}</span>
              <span className="iv-file__meta">{size}</span>
            </span>
            <div className="iv-hstack iv-portal-contact__file-actions">
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => replacing.current?.click()}
              >
                {texts.replace}
              </Button>
              <button
                type="button"
                className="iv-iconbtn"
                aria-label={fill(texts.remove, { name: file.name })}
                disabled={busy}
                onClick={() => setChosen(null)}
              >
                <Icon name="delete" />
              </button>
            </div>
            <input
              ref={replacing}
              type="file"
              accept={ACCEPT}
              hidden
              onChange={(event) => {
                void Promise.all([...(event.currentTarget.files ?? [])].map(jpegOf)).then(pick)
                event.currentTarget.value = ''
              }}
            />
          </div>
        ) : (
          <>
            <FileDrop
              title={texts.dropTitle}
              overTitle={texts.dropTitle}
              hint={texts.dropHint}
              accept={ACCEPT}
              onFiles={pick}
              plain
              {...(refusal ? { chooseLabel: texts.chooseAnother, describedBy: refusalId } : {})}
              locale={locale}
            />
            {refusal && (
              // v281: the focus comes here after core refused the file (`tabIndex` -1).
              <p className="iv-field__error" id={refusalId} role="alert" tabIndex={-1}>
                {refusal}
              </p>
            )}
          </>
        )}
      </div>
      {texts.note && (
        <p className="iv-note iv-portal-flush">
          <Icon name="lock" />
          <span>{texts.note}</span>
        </p>
      )}
      <div className={texts.footNote ? 'iv-box__foot iv-portal-contact__foot' : 'iv-box__foot'}>
        <Button
          variant="primary"
          icon={busy ? undefined : failed === 'down' && !named_ ? 'refresh' : 'send'}
          busy={busy}
          disabled={failed === 'capped' || lost === 'gone'}
          aria-describedby={
            (lost === 'gone' && texts.goneReason) || (failed === 'capped' && texts.cappedReason)
              ? reasonId
              : undefined
          }
          onClick={submit}
        >
          {busy && <span className="iv-spinner iv-spinner--sm" aria-hidden="true" />}
          {busy ? texts.sending : failed === 'down' && !named_ ? texts.retry : sendLabel}
        </Button>
        {texts.footNote && (
          <p className="iv-t-caption iv-muted iv-portal-flush">{texts.footNote}</p>
        )}
        {/* D1 v66 1 g and 4 a: a disabled « Envoyer à … » says why under it (#899). */}
        {(lost === 'gone' ? texts.goneReason : failed === 'capped' ? texts.cappedReason : null) && (
          <p className="iv-field__help iv-portal-flush" id={reasonId}>
            {lost === 'gone' ? texts.goneReason : texts.cappedReason}
          </p>
        )}
      </div>
    </section>
  )
}
