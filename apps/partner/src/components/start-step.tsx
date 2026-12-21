import { t } from '@1vest/i18n'
import { ofName } from '@1vest/ui'
import { startOrder } from '../app/(parcours)/souscriptions/actions'
import { addCompanyHref, companyStepHref } from '../lib/company-file'
import { partner } from '../lib/core'
import { day, FILE_IN_PROGRESS, feminine, fileStatusOf, holderName, say } from '../lib/format'
import { journeySteps } from '../lib/journey'
import { session } from '../lib/session'
import { askedClientReason, classOptions, clientOption, NEW_CLIENT, partFrom } from '../lib/start'
import {
  partyFileText,
  signerNote,
  signerText,
  subscriberCard,
  subscriberText,
} from '../lib/subscriber-text'
import { clientCompanies, clientOfCompany, companyParty } from '../lib/subscribers'
import { FundSheet } from './fund-sheet'
import { FundSheetPanel } from './fund-sheet-panel'
import { JourneyBanner } from './journey-banner'
import { StartForm } from './journey-forms'

/**
 * PAR-31 step 1 (D2 v115, state « Étape 1 »): the client, the subscriber (in their own name, or
 * one of their companies: D2 v211 `PAR-31-etats`), and the classes open to the firm and to it. For a new order, or for a
 * draft's step 1 again (`order`, « Modifier le client ou le fonds »).
 */
export async function StartStep({
  wanted,
  by = null,
  part,
  order = null,
  added = false,
  sheet = false,
}: {
  /** The client asked for (the page's `client`, or the draft's). */
  wanted: string | null
  /**
   * The company of the client that subscribes (`souscripteur`, D2 v211 `PAR-31-etats`); a draft
   * by a company gives the company as `wanted` and its client is found behind it.
   */
  by?: string | null
  /** The class chosen before the step (PAR-41's « Nouvelle souscription », or the draft's). */
  part: string | null
  order?: string | null
  /** Back from PAR-22 with the client just created (D2 v211 PAR-31-revue 4): `?ajout=1`. */
  added?: boolean
  /** « Voir la fiche du fonds »: PAR-41 of the part in the wide panel (D2 v211 PAR-volets). */
  sheet?: boolean
}) {
  const { locale } = await session()
  // The clients the adviser follows (PAR-20's « Mes clients »), and the one asked for.
  const [mine, funds, first] = await Promise.all([
    partner.holders({ scope: 'mine' }),
    partner.funds(),
    wanted ? partner.holder(wanted) : Promise.resolve(null),
  ])
  // A company's draft: its client, who signs for it, is the step's client, the company chosen.
  const party = first?.type === 'legal_entity' && order ? await companyParty(first) : null
  const behind = party && first ? await clientOfCompany(party, first, mine?.items ?? []) : null
  // Its signatory not among this adviser's clients: the company alone, read only, and the adviser
  // who follows the signatory, by the signatory's own record in the firm (D2 v215 16).
  const alone = party?.signer && !behind ? party : null
  const signatory =
    alone && first
      ? await partner
          .holders({ scope: 'firm' })
          .then((firm) => clientOfCompany(alone, first, firm?.items ?? []))
          .catch(() => null)
      : null
  const asked = behind ?? first
  const chosenBy = behind && first ? first.id : by
  const [options, theirs] = await Promise.all([
    asked ? partner.startOptions(asked.id) : Promise.resolve(null),
    asked?.type === 'person' ? clientCompanies(asked) : Promise.resolve([]),
  ])
  // #897: a restricted client greyed with since when, a refused one with the day (D2 v202 1 b),
  // a class refused to them greyed with why.
  const clients = (mine?.items ?? []).map((l) => clientOption(l, locale))
  // A client asked for by URL whom `core` refuses an order (restricted, or refused by 1vest):
  // the step never opens on them, the field stays empty with why under it (D2 v202 1 c).
  const refused = asked ? askedClientReason(options, holderName(asked), locale) : null
  const holder = refused ? null : asked
  if (holder && !clients.some((c) => c.value === holder.id)) {
    clients.unshift({ value: holder.id, label: holderName(holder) })
  }
  // Each company's card (D2 v215 `PAR-22-societe-cas` 14): greyed with its reason, or its line.
  const cards = new Map(
    theirs.map((c) => [c.holderId, subscriberCard(c, fileStatusOf(c.file, false, locale), locale)]),
  )
  // The company chosen, if it may subscribe now: its classes and its banner; never one greyed (a
  // disabled card sends no subscriber, and the order would go in the client's own name).
  const company = holder
    ? (theirs.find((c) => c.holderId === chosenBy && cards.get(c.holderId)?.disabled === false) ??
      null)
    : null
  const [file, companyOptions] = await Promise.all([
    holder?.file ? partner.file(holder.file.id) : Promise.resolve(null),
    company ? partner.startOptions(company.holderId) : Promise.resolve(null),
  ])
  const name = holder ? holderName(holder) : ''
  const referent = holder?.referent?.name ?? null
  const female = holder ? feminine(holder) : false
  // Only the classes an adviser's order takes and the firm's agreement opens (D2 v137, #615),
  // each with `core`'s answer for this holder (#897).
  // From a fund's page (D2 v211 PAR-31-revue 2): the part shown before any client, as the firm's
  // classes stand; once a client is chosen, greyed for them with why, never replaced.
  const fromFund = order ? null : partFrom(funds, part)
  const classes = company
    ? classOptions(funds, companyOptions, 'legal_entity', locale)
    : holder
      ? classOptions(funds, options, holder.type, locale)
      : fromFund
        ? classOptions(funds, null, 'person', locale)
        : []
  const title = holder
    ? say('partner.journey.title', locale, { name, of: ofName(name, locale) })
    : fromFund
      ? say('partner.journey.title.part', locale, { fund: fromFund.short, code: fromFund.code })
      : t('partner.client.new_subscription', locale)
  // « Créer un nouveau client », last (D2 v211 PAR-31-revue 1): for a new order only, as PAR-20's
  // « Nouveau client » is offered to every adviser of the firm.
  const create = order
    ? []
    : [
        {
          value: NEW_CLIENT,
          label: t('partner.journey.client.create', locale),
          reason: t('partner.journey.client.create.meta', locale),
          action: 'add' as const,
        },
      ]
  // The panel shows the part of the field, as the address holds it; the step stays under it.
  const shown = sheet ? partFrom(funds, part) : null
  const detail = shown ? await partner.fund(shown.fundId).catch(() => null) : null
  const stay = new URLSearchParams({
    ...(holder ? { client: holder.id } : {}),
    ...(company ? { souscripteur: company.holderId } : {}),
    ...(part ? { part } : {}),
  }).toString()
  const here = order ? `/souscriptions/${order}/client` : '/souscriptions/nouvelle'
  return (
    <>
      <h1 className="iv-sr">{title}</h1>
      {holder && (
        <JourneyBanner
          holder={holder}
          file={file}
          referent={referent}
          party={company?.company ?? null}
          partyFile={company ? partyFileText(company, locale) : null}
          signedBy={
            alone && holder.id === alone.holderId
              ? signatory?.referent?.name
                ? say('partner.journey.company.followed_by', locale, {
                    signer: signerText(alone, locale) ?? '',
                    adviser: signatory.referent.name,
                  })
                : signerText(alone, locale)
              : null
          }
          locale={locale}
        />
      )}
      <StartForm
        action={startOrder}
        steps={journeySteps('client', { id: order, female }, locale)}
        railTitle={title}
        clients={[...clients, ...create]}
        clientId={holder?.id ?? null}
        subscriber={
          holder
            ? {
                // A company subscribes in its own name: its name alone (D2 v211 PAR-31-etats).
                label:
                  holder.type === 'person'
                    ? say('partner.journey.subscriber.own', locale, { name })
                    : name,
                meta: added
                  ? say(
                      female
                        ? 'partner.journey.subscriber.to_complete.f'
                        : 'partner.journey.subscriber.to_complete',
                      locale,
                    )
                  : file?.status === 'approved' && file.approvedAt && file.nextReviewAt
                    ? say('partner.journey.subscriber.meta', locale, {
                        date: day(file.approvedAt, locale),
                        next: day(file.nextReviewAt, locale),
                      })
                    : fileStatusOf(file, female, locale),
                // Beside their companies (D2 v215 `PAR-22-societe-cas` 14 and 17): « Dossier
                // validé · signe lui-même », « Dossier validé » on a phone.
                ...(theirs.length > 0 && !added
                  ? {
                      meta: say(
                        female
                          ? 'partner.journey.subscriber.self_signs.f'
                          : 'partner.journey.subscriber.self_signs',
                        locale,
                        { file: fileStatusOf(file, female, locale) },
                      ),
                      short: fileStatusOf(file, female, locale),
                    }
                  : {}),
              }
            : null
        }
        fileDraft={
          holder && (!file || FILE_IN_PROGRESS.includes(file.status))
            ? say('partner.journey.file.draft', locale, { name, of: ofName(name, locale) })
            : null
        }
        classes={classes}
        classId={part}
        refused={refused}
        fromFund={
          fromFund && !holder
            ? say('partner.journey.from_fund.part', locale, {
                fund: fromFund.fund,
                code: fromFund.code,
              })
            : null
        }
        subscriberName={company?.company.company ?? name}
        companies={theirs.map((c) => {
          // With no signatory, step 3 of its file, where one is named.
          const card = cards.get(c.holderId) ?? subscriberCard(c, '', locale)
          return {
            value: c.holderId,
            label: c.company.company,
            meta: card.meta,
            short: card.short,
            disabled: card.disabled,
            complete:
              card.complete && holder
                ? { label: card.complete, href: companyStepHref(holder.id, c.holderId, 'people') }
                : null,
          }
        })}
        subscriberId={company?.holderId ?? null}
        companyNote={company ? signerNote(company.company, locale) : null}
        added={
          added && holder
            ? say(
                female ? 'partner.journey.client.added.f' : 'partner.journey.client.added',
                locale,
                {
                  name,
                },
              )
            : null
        }
        order={order}
        fixed={
          alone && holder?.id === alone.holderId
            ? { client: alone.company, subscriber: subscriberText(alone, locale, { siren: false }) }
            : null
        }
        addCompany={
          holder?.type === 'person' && !order
            ? {
                label: t(
                  female ? 'partner.company.add.of_client.f' : 'partner.company.add.of_client',
                  locale,
                ),
                href: addCompanyHref(holder.id),
              }
            : null
        }
        locale={locale}
      />
      {shown && detail && (
        <FundSheetPanel
          sub={say('partner.journey.fund.class', locale, { fund: shown.fund, code: shown.code })}
          page={`/fonds/${shown.fundId}`}
          closeTo={stay ? `${here}?${stay}` : here}
          locale={locale}
        >
          <FundSheet fund={detail} classId={shown.id} panel locale={locale} />
        </FundSheetPanel>
      )}
    </>
  )
}
