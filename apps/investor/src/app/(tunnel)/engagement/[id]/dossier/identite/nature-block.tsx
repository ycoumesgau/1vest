'use client'

import { Icon, KeyValue, StatusBanner } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { type FundOption, FundType } from '../../entite/fund-type'
import { changeFundType } from './actions'

export type NatureFund = {
  /** The cards, changed in place and saved as chosen (1 a); else the read-only line (3). */
  open: boolean
  value: string | null
  options: FundOption[]
  legend: string
  help: string
  /** « Type de fonds »: the read-only line's label. */
  label: string
  /** « Déclaré par vous, à vérifier … », « Vérifié par 1vest le … », « … Non retenu … ». */
  mark: string
  /** Confirmed by 1vest: the mark's check (3 a); set aside, its information sign (3 b, 3 c). */
  verified: boolean
  /** Once compliance decided: « 1vest l'a vérifié : il ne se change plus ici … ». */
  closed: string | null
  /** Set aside: « Le type de fonds retenu : Autre fonds », then the reason (3 b) or where to ask it (3 c). */
  setAside: { title: string; body: string } | null
  /** Reopened by 1vest's request about the type (1 c): its warning banner, while open. */
  request: { title: string; message: string } | null
  failed: string
}

/** The page's « Enregistré à … », told of a save of the type like any other answer's. */
export type NatureSave = {
  onSaving: () => void
  onSaved: () => void
  onFailed: () => void
}

export type NatureBlockProps = {
  id: string
  title: string
  kind: { label: string; value: string; mark: string | null; note: string }
  fund: NatureFund | null
  locale: 'fr' | 'en'
}

/**
 * INV-62's block « Nature de l'entité » (#1298, D1 (suite) v68 `IdentiteTypeFonds`, at 390 px
 * `MIdentiteTypeFonds`): the nature chosen at INV-60, read only, and for an investment fund
 * « Quel type de fonds ? » with INV-60's cards, saved as chosen while the file is open to the team
 * and 1vest has not decided. A change that removes « FIA » names at once the orders in progress
 * no longer without minimum (1 b), as `core` answers the save.
 */
export function NatureBlock({
  id,
  title,
  kind,
  fund,
  locale,
  save,
}: NatureBlockProps & { save?: NatureSave }) {
  const router = useRouter()
  const [value, setValue] = useState(fund?.value ?? null)
  const [notes, setNotes] = useState<string[]>([])
  const [failed, setFailed] = useState(false)
  const [pending, start] = useTransition()
  const choose = (next: string) => {
    if (next === value) return
    const was = value
    setValue(next)
    setFailed(false)
    save?.onSaving()
    start(async () => {
      const answer = await changeFundType(id, next).catch(() => ({
        ok: false,
        notes: [],
        stale: false,
      }))
      if (!answer.ok) {
        setValue(was)
        save?.onFailed()
        // Decided or closed meanwhile: the page reads it again, never a retry that cannot pass.
        if ('stale' in answer && answer.stale) return router.refresh()
        setFailed(true)
        return
      }
      setNotes(answer.notes)
      save?.onSaved()
    })
  }
  const kindValue = (
    <>
      {kind.value}
      {kind.mark && (
        <span className="iv-mark inv-en-mark">
          <Icon name="edit" />
          {kind.mark}
        </span>
      )}
    </>
  )
  const decided = fund !== null && !fund.open
  return (
    <section className="inv-stack inv-gap16" aria-labelledby="ei-h-nature">
      <h2 className="iv-t-headline inv-flat" id="ei-h-nature">
        {title}
      </h2>
      {fund?.open && fund.request && (
        <StatusBanner tone="warning" wide title={fund.request.title} locale={locale}>
          {fund.request.message}
        </StatusBanner>
      )}
      <KeyValue
        stacked
        items={[
          { key: 'kind', label: kind.label, value: kindValue },
          ...(fund && decided
            ? [
                {
                  key: 'fund',
                  label: fund.label,
                  value: (
                    <>
                      {fund.options.find((o) => o.value === fund.value)?.label ?? ''}
                      <span className="iv-mark inv-en-mark">
                        <Icon name={fund.verified ? 'check-circle' : 'info'} />
                        {fund.mark}
                      </span>
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />
      {/* Once decided, the line under the type says where an error goes (3 a to 3 c). */}
      {!decided && <p className="iv-t-footnote iv-muted inv-flat">{kind.note}</p>}
      {fund?.open && (
        <>
          <FundType
            name="ei-fund-type"
            value={value}
            onChange={choose}
            options={fund.options}
            legend={fund.legend}
            help={fund.help}
            disabled={pending}
          />
          <p className="iv-field__help inv-en-help">
            <span className="iv-mark">
              <Icon name="edit" />
              {fund.mark}
            </span>
          </p>
          {failed && (
            <p className="iv-field__error" role="alert">
              {fund.failed}
            </p>
          )}
          {notes.map((n) => (
            <p key={n} className="iv-note inv-flat">
              <Icon name="info" />
              <span>{n}</span>
            </p>
          ))}
        </>
      )}
      {fund?.setAside && (
        <StatusBanner tone="info" wide title={fund.setAside.title} locale={locale}>
          {fund.setAside.body}
        </StatusBanner>
      )}
      {decided && fund.closed && <p className="iv-t-footnote iv-muted inv-flat">{fund.closed}</p>}
    </section>
  )
}
