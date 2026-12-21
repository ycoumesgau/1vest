import { Badge, ContactCard, KeyFacts, KeyValue, Link, Note, Scope, StatusBanner } from '@1vest/ui'
import { notFound } from 'next/navigation'
import {
  bannerOf,
  commitmentsFact,
  entityCommitments,
  GroupFigureTable,
  valueFact,
} from '@/components/group-figures'
import {
  dossierHref,
  type GroupEntity,
  groupId,
  readGroup,
  seeHref,
  unconfirmed,
} from '@/lib/group'
import type { Texts } from '@/lib/text'
import { sayer } from '@/lib/text'
import './groupe.css'

/**
 * INV-70 « Vue du groupe » (D1 v236 `Groupe`; investor PRD INV-70, foundations 4.4): the group's
 * value, commitments and entities, what is still to sign, each entity's card, the figures by
 * entity with « Exporter », who sees what, and « Votre contact 1vest ». The figures are
 * `core`'s (`GET client-groups/{id}`, ADR `2026-12-02-group-reads.md`); the page writes them.
 * « Voir cette entité » leads to the signatures of a commitment not yet confirmed, else to its
 * detail in « Portefeuille » (D1 frames.md 6.227); « Dossier de l'entité » opens the entity's file
 * by its holder (`/entites/{holderId}/dossier`, #1231) once the entity has one; a commitment's « Reprendre » and « Ouvrir » the commitment and signing
 * screens of step 3 (INV-67, INV-61, INV-68): no link leads to a screen that does not exist, nor
 * to INV-34, a retail order's. A commitment not yet confirmed is in one of three states (D1 v257
 * `GroupeEngagementEtats`, #644): to complete before signing, to sign, signed and awaiting
 * 1vest's acceptance.
 */
export default async function GroupPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const failed = (await searchParams).export === 'failed'
  const x = await sayer()
  const id = await groupId()
  const view = id ? await readGroup(id) : null
  if (!view) notFound()
  const open = unconfirmed(view.entities)
  const commitments = commitmentsFact(
    view.entities,
    x,
    view.lines.filter((l) => l.committed > 0).length,
  )
  const value = valueFact(view, x)
  const contact = view.contact
  return (
    <div className="inv-page">
      <KeyFacts
        facts={[
          {
            label: x.say('inv.group.value'),
            value: <span className="iv-tnum">{value.value}</span>,
            sub: value.sub,
          },
          {
            label: x.say('inv.group.commitments'),
            value: <span className="iv-tnum">{commitments.value}</span>,
            sub: commitments.sub,
          },
          {
            label: x.say('inv.group.entities'),
            value: String(view.entities.length),
            sub:
              view.reader.groupRole === 'team_admin' ? x.say('inv.group.entities.all') : undefined,
          },
        ]}
      />

      {open.map(({ entity, pending }) => {
        const banner = bannerOf(entity, pending, x, open.length > 1)
        return (
          <StatusBanner
            key={pending.subscriptionId}
            icon={banner.icon}
            wide
            title={banner.title}
            locale={x.l}
          >
            {banner.body}
          </StatusBanner>
        )
      })}

      <section className="inv-stack" aria-labelledby="h-entities">
        <h2 className="iv-t-headline" id="h-entities">
          {x.say('inv.group.entities')}
        </h2>
        <div className="inv-group-entities">
          {view.entities.map((entity) => (
            <EntityCard key={entity.holderId} entity={entity} x={x} />
          ))}
        </div>
      </section>

      <GroupFigureTable
        view={view}
        exportHref="/groupe/export"
        failed={failed}
        level={2}
        entityHref={(holder) => `/engagements?entite=${holder}`}
        x={x}
      />
      <p className="iv-t-subhead">
        <Link href="/engagements" locale={x.l}>
          {x.say('inv.group.detail')}
        </Link>
      </p>

      <div className="inv-group-foot">
        {view.reader.groupRole === 'team_admin' ? (
          <Note icon="visibility">
            {x.say('inv.group.reader.admin')}{' '}
            <Link href="/equipe" locale={x.l}>
              {x.say('inv.group.reader.team')}
            </Link>
          </Note>
        ) : (
          <span />
        )}
        {contact && (
          <ContactCard
            contact={{
              name: contact.name,
              role: contact.position || x.say('inv.group.contact.role'),
              email: contact.email,
              phone: contact.phone ?? '',
              tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
            }}
            locale={x.l}
          />
        )}
      </div>

      <p className="iv-t-caption iv-muted">
        {x.say('inv.risk')} {x.say('ui.line.r2')}
      </p>
    </div>
  )
}

/** An entity's card (D1 `Groupe`): who it is, its file, its commitments, its value, its team. */
function EntityCard({ entity, x }: { entity: GroupEntity; x: Texts }) {
  const line = [
    entity.legalForm,
    entity.registration
      ? entity.registration.siren
        ? x.say('inv.group.entity.siren', { number: spaced(entity.registration.number) })
        : entity.registration.number
      : null,
    entity.city,
  ]
    .filter(Boolean)
    .join(' · ')
  const file = entity.file
  const items = [
    ...(file?.approvedAt
      ? [
          {
            key: 'file',
            label: x.say('inv.group.entity.file'),
            value: file.nextReviewAt
              ? x.say('inv.group.entity.file.review', {
                  date: x.day(file.approvedAt),
                  next: x.day(file.nextReviewAt),
                })
              : x.say('inv.group.entity.file.approved', { date: x.day(file.approvedAt) }),
          },
        ]
      : []),
    {
      key: 'commitments',
      label: x.say('inv.group.entity.commitments'),
      value: entityCommitments(entity, x),
    },
    {
      key: 'value',
      label: x.say('inv.group.entity.value'),
      value: entity.unitsHeld ? (
        <span className="iv-tnum">{x.money(entity.value)}</span>
      ) : (
        <span className="iv-muted">{x.say('inv.group.entity.no_units')}</span>
      ),
    },
    {
      key: 'team',
      label: x.say('inv.group.entity.team'),
      value:
        entity.people === 1
          ? x.say('inv.group.entity.people.one')
          : x.say('inv.group.entity.people.many', { n: entity.people }),
    },
  ]
  const headId = `e-${entity.holderId}`
  const see = seeHref(entity)
  const dossier = dossierHref(entity)
  return (
    <article className="iv-box inv-group-entity" aria-labelledby={headId}>
      <div className="iv-hstack inv-group-entity__head">
        <Scope icon="entity" />
        <div className="inv-group-entity__name">
          <h3 className="iv-t-headline" id={headId}>
            {entity.name}
          </h3>
          {line && <p className="iv-t-footnote iv-muted">{line}</p>}
        </div>
        {file?.status === 'approved' && (
          <Badge tone="success">{x.say('inv.group.entity.up_to_date')}</Badge>
        )}
      </div>
      <KeyValue items={items} className="inv-group-entity__kv" />
      {(see || dossier) && (
        <div className="iv-hstack inv-group-entity__foot">
          {see && (
            <Link href={see} locale={x.l} className="iv-button iv-button--secondary iv-button--sm">
              {x.say('inv.group.entity.see')}
            </Link>
          )}
          {dossier && (
            <Link href={dossier} locale={x.l} className="iv-link iv-t-footnote">
              {x.say('inv.group.entity.dossier')}
            </Link>
          )}
        </div>
      )}
    </article>
  )
}

/** « 900 000 025 »: a SIREN by threes, as the frame prints it. */
const spaced = (number: string) => number.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 ')
