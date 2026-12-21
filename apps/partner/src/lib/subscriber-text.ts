import type { Locale, MessageKey } from '@1vest/i18n'
import { percentOf } from './company-graph'
import { officeText, sirenText } from './company-lines'
import { day, say } from './format'

/**
 * The kind of a company as PAR-31 names it (D2 v211 `PAR-31-etats`: « holding patrimoniale »):
 * the household's kinds (`companyKind`), the firm's companies' natures mapped onto them.
 */
export type CompanyKind =
  | 'operating_company'
  | 'family_holding'
  | 'listed'
  | 'regulated'
  | 'investment_fund'
  | 'association'
  | 'other'

/** A company that subscribes, as PAR-31's banner, step 1 and step 3 name it. */
export type CompanyParty = {
  holderId: string
  company: string
  kind: CompanyKind | null
  /** The SIREN, fictitious: a real company is never added (rule 9, #1245). */
  registration: string | null
  /** Who signs for it: its legal representative, else an authorised signatory. */
  signer: {
    personId: string
    name: string
    female: boolean
    /** Their office when they represent it (« président »); null for a signatory. */
    office: string | null
  } | null
  owners: { name: string; shareBp: number | null }[]
  /**
   * A company the firm added and prepared (PAR-22-societe), not one of a household: its
   * signatory reaches its orders only once 1vest has validated its file (core's early grant).
   */
  firmFile?: boolean
  /**
   * An American person among its signatories or beneficial owners, or an American entity (D2
   * v215 `PAR-22-societe-cas` 13): its order is not taken online, « traitée avec l'équipe
   * de 1vest ».
   */
  us?: boolean
}

/** The file statuses that follow a validation by 1vest (`approved_at` set). */
const VALIDATED = ['approved', 'update_due']

/**
 * Whether the order of a company can be sent to its signatory now: a household's company, or a
 * company the firm prepared whose file 1vest has validated. Core opens nothing else to them.
 */
export const companySendable = (party: Pick<CompanyParty, 'firmFile'>, fileStatus: string | null) =>
  !party.firmFile || VALIDATED.includes(fileStatus ?? '')

/** Why a company cannot subscribe now, as `core` answers it (`startOptions`). */
export type SubscriberHeld = { restrictedAt: string | null } | { rejectedOn: string | null } | null

const capital = (s: string) => s.charAt(0).toLocaleUpperCase('fr') + s.slice(1)
const lower = (s: string) => s.charAt(0).toLocaleLowerCase('fr') + s.slice(1)

/** « président », « gérante »; null for an authorised signatory, who signs by delegation. */
export const officeOf = (party: CompanyParty, locale: Locale) =>
  party.signer?.office ? officeText(party.signer.office, party.signer.female, locale) : null

/** « Étienne Rouvière, président », or the name alone for an authorised signatory. */
export function signerText(party: CompanyParty, locale: Locale): string | null {
  if (!party.signer) return null
  const office = officeOf(party, locale)
  return office ? `${party.signer.name}, ${office}` : party.signer.name
}

/**
 * « Rouvière Participations SAS, holding patrimoniale · SIREN 000 000 074 (fictif) »; without the
 * SIREN where the frame names the company alone (D2 v215 `PAR-22-societe-cas` 16, « Souscripteur »).
 */
export function subscriberText(
  party: CompanyParty,
  locale: Locale,
  { siren = true }: { siren?: boolean } = {},
): string {
  const kind = party.kind
    ? say(`partner.journey.company.kind.${party.kind}` as MessageKey, locale)
    : null
  return [
    kind ? `${party.company}, ${kind}` : party.company,
    siren && party.registration
      ? say('partner.journey.company.siren', locale, { siren: sirenText(party.registration) })
      : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** « Bénéficiaire(s) effectif(s) » and « Étienne Rouvière, 100 % », as the banner shows them. */
export function ownersText(party: CompanyParty, locale: Locale): { label: string; value: string } {
  return {
    label: say(
      party.owners.length > 1
        ? 'partner.journey.company.owner.many'
        : 'partner.journey.company.owner',
      locale,
    ),
    value:
      party.owners.length === 0
        ? say('partner.journey.company.owner.none', locale)
        : party.owners
            .map((o) =>
              o.shareBp === null ? o.name : `${o.name}, ${percentOf(o.shareBp, locale)}`,
            )
            .join(' ; '),
  }
}

/**
 * A company's line under its card at step 1 (D2 v211 `PAR-31-etats`): « Holding · signataire
 * Anne Santerre, présidente · dossier validé », or why it cannot subscribe now.
 */
export function subscriberMeta(
  party: CompanyParty,
  file: string,
  held: SubscriberHeld,
  locale: Locale,
): string {
  const kind = party.kind
    ? say(`partner.journey.company.kind.${party.kind}` as MessageKey, locale)
    : null
  const signer = signerText(party, locale)
  const why =
    held && 'restrictedAt' in held
      ? say('partner.journey.company.restricted', locale)
      : held && 'rejectedOn' in held
        ? held.rejectedOn
          ? say('partner.journey.company.refused.on', locale, {
              date: day(held.rejectedOn, locale),
            })
          : say('partner.journey.company.refused', locale)
        : lower(file)
  const parts = [
    kind,
    signer
      ? say('partner.journey.company.signer.meta', locale, { who: signer })
      : say('partner.journey.company.signer.none', locale),
    why,
  ].filter((p): p is string => Boolean(p))
  return capital(parts.join(' · '))
}

/**
 * The same line on a phone (D2 v215 `PAR-22-societe-cas` 17): « Holding · signataire Étienne
 * Rouvière · dossier chez lui, à confirmer », or « Signataire à désigner » alone.
 */
export function subscriberShort(party: CompanyParty, why: string, locale: Locale): string {
  if (!party.signer) return say('partner.journey.company.signer.none.short', locale)
  const kind = party.kind
    ? say(`partner.journey.company.kind.short.${party.kind}` as MessageKey, locale)
    : null
  const parts = [
    kind,
    say('partner.journey.company.signer.meta', locale, { who: party.signer.name }),
    lower(why),
  ].filter((p): p is string => Boolean(p))
  return capital(parts.join(' · '))
}

/** « Anne Santerre signe pour Alcyon Invest SAS : c'est elle qui lira les documents… ». */
export function signerNote(party: CompanyParty, locale: Locale): string | null {
  if (!party.signer) return null
  return say(
    party.signer.female ? 'partner.journey.company.note.f' : 'partner.journey.company.note',
    locale,
    { name: party.signer.name, company: party.company },
  )
}

/**
 * PAR-31 step 3 for a company (D2 v211 `PAR-31-etats` 7): to whom it goes, its file's line once
 * sent, and why the sending waits, said before the click (`companySendable`); null for a person,
 * or a company with no one to sign.
 */
export function companySendProps(
  party: CompanyParty | null,
  file: {
    status: string
    sentToHolderAt?: string | null
    submittedAt?: string | null
    approvedAt?: string | null
  } | null,
  locale: Locale,
  /** Its file not sent yet: where the adviser takes it up (D2 v215 15, « Reprendre le dossier »). */
  resume: { step: number; savedAt: string | null; href: string } | null = null,
) {
  const signer = party?.signer ?? null
  if (!party || !signer) return null
  const validated = VALIDATED.includes(file?.status ?? '')
  // Never sent to its representative: the adviser's own line first, the send held (D2 v215 15).
  const unsent = Boolean(party.firmFile && file?.status === 'draft' && !file.sentToHolderAt)
  return {
    name: party.company,
    signer: signer.name,
    office: officeOf(party, locale),
    sent:
      file?.status === 'draft' && file.sentToHolderAt
        ? say('partner.journey.company.todo.file.sent', locale, {
            date: day(file.sentToHolderAt, locale),
            name: signer.name,
          })
        : null,
    // Validated: its two lines « Fait », dated, so that the adviser sees why nothing waits on him.
    done: validated
      ? {
          confirmed: file?.submittedAt
            ? say('partner.journey.company.todo.by', locale, {
                name: signer.name,
                date: day(file.submittedAt, locale),
              })
            : null,
          validated: file?.approvedAt
            ? say('partner.journey.company.todo.by', locale, {
                name: say('partner.client.owner.onevest', locale),
                date: day(file.approvedAt, locale),
              })
            : null,
        }
      : null,
    unsent:
      unsent && resume
        ? {
            meta: resume.savedAt
              ? say('partner.journey.company.todo.finish.meta', locale, {
                  step: String(resume.step),
                  date: day(resume.savedAt, locale),
                })
              : say('partner.journey.company.todo.finish.meta.plain', locale, {
                  step: String(resume.step),
                }),
            href: resume.href,
          }
        : null,
    addressed: say('partner.journey.company.addressed', locale, {
      company: party.company,
      name: signer.name,
    }),
    held: companySendable(party, file?.status ?? null)
      ? null
      : unsent
        ? say('partner.journey.company.held.unsent', locale)
        : say('partner.journey.company.held', locale, {
            company: party.company,
            name: signer.name,
          }),
  }
}

const VOWEL = /^[aeiouyhàâäéèêëîïôöûüœ]/i

/**
 * A company's card at PAR-31 step 1 (D2 v215 `PAR-22-societe-cas` 14): greyed with its reason
 * when it cannot subscribe now (restricted, refused, no signatory, an American person), else
 * its line; with no signatory, the link to step 3 of its file (« Compléter le dossier de … »).
 * `short` is its line on a phone (17): « Signataire à désigner », « … · dossier chez lui, à
 * confirmer ».
 */
export function subscriberCard(
  c: {
    company: CompanyParty
    file: { status: string } | null
    sentToHolderAt: string | null
    held: SubscriberHeld
  },
  /** Its file's status, as the client's card says it (« Dossier validé »). */
  fileText: string,
  locale: Locale,
): { meta: string; short: string; disabled: boolean; complete: string | null } {
  const party = c.company
  const card = (why: string, disabled: boolean, shortWhy = why) => ({
    meta: subscriberMeta(party, why, null, locale),
    short: subscriberShort(party, shortWhy, locale),
    disabled,
    complete: null,
  })
  if (c.held) {
    const meta = subscriberMeta(party, fileText, c.held, locale)
    return { meta, short: meta, disabled: true, complete: null }
  }
  if (!party.signer)
    return {
      ...card('', true),
      complete: say(
        VOWEL.test(party.company)
          ? 'partner.journey.company.card.complete.vowel'
          : 'partner.journey.company.card.complete',
        locale,
        { company: party.company },
      ),
    }
  if (party.us) return card(say('partner.journey.company.card.us', locale), true)
  // Sent to its representative, not yet confirmed: chosen as a client whose file is not validated.
  if (party.firmFile && c.file?.status === 'draft' && c.sentToHolderAt)
    return card(
      say('partner.journey.company.card.at_rep', locale, { name: party.signer.name }),
      false,
      say(
        party.signer.female
          ? 'partner.journey.company.card.at_rep.short.f'
          : 'partner.journey.company.card.at_rep.short',
        locale,
      ),
    )
  const meta = subscriberMeta(party, fileText, null, locale)
  const held = companySendable(party, c.file?.status ?? null)
    ? null
    : say('partner.journey.company.card.held', locale)
  return {
    meta: held ? `${meta} · ${held}` : meta,
    short: subscriberShort(party, held ? `${fileText} · ${held}` : fileText, locale),
    disabled: false,
    complete: null,
  }
}

/**
 * The company's file as the banner repeats it while it waits on its representative (D2 v215
 * `PAR-22-societe-cas` 14, « dossier chez Étienne Rouvière, à confirmer »); null otherwise.
 */
export function partyFileText(
  c: { company: CompanyParty; file: { status: string } | null; sentToHolderAt: string | null },
  locale: Locale,
): string | null {
  const signer = c.company.signer
  return signer && c.company.firmFile && c.file?.status === 'draft' && c.sentToHolderAt
    ? say('partner.journey.company.banner.at_rep', locale, { name: signer.name })
    : null
}
