'use client'

import { type MessageKey, t } from '@1vest/i18n'
import { Compare, fill, Icon, Mark, Note } from '@1vest/ui'
import type { ReactNode } from 'react'
import {
  type ExtractKey,
  type ExtractState,
  extractAsRead,
  fromRegister,
  lineFor,
  otherCompanyOf,
  shownExtract,
} from '../lib/company-extract'
import type { RegistryLine, RegistryNote } from '../lib/core'
import { frenchDay } from '../lib/file-blocks'

type Locale = 'fr' | 'en'
type FileLine = Extract<RegistryLine, { kind: 'file_differs' }>

const sayer = (locale: Locale) => (key: MessageKey, values?: Record<string, string | number>) =>
  values ? fill(t(key, locale), values) : t(key, locale)

/** Two parts in one sentence, as the note lists them (« … ; … »). */
const listed = (say: ReturnType<typeof sayer>, parts: string[]) =>
  parts.reduce(
    (all, part) => (all ? say('partner.aid.kbis.list', { first: all, second: part }) : part),
    '',
  )

/**
 * The help under a field of the extract (D2 v216 `PAR-26-kbis`): what the register says when it
 * differs, with « Reprendre la valeur du registre »; « Inconnu du registre » on the SIREN; the
 * mark « Saisi par vous, d'après le registre » once taken; « · concorde avec le registre » on a
 * value the file did not hold. Null when the note says nothing of this field.
 */
export function kbisHelp(
  state: ExtractState,
  key: ExtractKey,
  base: ReactNode,
  take: (value: string) => void,
  locale: Locale,
): ReactNode | null {
  const say = sayer(locale)
  const note = state.note
  if (!note) return null
  if (key === 'legalName' || key === 'president') {
    if (fromRegister(state, key)) {
      return <Mark icon="edit" text={say('partner.aid.kbis.mark.register')} />
    }
    const line = lineFor(note, key)
    if (line) {
      return (
        <>
          {base}
          <br />
          <span className="par-kbis__warn">
            <Icon name="warning" size="sm" />
            {say('partner.aid.kbis.at', { value: line.register })}
          </span>
          {' · '}
          <button
            type="button"
            className="iv-link par-kbis__take"
            onClick={() => take(line.register)}
          >
            {say('partner.aid.kbis.take')}
          </button>
        </>
      )
    }
    const differs = note.lines.some((l) => l.kind === 'file_differs' && l.field === key)
    const held = note.register?.[key] ?? null
    if (differs && held !== null && extractAsRead(state, key)) {
      return (
        <>
          {base} {say('partner.aid.kbis.agrees')}
        </>
      )
    }
    return null
  }
  if (key === 'registrationNumber' && note.lines.some((l) => l.kind === 'register_unknown')) {
    return (
      <>
        {base}
        <br />
        <span>
          <Icon name="warning" size="sm" />
          {say('partner.aid.kbis.unknown.help')}
        </span>
      </>
    )
  }
  return null
}

/** The SIREN field's error when it is another company's (D2 v216 1 b). */
export function kbisSirenError(
  note: RegistryNote | null,
  company: string,
  locale: Locale,
): string | undefined {
  const other = otherCompanyOf(note)
  if (!other) return undefined
  return sayer(locale)('partner.aid.kbis.other.field', {
    company,
    siren: other.file ?? '',
  })
}

/**
 * The one note under the fields (D2 v216 `PAR-26-kbis` 5): the SIREN first, then the register,
 * then the file; an error when the extract is another company's, a warning when the register
 * differs or does not know the number, neutral otherwise. A value that differs from the file only
 * shows before and after, and says what saving does.
 */
export function KbisNote({
  state,
  company,
  locale,
}: {
  state: ExtractState
  company: string
  locale: Locale
}) {
  const say = sayer(locale)
  const note = state.note
  if (!note || note.lines.length === 0) return null
  const sentences: ReactNode[] = []
  let tone: 'error' | 'warning' | 'neutral' = 'neutral'
  const other = otherCompanyOf(note)
  if (other) {
    tone = 'error'
    sentences.push(
      <span key="other">
        <b>{say('partner.aid.kbis.other.lead')}</b>{' '}
        {say('partner.aid.kbis.other.text', { read: other.read, other: other.company, company })}
      </span>,
    )
  }
  const unknown = note.lines.find(
    (l): l is Extract<RegistryLine, { kind: 'register_unknown' }> => l.kind === 'register_unknown',
  )
  // The register silent, or not knowing the number: said after the file's sentence when the
  // file differs (D2 v218 `PAR-26-kbis-suite` 6), which then never says the register agrees.
  const silent: ReactNode[] = []
  if (unknown) {
    tone = tone === 'error' ? tone : 'warning'
    // The file's own number (8): « C'est aussi le numéro du dossier », never « le dossier
    // indique » the same number; another number of the file is named (PAR-26-kbis 3).
    const own = unknown.file === unknown.read
    silent.push(
      <span key="unknown">
        <b>{say('partner.aid.kbis.unknown.lead', { read: unknown.read })}</b>{' '}
        {own
          ? say('partner.aid.kbis.unknown.read')
          : unknown.file
            ? say('partner.aid.kbis.unknown.file', { file: unknown.file })
            : say('partner.aid.kbis.unknown.check')}{' '}
        {say(own ? 'partner.aid.kbis.unknown.tail.own' : 'partner.aid.kbis.unknown.tail')}
      </span>,
    )
  }
  const file = note.lines.filter((l): l is FileLine => l.kind === 'file_differs')
  if (note.lines.some((l) => l.kind === 'register_unavailable')) {
    // After the file's sentence, in one (v218 6); alone, PAR-26-kbis 3's two.
    silent.push(
      file.length > 0 ? (
        <span key="unavailable">{say('partner.aid.kbis.unavailable.after')}</span>
      ) : (
        <span key="unavailable">
          <b>{say('partner.aid.kbis.unavailable.lead')}</b>{' '}
          {say('partner.aid.kbis.unavailable.text')}
        </span>
      ),
    )
  }
  if (file.length === 0) sentences.push(...silent)
  const register = note.lines.filter(
    (l): l is Extract<RegistryLine, { kind: 'register_differs' }> => l.kind === 'register_differs',
  )
  if (register.length > 0) {
    tone = tone === 'error' ? tone : 'warning'
    const parts = register.map((l) =>
      say(`partner.aid.kbis.register.${l.field}` as MessageKey, {
        read: l.read,
        register: l.register,
      }),
    )
    sentences.push(
      <span key="register">
        <b>{say('partner.aid.kbis.register.lead')}</b> {`${listed(say, parts)}. `}
        {say('partner.aid.kbis.register.tail')}
      </span>,
    )
  }
  const agreeing =
    file.length > 0 && file.every((l) => note.register?.[l.field] != null) && silent.length === 0
  if (file.length > 0) {
    const fields = say(
      file.length > 1
        ? 'partner.aid.kbis.file.both'
        : (`partner.aid.kbis.file.${file[0]?.field}` as MessageKey),
    )
    sentences.push(
      <span key="file">
        <b>{say('partner.aid.kbis.file.lead')}</b>{' '}
        {say(agreeing ? 'partner.aid.kbis.file.agreeing' : 'partner.aid.kbis.file.alone', {
          fields,
        })}
      </span>,
    )
    sentences.push(...silent)
  }
  const icon = tone === 'error' ? 'error' : tone === 'warning' ? 'warning' : 'info'
  const since = file[0]?.since ?? null
  const day = state.fields.date.trim()
  const president = file.some((l) => l.field === 'president')
  return (
    <>
      <div className={`par-kbis par-kbis--${tone}`}>
        <Note icon={icon}>
          {sentences.map((s, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the note's fixed order
            <span key={i} className="par-kbis__line">
              {s}
            </span>
          ))}
        </Note>
      </div>
      {file.length > 0 && (
        <>
          <Compare
            sides={[
              {
                icon: 'history',
                // One field: its day in the side's title, as frame 2 draws it; several: each
                // value's own day after it (D2 v218 7): the president's link, the name's entry.
                source:
                  since && file.length === 1
                    ? say('partner.aid.kbis.compare.file', { date: frenchDay(since) })
                    : say('partner.aid.kbis.compare.file.undated'),
                value: file.map((l) => (
                  <span key={l.field} className="par-kbis__value">
                    {say(`partner.aid.kbis.compare.${l.field}` as MessageKey)}{' '}
                    {file.length > 1 && l.since
                      ? say('partner.aid.kbis.compare.since', {
                          value: l.file,
                          date: frenchDay(l.since),
                        })
                      : l.file}
                  </span>
                )),
              },
              {
                icon: 'document',
                source: say(
                  agreeing
                    ? 'partner.aid.kbis.compare.extract'
                    : 'partner.aid.kbis.compare.extract.alone',
                  { date: day || shownExtract('date', state.read.date ?? '') },
                ),
                value: file.map((l) => (
                  <span key={l.field} className="par-kbis__value">
                    {say(`partner.aid.kbis.compare.${l.field}` as MessageKey)} <mark>{l.read}</mark>
                  </span>
                )),
              },
            ]}
          />
          <p className="iv-t-footnote iv-muted par-kbis__foot">
            {say('partner.aid.kbis.compare.takes')}
            {president && <> {say('partner.aid.kbis.compare.people')}</>}
          </p>
        </>
      )}
    </>
  )
}
