import { type Locale, t } from '@1vest/i18n'
import { AppBreadcrumb, Badge, KeyValue, Mark, PageColumns, type PersonRoleItem } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { CompanyAccountStep } from '../../../../../../../components/company-account'
import { CompanyBanner } from '../../../../../../../components/company-banner'
import { CompanyExtractStep } from '../../../../../../../components/company-extract'
import { CompanyNextAside } from '../../../../../../../components/company-next'
import {
  CompanyOwnershipStep,
  CompanyPeopleStep,
  type PersonView,
  type StepBanner,
} from '../../../../../../../components/company-review'
import { CompanySend } from '../../../../../../../components/company-send'
import { CompanyShell } from '../../../../../../../components/company-shell'
import { CompanyTaxStep } from '../../../../../../../components/company-tax'
import { ribUnusable } from '../../../../../../../lib/company-account'
import {
  type CompanyFile,
  type CompanyPeople,
  type CompanyPerson,
  type CompanyRegister,
  companies,
} from '../../../../../../../lib/company-core'
import {
  companyTodo,
  ownershipLines,
  registerView,
  shareText,
  todoByStep,
  usPersons,
} from '../../../../../../../lib/company-edit'
import { companyDraftOf, comparedValues } from '../../../../../../../lib/company-extract'
import {
  companyReturn,
  companyStepHref,
  companyStepOfSlug,
  companySteps,
  nextCompanyStep,
  previousCompanyStep,
  reportReturn,
  updatable,
} from '../../../../../../../lib/company-file'
import { companyGraph, percentOf } from '../../../../../../../lib/company-graph'
import { fileOpen, mayServe, mayServeFromHousehold } from '../../../../../../../lib/company-guard'
import {
  companyLine,
  countryName,
  officerText,
  officeText,
  representativeOf,
  sirenText,
} from '../../../../../../../lib/company-lines'
import { originOf } from '../../../../../../../lib/company-origin'
import { registerCheck } from '../../../../../../../lib/company-register'
import { taxProposal } from '../../../../../../../lib/company-tax'
import { partner } from '../../../../../../../lib/core'
import { clock, day, feminine, holderName, say } from '../../../../../../../lib/format'
import { session } from '../../../../../../../lib/session'
import '../../../../client-file.css'
import '../../company.css'

/** « Présidente », a text's first letter in capital. */
const capital = (text: string, locale: Locale) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1)

/** The context of step 3's cards: who the client is, who the representative is, the graph. */
type PeopleContext = {
  clientPersonId: string | null
  /** The legal representative's name, who gives what the adviser left (D2 v215 6, 7). */
  representative: string
  /** Each person's direct links to the company, from the graph (« 10 % du capital, en direct »). */
  direct: Map<string, string[]>
  editable: boolean
  locale: Locale
}

/**
 * A person's card in step 3 (D2 v198 `PAR-22-societe-etats` 2; D2 v215 5, 7, 13), from INV-64's
 * read: their office in their gender (« Présidente, votre cliente »), the piece and where it came
 * from, the holding the graph gives, the question asked of the representative, an American person.
 */
function personView(
  p: CompanyPerson,
  female: boolean,
  c: PeopleContext,
): PersonView & { plain: { id: string; pep: string } } {
  const { locale } = c
  const officeLabel = p.office
    ? capital(officeText(p.office, female, locale), locale)
    : p.entityFunction
  const mine = c.clientPersonId !== null && p.id === c.clientPersonId
  const roles: PersonRoleItem[] = [
    ...(p.representative ? [{ kind: 'legal_rep' as const }] : []),
    ...(p.signatory
      ? [
          p.signatory.pending
            ? { kind: 'signatory' as const, pending: t('partner.company.people.pending', locale) }
            : { kind: 'signatory' as const },
        ]
      : []),
    ...(p.owner ? [{ kind: 'ubo' as const }] : []),
  ]
  const ID_TYPES = ['identity_card', 'passport', 'residence_permit'] as const
  const idType = ID_TYPES.find((k) => k === p.idDocument?.type)
  const idLabel = idType ? t(`inv.file.identity.type.${idType}`, locale) : p.idDocument?.type
  const idText = p.idDocument
    ? p.idDocument.expiresOn
      ? say('partner.company.people.id.value', locale, {
          type: idLabel ?? '',
          date: day(p.idDocument.expiresOn, locale),
        })
      : say('partner.company.people.id.plain', locale, { type: idLabel ?? '' })
    : null
  const owed = p.piece.status === 'requested' || p.piece.status === 'refused'
  // A person the adviser added (7): the piece they dropped and checked, or the representative's.
  const added = Boolean(p.added?.byMe)
  const id: ReactNode = mine ? (
    <span className="iv-vstack">
      <Mark icon="lock" text={t('partner.company.edit.person.from_client', locale)} />
      <span>{idText ?? t('partner.company.people.id.received', locale)}</span>
    </span>
  ) : added && idText ? (
    <span className="iv-vstack">
      <Mark icon="document" text={t('partner.company.edit.person.piece.mark', locale)} />
      <span>{say('partner.company.edit.person.piece.checked', locale, { id: idText })}</span>
    </span>
  ) : (
    (idText ??
    (owed
      ? say('partner.company.edit.person.piece.by', locale, { name: c.representative })
      : t('partner.company.people.id.received', locale)))
  )
  const direct = c.direct.get(p.id) ?? []
  const share = p.owner?.shareBp
  const holding =
    direct.length > 0
      ? direct.join(' · ')
      : share === null || share === undefined
        ? t('partner.company.people.holding.none', locale)
        : say(
            p.owner?.proposed
              ? 'partner.company.people.holding.proposed'
              : 'partner.company.people.holding.value',
            locale,
            { percent: percentOf(share, locale) },
          )
  const pep = p.publicFunction
    ? t(
        p.publicFunction.isPep
          ? 'partner.company.people.pep.yes'
          : p.publicFunction.closeToPep
            ? 'partner.company.people.pep.close'
            : 'partner.company.people.pep.no',
        locale,
      )
    : say('partner.company.edit.person.pep.by', locale, { name: c.representative })
  const nationalities = p.identity?.nationalities ?? []
  const american = Boolean((p.signatory || p.owner) && nationalities.includes('US'))
  return {
    id: p.id,
    name: `${p.firstNames} ${p.lastName}`.trim(),
    fn: mine
      ? officeLabel
        ? say(
            female ? 'partner.company.people.client.f' : 'partner.company.people.client',
            locale,
            { office: officeLabel },
          )
        : t('partner.company.people.client.plain', locale)
      : (officeLabel ?? ''),
    roles,
    facts: [
      { label: t('partner.company.people.id', locale), value: id },
      { label: t('partner.company.people.holding', locale), value: holding },
      {
        label: t('partner.company.people.pep', locale),
        value: mine ? (
          <span className="iv-vstack">
            <Mark icon="lock" text={t('partner.company.edit.person.answered', locale)} />
            <span>{pep}</span>
          </span>
        ) : (
          pep
        ),
      },
      ...(american
        ? [
            {
              label: t('partner.company.edit.person.nationality', locale),
              value: (
                <span className="iv-vstack">
                  <span>
                    <Badge tone="warning">{t('partner.company.edit.us.badge', locale)}</Badge>
                  </span>
                  <span>{nationalities.map((n) => countryName(n, locale)).join(', ')}</span>
                </span>
              ),
            },
          ]
        : []),
    ],
    plain: { id: idText ?? t('partner.company.people.id.received', locale), pep },
    // « Modifier »: the function of anyone, the roles of whom the adviser added (5, 7).
    edit: c.editable && p.can?.edit !== false,
    // « Retirer »: a card the adviser added, its roles with it, not the graph's link (7).
    remove: c.editable && added && p.can?.remove !== false,
  }
}

/** The rule's mark (D2 v215 8): read on the articles, on a delegation, or typed by the adviser. */
function ruleFrom(rule: CompanyPeople['rule'], locale: Locale): string | null {
  if (rule.reference)
    return say('partner.company.edit.rule.from.clause', locale, { article: rule.reference })
  if (rule.document)
    return rule.document.at
      ? say('partner.company.edit.rule.from.delegation', locale, {
          date: day(rule.document.at, locale),
        })
      : t('partner.company.edit.rule.from.delegation.plain', locale)
  return rule.source === 'team' ? t('partner.company.edit.rule.from.yours', locale) : null
}

/**
 * A file sent to its representative, or with 1vest (D2 v215 10 b): read only, and why. A file
 * approved, or with no date known, is read only without a banner.
 */
function closedBanner(
  file: Pick<CompanyFile, 'submittedAt'>,
  sentAt: string | null,
  rep: { name: string; female: boolean } | null,
  locale: Locale,
): StepBanner | null {
  if (file.submittedAt) {
    return {
      tone: 'info',
      text: say('partner.company.edit.closed.review', locale, {
        date: day(file.submittedAt, locale),
      }),
    }
  }
  if (sentAt && rep) {
    return {
      tone: 'info',
      text: say(
        rep.female ? 'partner.company.edit.closed.sent.f' : 'partner.company.edit.closed.sent',
        locale,
        {
          name: rep.name,
          date: day(sentAt, locale),
        },
      ),
    }
  }
  return null
}

/**
 * An American person among the signatories or beneficial owners, or an American entity at step 4
 * (D2 v215 13): the file goes, the subscription is handled with 1vest's team.
 */
function usBanner(people: CompanyPeople | null, taxUs: boolean, locale: Locale): string | null {
  return usPersons(people).length > 0 || taxUs ? t('partner.company.edit.us.banner', locale) : null
}

/**
 * PAR-22 « Dossier de la société » (D2 v198 `PAR-22-societe`, `-etats`): one step of a client's
 * company file, prepared by the adviser. With `?retour=` (D2 v184 `PAR-26-aide` 20 a), steps 1,
 * 2, 3 and 5 open in update mode (`updatable`) and come back to « Aider le client ».
 */
export default async function CompanyStep({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; company: string; step: string }>
  searchParams?: Promise<Record<string, string | undefined>>
}) {
  const { id, company: companyId, step: slug } = await params
  const step = companyStepOfSlug(slug)
  if (!step) notFound()
  const back = companyReturn((await searchParams)?.retour)
  const update = back && updatable(step.key) ? back : null
  const { locale } = await session()
  const [client, holder, file, people, identity] = await Promise.all([
    partner.holder(id),
    partner.holder(companyId),
    companies.file(companyId),
    companies.people(companyId),
    companies.identity(companyId),
  ])
  // The company is the client's firm's, and the client is one of its people (its representative
  // when it was added): another client's company is not prepared under this one's name. Without
  // a client record of its signer, « Corriger » opens it under itself, from its household (v219 3).
  const fromHousehold = mayServeFromHousehold(client, holder, update)
  if (!client || !holder || !file) notFound()
  if (!fromHousehold && !(client.person && mayServe(client, holder, people))) notFound()
  const foyer =
    fromHousehold && holder.householdId
      ? await partner.household(holder.householdId).catch(() => null)
      : null
  if (fromHousehold && !foyer) notFound()
  // « Revenir à l'aide pour … » names whom the panel helps, its signer, never the household.
  const helped = fromHousehold
    ? ((await partner.companyReview(companyId).catch(() => null))?.signer?.name ?? null)
    : null
  // The firm still fills it: a draft, or an item asked (a sent or signed file is the client's).
  const open = fileOpen(file)
  const household = foyer
    ? (foyer.name ?? (foyer.members.find((m) => m.mainContact) ?? foyer.members[0])?.name ?? '')
    : null
  const name = household ?? holderName(client)
  const female = fromHousehold ? false : feminine(client)
  const company = holder.organisation?.legalName ?? holderName(holder)
  const clientFile = !fromHousehold && client.file ? await partner.file(client.file.id) : null
  // What is left, and by whom (D2 v215 10): the adviser's first, which hold « Envoyer ».
  const todo = companyTodo(file, people, client.personId ?? null, locale)
  const steps = companySteps(step.key, id, companyId, file, locale, {
    todo: todoByStep(todo, locale),
    closed: !open,
  })
  // Who confirms and signs: the legal representative step 3 holds (the register's, the client).
  const rep = representativeOf(
    people,
    identity,
    { personId: client.personId ?? null, female },
    locale,
  )
  // A file sent to its representative, or with 1vest: every step read only, said why (10 b).
  const sent = !open && file.fileId ? await partner.file(file.fileId) : null
  const closed = open ? null : closedBanner(file, sent?.sentToHolderAt ?? null, rep, locale)
  const railTitle = say('partner.company.rail', locale, { name })
  const savedAt = file.savedAt ? clock(file.savedAt, locale) : null
  const previous = previousCompanyStep(step.key)
  const following = nextCompanyStep(step.key)
  const backHref = previous ? companyStepHref(id, companyId, previous) : `/clients/${id}`
  const nextHref = following ? companyStepHref(id, companyId, following) : undefined
  const updateFrame = update
    ? {
        href: update,
        label: say('partner.company.update.back', locale, { name: helped ?? name }),
        heading: (
          <div className="iv-vstack">
            {foyer && holder.householdId ? (
              // « Clients › Foyer … › société › étape » (D2 v219 3): no client to name.
              <AppBreadcrumb
                items={[
                  { label: t('partner.clients.title', locale), href: '/clients' },
                  { label: name, href: `/clients/foyers/${holder.householdId}` },
                  { label: company, href: update },
                ]}
                current={t(`partner.company.step.${step.key}`, locale)}
                linkAs={NextLink}
                locale={locale}
              />
            ) : (
              <p className="iv-t-subhead">
                {say('partner.company.update.client', locale, { name, company })}
              </p>
            )}
            <p className="iv-t-footnote iv-muted">{t('partner.company.update.one', locale)}</p>
          </div>
        ),
      }
    : null
  const frame = {
    steps,
    railTitle,
    title: update
      ? say('partner.company.update.title', locale, { company })
      : t(`partner.company.step.${step.key}`, locale),
    savedAt,
    backHref,
    nextHref,
    update: updateFrame,
  }
  // The client's own file's banner; under the company itself (v219 3), there is no client.
  const banner = fromHousehold ? null : (
    <CompanyBanner client={client} file={clientFile} company={company} locale={locale} />
  )
  switch (step.key) {
    case 'identity': {
      if (!identity) notFound()
      const r = identity.registry
      const kind = file.kind ? t(`partner.company.kind.${file.kind}`, locale) : null
      // Update mode (D2 v184 `PAR-26-aide` 20 a): the new Kbis in place of « Retrouver la société ».
      if (updateFrame && file.fileId) {
        // The adviser's draft (20 b), reopened as they saved it; a colleague's is not theirs.
        // From a report's panel (D2 v212 5) the extract goes on the block: no drawer's draft.
        const draft = reportReturn(update)
          ? null
          : await partner.aidDraft(file.fileId, 'identity').catch(() => null)
        const saved =
          draft?.status === 200 && draft.body.savedBy?.me === true
            ? companyDraftOf(draft.body.data)
            : null
        // Its note compared again (D2 v216 `PAR-26-kbis`): the register may have answered since.
        const note = saved
          ? await partner
              .registryCheck(file.fileId, comparedValues(saved.state))
              .then((r) => (r.status === 200 ? r.body : null))
              .catch(() => null)
          : null
        return (
          <>
            {banner}
            <CompanyExtractStep
              clientId={id}
              companyId={companyId}
              fileId={file.fileId}
              company={company}
              frame={{ ...frame, update: updateFrame }}
              kind={kind}
              initial={saved ? { ...saved.state, note } : null}
              locale={locale}
            />
          </>
        )
      }
      return (
        <>
          {banner}
          <CompanyShell
            steps={steps}
            railTitle={railTitle}
            title={
              update
                ? say('partner.company.update.title', locale, { company })
                : t('partner.company.step.identity', locale)
            }
            savedAt={savedAt}
            fields={null}
            back={{ label: t('partner.company.later', locale), href: `/clients/${id}` }}
            next={{ label: t('partner.company.continue', locale), href: update ?? nextHref }}
            update={updateFrame}
            closed={closed && { text: closed.text, clientHref: `/clients/${id}` }}
            locale={locale}
          >
            <PageColumns
              sideWidth="340px"
              sideLabel={t('partner.company.next.title', locale)}
              side={
                <CompanyNextAside
                  clientName={name}
                  female={female}
                  company={company}
                  locale={locale}
                />
              }
              main={
                <div className="iv-vstack par-company__main">
                  <section className="iv-box iv-vstack" aria-labelledby="company-found">
                    <h2 className="iv-box__title" id="company-found">
                      {t('partner.company.find.title', locale)}
                    </h2>
                    <div>
                      <p className="iv-t-headline">{r.legalName ?? company}</p>
                      <p className="iv-t-footnote iv-muted">
                        {companyLine(
                          {
                            origin: 'demo',
                            registration: r.registrationNumber,
                            city: r.address?.city ?? null,
                            registeredOn: r.registeredOn,
                            president: r.officers[0]
                              ? { name: r.officers[0].name, personId: null }
                              : null,
                          },
                          locale,
                        )}
                      </p>
                    </div>
                  </section>
                  <section className="iv-box iv-vstack" aria-labelledby="company-client">
                    <h2 className="iv-box__title" id="company-client">
                      {t('partner.company.client.title', locale)}
                    </h2>
                    <KeyValue
                      items={[
                        {
                          label: t('partner.company.kind', locale),
                          value: kind ? (
                            <>
                              {update
                                ? say('partner.company.kind.unchanged', locale, { kind })
                                : kind}{' '}
                              <Mark icon="edit" text={t('partner.company.kind.chosen', locale)} />
                            </>
                          ) : (
                            '—'
                          ),
                        },
                        {
                          label: t('partner.company.rep', locale),
                          value: officerText(
                            r.officers[0]?.name ?? name,
                            r.officers[0]?.role ?? 'president',
                            r.officers[0] ? r.officers[0].civility === 'Mme' : female,
                            locale,
                          ),
                        },
                        {
                          label: t('partner.company.signer', locale),
                          value: say(
                            female
                              ? 'partner.company.signer.value.f'
                              : 'partner.company.signer.value',
                            locale,
                            { name },
                          ),
                        },
                        {
                          label: t('partner.company.category', locale),
                          value: t('partner.company.category.value', locale),
                        },
                        {
                          label: t('partner.company.household', locale),
                          value: say('partner.company.household.value', locale, { name }),
                        },
                      ]}
                    />
                  </section>
                </div>
              }
            />
          </CompanyShell>
        </>
      )
    }
    case 'ownership': {
      const [ownership, register] = await Promise.all([
        companies.ownership(companyId),
        // A register that does not answer is said, never an error of the page (D2 v215 3).
        companies.register(companyId).catch(() => 'unavailable' as const),
      ])
      const ownerIdentity = identity
      if (!ownership || !file.fileId) notFound()
      const officers = ownerIdentity?.registry.officers ?? []
      // In the person's gender (« y figure seul ») when the register's officer gives it.
      const femaleOf = (personId: string) => {
        if (personId === client.personId) return female
        const p = people?.persons.find((q) => q.id === personId)
        return Boolean(
          p && officers.find((o) => o.name === `${p.firstNames} ${p.lastName}`)?.civility === 'Mme',
        )
      }
      const reg: CompanyRegister | 'unavailable' = register ?? { owners: null }
      const view = registerView(reg, ownership, company, locale)
      const same = reg === 'unavailable' ? null : registerCheck(reg, ownership, femaleOf, locale)
      const regBanner: StepBanner | null =
        view.kind === 'same'
          ? same && { tone: 'success', title: same.title, text: same.text }
          : { tone: view.kind === 'unavailable' ? 'info' : 'warning', text: view.text }
      const sections = file.sections
      const items = sections.find((s) => s.key === 'ownership')?.items ?? []
      // The articles, dropped at step 2 and read (D2 v215 9): the links their reading proposed.
      const articlesItem = sections
        .find((s) => s.key === 'identity')
        ?.items.find((i) => i.kind === 'articles_of_association')
      const articlesDoc = ownership.documents?.find((d) => d.kind === 'articles_of_association')
      return (
        <>
          {banner}
          <CompanyOwnershipStep
            frame={frame}
            place={{ clientId: id, companyId, fileId: file.fileId, editable: open }}
            label={say('partner.company.own.graph', locale, { company })}
            ownership={ownership}
            graph={companyGraph(ownership, locale)}
            lines={ownershipLines(ownership, view, locale)}
            banner={regBanner}
            closed={closed}
            articles={
              articlesItem
                ? {
                    itemId: articlesItem.id,
                    status: articlesItem.status,
                    name: articlesDoc?.title ?? null,
                    proposed: ownership.links
                      .filter(
                        (l) =>
                          l.state === 'proposed' &&
                          articlesDoc &&
                          l.source?.documentId === articlesDoc.id,
                      )
                      .map((l) => l.id),
                  }
                : null
            }
            items={items}
            declaration={say('partner.company.own.declaration.value', locale, {
              name: rep?.name ?? name,
            })}
            representative={rep?.name ?? name}
            extractOn={
              ownerIdentity?.registry.consultedOn
                ? day(ownerIdentity.registry.consultedOn, locale)
                : null
            }
            locale={locale}
          />
        </>
      )
    }
    case 'people': {
      if (!people || !file.fileId) notFound()
      const [ownership, tax] = await Promise.all([
        companies.ownership(companyId),
        companies.tax(companyId),
      ])
      const officers = identity?.registry.officers ?? []
      const femaleOf = (p: CompanyPerson) =>
        p.id === client.personId
          ? female
          : officers.find((o) => o.name === `${p.firstNames} ${p.lastName}`)?.civility === 'Mme'
      // Each person's own links to the company in the graph (D2 v215 7, « en direct »).
      const direct = new Map<string, string[]>()
      for (const l of ownership?.links ?? []) {
        if (l.to !== ownership?.subject || l.state === 'discarded') continue
        if (l.type === 'legal_representative' || l.type === 'controls') continue
        const text = say('partner.company.edit.person.direct', locale, {
          share: shareText(l.type, l.percentBp, locale),
        })
        direct.set(l.from, [...(direct.get(l.from) ?? []), text])
      }
      const items = file.sections.find((s) => s.key === 'people')?.items ?? []
      const r = people.rule
      const clientPerson = people.persons.find((p) => p.id === client.personId)
      const clientView = clientPerson
        ? personView(clientPerson, female, {
            clientPersonId: client.personId ?? null,
            representative: rep?.name ?? name,
            direct,
            editable: false,
            locale,
          })
        : null
      const articles = r.articles?.[0] ?? null
      return (
        <>
          {banner}
          <CompanyPeopleStep
            frame={frame}
            place={{ clientId: id, companyId, fileId: file.fileId, editable: open }}
            people={people}
            persons={people.persons.map((p) =>
              personView(p, femaleOf(p), {
                clientPersonId: client.personId ?? null,
                representative: rep?.name ?? name,
                direct,
                editable: open,
                locale,
              }),
            )}
            clientPersonId={client.personId ?? null}
            clientFacts={{
              id: clientView?.plain.id ?? '',
              pep: clientView?.plain.pep ?? '',
              update: say(
                /^[aeiouyhàâäéèêëîïôöûüœ]/i.test(name)
                  ? 'partner.company.edit.person.update.vowel'
                  : 'partner.company.edit.person.update',
                locale,
                { name },
              ),
            }}
            rule={{
              label: t(`partner.company.people.rule.${r.kind}`, locale),
              detail:
                r.signatories.length > 0
                  ? say('partner.company.people.rule.signatories', locale, {
                      names: r.signatories.join(', '),
                    })
                  : null,
              from: ruleFrom(r, locale),
              edit: r.canEdit !== false,
            }}
            articles={articles}
            items={items}
            us={usBanner(people, tax?.answers.us === 'yes', locale)}
            closed={closed}
            representative={rep?.name ?? name}
            locale={locale}
          />
        </>
      )
    }
    case 'tax': {
      const [tax, identity] = await Promise.all([
        companies.tax(companyId),
        companies.identity(companyId),
      ])
      if (!tax) notFound()
      const first = tax.residences[0]
      const city = identity?.registry.address?.city
      const proposal = taxProposal(tax, file.kind)
      const persons =
        tax.controlling.state === 'list'
          ? tax.controlling.persons.map((p) =>
              p.country
                ? say('partner.company.tax.controlling.person', locale, {
                    name: p.name,
                    country: countryName(p.country, locale),
                  })
                : say('partner.company.tax.controlling.person.plain', locale, { name: p.name }),
            )
          : [t('partner.company.tax.controlling.pending', locale)]
      return (
        <>
          {banner}
          <CompanyTaxStep
            clientId={id}
            companyId={companyId}
            frame={{
              steps,
              railTitle,
              title: update
                ? say('partner.company.update.title', locale, { company })
                : t('partner.company.step.tax', locale),
              savedAt,
              backHref,
              nextHref,
              update: updateFrame,
              closed: closed && { text: closed.text, clientHref: `/clients/${id}` },
            }}
            country={first?.country ? countryName(first.country, locale) : '—'}
            countryHelp={
              city
                ? say('partner.company.tax.country.register', locale, { city })
                : t('partner.company.tax.country.register.plain', locale)
            }
            tin={
              first?.tin
                ? first.tinFrom === 'register'
                  ? say('partner.company.tax.tin.value', locale, { tin: sirenText(first.tin) })
                  : first.tin
                : '—'
            }
            tinHelp={t(
              first?.tinFrom === 'typed'
                ? 'partner.company.tax.tin.typed'
                : 'partner.company.tax.tin.siren',
              locale,
            )}
            us={tax.answers.us ?? 'no'}
            status={tax.taxStatus ?? proposal?.status ?? null}
            giin={tax.answers.giin ?? ''}
            confirmed={
              tax.confirmed && tax.taxStatus
                ? {
                    status: tax.taxStatus,
                    by: tax.confirmed.by.you ? null : tax.confirmed.by.name,
                  }
                : null
            }
            proposal={proposal}
            controlling={persons}
            editable={open && tax.can.edit}
            locale={locale}
          />
        </>
      )
    }
    case 'funds': {
      const funds = await companies.funds(companyId)
      if (!funds || !file.fileId) notFound()
      const view = await partner.file(file.fileId)
      const origin = originOf(
        view?.blocks?.find((b) => b.kind === 'wealth_and_source_of_funds')?.data,
      )
      return (
        <>
          {banner}
          <CompanyAccountStep
            clientId={id}
            companyId={companyId}
            fileId={file.fileId}
            frame={{
              steps,
              railTitle,
              title: update
                ? say('partner.company.update.title', locale, { company })
                : t('partner.company.step.funds', locale),
              savedAt,
              backHref,
              update: updateFrame,
              closed: closed && { text: closed.text, clientHref: `/clients/${id}` },
            }}
            company={funds.legalName || company}
            answers={origin}
            rib={funds.rib?.document ? { name: funds.rib.document.name } : null}
            ribItemId={funds.rib?.itemId ?? null}
            account={funds.account}
            unusable={ribUnusable(funds.account)}
            editable={open && funds.can.edit}
            originEditable={open && funds.can.fill}
            locale={locale}
          />
        </>
      )
    }
    case 'send': {
      const tax = await companies.tax(companyId)
      // What is left, the adviser's first with the step it is done on (D2 v215 10).
      const rows = todo.map((i) => ({
        ...i,
        href: companyStepHref(id, companyId, i.step),
      }))
      const mine = todo.filter((i) => i.who === 'you')
      return (
        <>
          {banner}
          <CompanySend
            clientId={id}
            companyId={companyId}
            representative={rep?.name ?? name}
            office={rep?.office ?? officeText(null, female, locale)}
            complete={mine.length === 0}
            todo={rows}
            held={!open ? 'closed' : !rep ? 'no_representative' : mine.length > 0 ? 'todo' : null}
            us={usBanner(people, tax?.answers.us === 'yes', locale)}
            closed={closed}
            steps={steps}
            railTitle={railTitle}
            backHref={backHref}
            savedAt={savedAt}
            locale={locale}
          />
        </>
      )
    }
    default:
      notFound()
  }
}
