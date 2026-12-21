'use client'

import type { Locale } from '@1vest/i18n'
import { Button, Check, Dialog, FieldsNote, Note, RadioCard, Select, StatusBanner } from '@1vest/ui'
import { Fragment, useEffect, useRef, useState } from 'react'
import type { PreferenceAnswers } from '@/app/(espace)/profil/dossier/actions'
import type { SustainabilityPreferences } from '@/lib/core'

const CRITERIA = ['taxonomy', 'sfdr', 'pai'] as const
type Criterion = (typeof CRITERIA)[number]
const SHARES = ['1', '5', '10', '20', '50'] as const
const TOPICS = ['climate', 'social', 'anti_corruption'] as const

export type PreferencesTexts = {
  title: string
  S1: string
  S1help: string
  no: string
  yes: string
  yesDesc: string
  S2: string
  S2help: string
  criteria: Record<Criterion, { label: string; description: string }>
  share: string
  shareValue: string
  choose: string
  topics: string
  topic: Record<(typeof TOPICS)[number], string>
  note: string
  cancel: string
  save: string
  errors: { none: string; share: string; topic: string }
  failed: string
}

/** The dialog's answers from her preferences: « Oui » with each criterion and its detail. */
export function answersOf(p: SustainabilityPreferences | null): PreferenceAnswers {
  if (!p) return { S1: 'no' }
  return {
    S1: 'yes',
    S2: CRITERIA.filter((c) => p[c] !== undefined),
    ...(p.taxonomy !== undefined ? { S2_taxonomy: String(p.taxonomy) } : {}),
    ...(p.sfdr !== undefined ? { S2_sfdr: String(p.sfdr) } : {}),
    ...(p.pai ? { S2_pai: p.pai } : {}),
  }
}

/** What 13 bis lacks, by field, as `core` checks it (D1 (suite) v37, B4). */
export function faultsOf(a: PreferenceAnswers): Record<string, 'none' | 'share' | 'topic'> {
  if (a.S1 !== 'yes') return {}
  const chosen = a.S2 ?? []
  if (chosen.length === 0) return { S2: 'none' }
  const out: Record<string, 'none' | 'share' | 'topic'> = {}
  if (chosen.includes('taxonomy') && !a.S2_taxonomy) out.S2_taxonomy = 'share'
  if (chosen.includes('sfdr') && !a.S2_sfdr) out.S2_sfdr = 'share'
  if (chosen.includes('pai') && (a.S2_pai ?? []).length === 0) out.S2_pai = 'topic'
  return out
}

/** « Non » erases the criteria; a detail of a criterion not chosen goes (B3). */
function sent(a: PreferenceAnswers): PreferenceAnswers {
  if (a.S1 !== 'yes') return { S1: 'no' }
  const chosen = a.S2 ?? []
  return {
    S1: 'yes',
    S2: chosen,
    ...(chosen.includes('taxonomy') && a.S2_taxonomy ? { S2_taxonomy: a.S2_taxonomy } : {}),
    ...(chosen.includes('sfdr') && a.S2_sfdr ? { S2_sfdr: a.S2_sfdr } : {}),
    ...(chosen.includes('pai') && a.S2_pai ? { S2_pai: a.S2_pai } : {}),
  }
}

const DETAIL = { taxonomy: 'S2_taxonomy', sfdr: 'S2_sfdr', pai: 'S2_pai' } as const

/**
 * « Vos préférences en matière de durabilité » (#1110, D1 (suite) v37 `DurabiliteSuite`, B2 to
 * B4): the kit's wide Dialog, questions 13 and 13 bis on one page, prefilled, worded for her ELTIF
 * investments; « Oui » shows the criteria, « Non » hides them. No code. On save, the errors of
 * 13 bis by their fields, the focus on the first; saved, the dialog closes (`onSaved`).
 */
export function PreferencesDialog({
  open,
  current,
  texts,
  onClose,
  onSaved,
  save,
  locale,
}: {
  open: boolean
  current: SustainabilityPreferences | null
  texts: PreferencesTexts
  onClose: () => void
  onSaved: () => void
  save: (
    a: PreferenceAnswers,
  ) => Promise<{ ok: true } | { ok: false; fields?: Record<string, string> }>
  locale: Locale
}) {
  const [answers, setAnswers] = useState<PreferenceAnswers>(() => answersOf(current))
  const [shown, setShown] = useState(false)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  // Opened again: her preferences as they stand, no error.
  useEffect(() => {
    if (!open) return
    setAnswers(answersOf(current))
    setShown(false)
    setFailed(false)
  }, [open, current])
  const faults = shown ? faultsOf(answers) : {}
  const focusFirst = () =>
    requestAnimationFrame(() => {
      // The first field in error: a share or a topic, else the first criterion of an empty 13 bis.
      const first =
        body.current?.querySelector<HTMLElement>(
          '.inv-prefs-fault select, .inv-prefs-fault input, .inv-prefs-fault button, [aria-invalid="true"]',
        ) ?? body.current?.querySelector<HTMLElement>('#inv-prefs-S2 input')
      first?.focus()
    })
  const submit = async () => {
    if (pending) return
    setShown(true)
    if (Object.keys(faultsOf(answers)).length > 0) {
      focusFirst()
      return
    }
    setPending(true)
    setFailed(false)
    const answer = await save(sent(answers)).catch(() => ({ ok: false as const }))
    setPending(false)
    if (answer.ok) onSaved()
    else setFailed(true)
  }
  const chosen = answers.S2 ?? []
  const choose = (c: Criterion, on: boolean) =>
    setAnswers((a) => {
      const list = a.S2 ?? []
      return { ...a, S2: on ? [...list.filter((x) => x !== c), c] : list.filter((x) => x !== c) }
    })
  const topics = answers.S2_pai ?? []
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!pending) onClose()
      }}
      title={texts.title}
      wide
      stack
      locale={locale}
      actions={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            {texts.cancel}
          </Button>
          <Button busy={pending} onClick={submit}>
            {texts.save}
          </Button>
        </>
      }
    >
      <FieldsNote locale={locale} />
      <div className="iv-quiz inv-prefs" ref={body}>
        <fieldset className="iv-quiz__q">
          <legend>{texts.S1}</legend>
          <p className="iv-quiz__hint">{texts.S1help}</p>
          <RadioCard
            name="inv-prefs-S1"
            label={texts.no}
            checked={answers.S1 === 'no'}
            onChange={() => setAnswers((a) => ({ ...a, S1: 'no' }))}
          />
          <RadioCard
            name="inv-prefs-S1"
            label={texts.yes}
            description={texts.yesDesc}
            checked={answers.S1 === 'yes'}
            onChange={() => setAnswers((a) => ({ ...a, S1: 'yes' }))}
          />
        </fieldset>
        {answers.S1 === 'yes' && (
          <fieldset className="iv-quiz__q">
            <legend>{texts.S2}</legend>
            <p className="iv-quiz__hint">{texts.S2help}</p>
            {faults.S2 && (
              <div className="iv-field iv-field--error">
                <p className="iv-field__error" id="inv-prefs-S2-e" role="alert">
                  {texts.errors.none}
                </p>
              </div>
            )}
            <fieldset
              className="inv-stack inv-gap16 inv-test-s2"
              id="inv-prefs-S2"
              aria-describedby={faults.S2 ? 'inv-prefs-S2-e' : undefined}
            >
              {CRITERIA.map((c) => {
                const on = chosen.includes(c)
                const field = DETAIL[c]
                const fault = faults[field]
                return (
                  <Fragment key={c}>
                    <Check
                      label={texts.criteria[c].label}
                      description={texts.criteria[c].description}
                      checked={on}
                      onChange={(event) => choose(c, event.currentTarget.checked)}
                    />
                    {on && c !== 'pai' && (
                      <div
                        className={fault ? 'inv-test-s2-more inv-prefs-fault' : 'inv-test-s2-more'}
                      >
                        <Select
                          label={texts.share}
                          placeholder={texts.choose}
                          options={SHARES.map((n) => ({
                            value: n,
                            label: texts.shareValue.replace('{{n}}', n),
                          }))}
                          value={(answers[field as 'S2_sfdr'] as string | undefined) ?? ''}
                          error={fault ? texts.errors.share : undefined}
                          onChange={(event) => {
                            const value = event.currentTarget.value
                            setAnswers((a) => ({ ...a, [field]: value }))
                          }}
                          locale={locale}
                        />
                      </div>
                    )}
                    {on && c === 'pai' && (
                      <fieldset
                        className={
                          fault ? 'inv-test-s2-topics inv-prefs-fault' : 'inv-test-s2-topics'
                        }
                        aria-describedby={fault ? 'inv-prefs-S2_pai-e' : undefined}
                      >
                        <legend className="iv-field__label">{texts.topics}</legend>
                        {TOPICS.map((topic) => (
                          <Check
                            key={topic}
                            label={texts.topic[topic]}
                            checked={topics.includes(topic)}
                            onChange={(event) => {
                              const add = event.currentTarget.checked
                              setAnswers((a) => {
                                const list = a.S2_pai ?? []
                                return {
                                  ...a,
                                  S2_pai: add
                                    ? TOPICS.filter((x) => x === topic || list.includes(x))
                                    : list.filter((x) => x !== topic),
                                }
                              })
                            }}
                          />
                        ))}
                        {fault && (
                          <p className="iv-field__error" id="inv-prefs-S2_pai-e" role="alert">
                            {texts.errors.topic}
                          </p>
                        )}
                      </fieldset>
                    )}
                  </Fragment>
                )
              })}
            </fieldset>
          </fieldset>
        )}
      </div>
      <Note icon="info">{texts.note}</Note>
      {failed && (
        <StatusBanner tone="error" wide locale={locale}>
          {texts.failed}
        </StatusBanner>
      )}
    </Dialog>
  )
}
