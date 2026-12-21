import { type Locale, type MessageKey, t } from '@1vest/i18n'
import { fill } from '@1vest/ui'
import type { AidCard } from './aid'
import { type CompanyStepKey, companyStepHref } from './company-file'
import type { FileView, RegistryLine, RegistryNote } from './core'
import { frenchDay, parisDay } from './file-blocks'

/**
 * « Aider le client » on a company's file under review (D2 v181 `PAR-26-suite` state 5, D2 v184
 * `PAR-26-aide` 20 b): one card per step of PAR-22 « Dossier de la société ». « Modifier » opens
 * the step in update mode and comes back here; a new register extract the adviser entered shows
 * « Avant » and who entered it, until the legal representative confirms it; the tax
 * self-certification is theirs alone.
 */

type Block = NonNullable<FileView['blocks']>[number]

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const SOURCES = ['meeting', 'email', 'post', 'client_upload']

/** The day a block was entered, in Paris, as `JJ/MM/AAAA`. */
const enteredOn = (b: Block) => {
  const at = Date.parse(str(b.createdAt))
  return Number.isNaN(at) ? '' : frenchDay(parisDay(new Date(at)))
}

/** The extract's day a block's data holds (`registryExtract.on`), or null. */
const extractOn = (data: unknown) => str(obj(obj(data).registryExtract).on) || null

/**
 * An extract is to be replaced once it is three months old: a Kbis is asked « de moins de trois
 * mois » (20 a's drop zone). `today` is Paris's day, `AAAA-MM-JJ`.
 */
export function extractDue(on: string | null, today: string) {
  if (!on) return true
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  // The same day three months back, or that month's last day (31/05 gives 28/02 or 29/02).
  const last = new Date(Date.UTC(y, m - 3, 0)).getUTCDate()
  const limit = new Date(Date.UTC(y, m - 4, Math.min(d, last))).toISOString().slice(0, 10)
  return on < limit
}

/**
 * The adviser's draft of 20 a as the drawer says it: its day, origin and save; and, from `core`'s
 * note on its values (D2 v216 `PAR-26-kbis` 2 b), a name or president it changes from the file,
 * and a new presidency the step « Personnes » has not named yet.
 */
export type CompanyDraftLine = {
  on: string
  source: string | null
  savedAt: string
  changed?: { field: 'legalName' | 'president'; value: string }[] | null
  presidency?: string | null
}

/**
 * What the draft's note changes (2 b), in the fields' order: the name, then the president (D2
 * v218 `PAR-26-kbis-suite` 7), as `core` returns them.
 */
export function draftChanges(note: RegistryNote | null) {
  const lines = (note?.lines ?? []).filter(
    (l): l is Extract<RegistryLine, { kind: 'file_differs' }> => l.kind === 'file_differs',
  )
  return {
    changed: lines.length > 0 ? lines.map((l) => ({ field: l.field, value: l.read })) : null,
    presidency: note?.presidency?.pending ? note.presidency.name : null,
  }
}

/**
 * The step a sending refused by `core` points to (D2 v218 `PAR-26-kbis-suite` 9): another
 * company's extract is the identity's, a new presidency not named is « Personnes »'s.
 */
export const REFUSED_STEP = { other_company: 'identity', presidency: 'people' } as const
export type CompanyRefusal = keyof typeof REFUSED_STEP
export const companyRefusal = (failed: string | undefined): CompanyRefusal | null =>
  failed === 'other_company' || failed === 'presidency' ? failed : null

export function companyCards(
  file: FileView,
  args: {
    clientId: string
    companyId: string
    /** The legal representative, who confirms (« À confirmer par … »). */
    representative: string
    me: string
    /** Where « Modifier » comes back to: the drawer. */
    back: string
    today: string
    /** The adviser's draft of 20 a, not sent yet: the new extract's day, its origin, when saved. */
    draft?: CompanyDraftLine | null
    /** The sending `core` refused (9): its card « À corriger », with « Corriger ». */
    refused?: CompanyRefusal | null
  },
  locale: Locale,
): AidCard[] {
  const block = (kind: string) => file.blocks?.find((b) => b.kind === kind)
  const modify = (key: CompanyStepKey) =>
    `${companyStepHref(args.clientId, args.companyId, key)}?retour=${encodeURIComponent(args.back)}`
  const since = (b: Block | undefined, key: MessageKey) =>
    b ? fill(t(key, locale), { date: enteredOn(b) }) : t('partner.aid.co.line.missing', locale)
  const title = (key: string) => t(`partner.aid.co.card.${key}` as MessageKey, locale)
  const fault = args.refused ? REFUSED_STEP[args.refused] : null
  const cards: AidCard[] = [
    identityCard(block('identity'), args, modify('identity'), locale),
    {
      key: 'ownership',
      title: title('ownership'),
      line: since(block('beneficial_owners'), 'partner.aid.co.line.unchanged'),
      badge: null,
      modify: modify('ownership'),
      change: null,
    },
    // A new presidency the extract names (2 b): « À mettre à jour » until « Personnes » names it.
    args.draft?.presidency
      ? {
          key: 'people',
          title: title('people'),
          line: fill(t('partner.aid.kbis.line.people', locale), { name: args.draft.presidency }),
          badge: 'due',
          modify: modify('people'),
          change: null,
        }
      : {
          key: 'people',
          title: title('people'),
          line: since(block('beneficial_owners'), 'partner.aid.co.line.people'),
          badge: null,
          modify: modify('people'),
          change: null,
        },
    {
      key: 'tax',
      title: title('tax'),
      line: t('partner.aid.co.line.tax', locale),
      badge: 'reserved',
      modify: null,
      change: null,
    },
    {
      key: 'funds',
      title: title('funds'),
      line: since(
        block('bank') ?? block('wealth_and_source_of_funds'),
        'partner.aid.co.line.unchanged',
      ),
      badge: null,
      // Not yet: step 5 saves on the file and the company's account as it goes, which the
      // holder would see before the drawer's foot (« Rien n'est vu par le client avant… »).
      // It comes back once that step keeps its changes as the adviser's draft.
      modify: null,
      change: null,
    },
  ]
  // The card at fault, whatever it said: « À corriger », its « Modifier » said « Corriger ».
  return cards.map((c) =>
    c.key === fault
      ? { ...c, badge: 'fix', modifyLabel: t('partner.aid.kbis.fix.button', locale) }
      : c,
  )
}

/** The drawer's line of a draft that changes the name, the president, or both, in that order. */
function changedLine(changed: CompanyDraftLine['changed'], on: string | null, locale: Locale) {
  if (!changed?.length) return null
  const date = on ? frenchDay(on) : ''
  const name = changed.find((c) => c.field === 'legalName')?.value
  const president = changed.find((c) => c.field === 'president')?.value
  if (name && president) {
    return fill(t('partner.aid.kbis.line.both', locale), { date, legalName: name, president })
  }
  const [only] = changed
  return only
    ? fill(t(`partner.aid.kbis.line.${only.field}` as MessageKey, locale), {
        date,
        name: only.value,
      })
    : null
}

function identityCard(
  b: Block | undefined,
  args: {
    representative: string
    me: string
    today: string
    draft?: CompanyDraftLine | null
  },
  modify: string,
  locale: Locale,
): AidCard {
  const title = t('partner.aid.co.card.identity', locale)
  const held = extractOn(b?.data)
  // The adviser's draft first (20 b, nothing sent yet), else a new extract sent to the
  // representative and not confirmed yet: « Avant » and who entered it.
  const draft = args.draft ?? null
  const on = draft ? draft.on : held
  const before = draft ? held : b?.previous == null ? undefined : extractOn(b.previous)
  if (draft || (b && on && b.previous != null && before !== on)) {
    const source = draft ? (draft.source ?? '') : str(obj(obj(b?.data).registryExtract).source)
    const doc = SOURCES.includes(source)
      ? t(`partner.aid.co.doc.${source}` as MessageKey, locale)
      : ''
    const mine = draft !== null || b?.enteredBy === args.me
    const date = draft ? frenchDay(parisDay(new Date(draft.savedAt))) : b ? enteredOn(b) : ''
    const entered = fill(
      t(
        ((mine ? 'partner.updates.aid.entered.mine' : 'partner.updates.aid.entered.other') +
          (doc ? '.doc' : '')) as MessageKey,
        locale,
      ),
      { date, doc, name: str(b?.enteredByName) },
    )
    const confirm = fill(t('partner.updates.aid.confirm_by', locale), {
      name: args.representative,
    })
    const day = (d: string | null) =>
      d
        ? fill(t('partner.aid.co.change.on', locale), { date: frenchDay(d) })
        : t('partner.aid.co.change.none', locale)
    // 2 b: the name or president the extract changes, « d'après l'extrait ».
    const changed = draft?.changed ?? null
    return {
      key: 'identity',
      title,
      line: changedLine(changed, on, locale) ?? t('partner.aid.co.line.extract.new', locale),
      badge: mine ? 'mine' : null,
      modify,
      change: {
        rows: [
          {
            label: t('partner.aid.co.change.label', locale),
            after: day(on),
            before: day(before ?? null),
          },
        ],
        note: `${entered} ${confirm}`,
      },
    }
  }
  const due = extractDue(on, args.today)
  return {
    key: 'identity',
    title,
    line: on
      ? fill(t(due ? 'partner.aid.co.line.extract.due' : 'partner.aid.co.line.extract', locale), {
          date: frenchDay(on),
        })
      : t('partner.aid.co.line.extract.none', locale),
    badge: due ? 'due' : null,
    modify,
    // D2 v216 4: with no extract on file, the button says what it does.
    ...(on ? {} : { modifyLabel: t('partner.aid.kbis.add', locale) }),
    change: null,
  }
}
