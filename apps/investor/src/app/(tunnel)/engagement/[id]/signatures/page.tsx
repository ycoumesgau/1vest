import type { MessageKey } from '@1vest/i18n'
import { signingDevice } from '@1vest/portal/native/server'
import { Icon, KeyValue, Mark, type Signer } from '@1vest/ui'
import NextLink from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { ToRead } from '@/components/signature'
import { onEachBiometric } from '@/lib/biometric'
import {
  acceptanceOf,
  amountByOnevest,
  amountViewOf,
  COMMITMENT_GROUPS,
  COMMITMENT_VERSION,
  originsOf,
  startedByOnevest,
} from '@/lib/commitment'
import { api } from '@/lib/core'
import { askChallenge } from '@/lib/face-id-actions'
import { savedAt } from '@/lib/journey'
import { sayer } from '@/lib/text'
import {
  indexOf,
  type Origin,
  phasePath,
  phasesOf,
  readSignatories,
  readTunnel,
  readVehicle,
  type Signatories,
  whoActsOf,
} from '@/lib/tunnel'
import { recordReading, requestCode, sign, signWithFaceId } from './actions'
import { SignaturesStep, type Still } from './signatures-step'

/** The lines of a reading the texts name (`inv.doc.cat.*`). */
const CATEGORY_TITLES = ['kid', 'regulation', 'subscription_form']

/**
 * INV-68 « Récapitulatif et signatures » (investor PRD 10.1, D1 v269): phase 4 of an
 * institutional subscription, and phase 5's screen. Four states, from `core`'s tunnel:
 * - phase 4 not open yet because the commitment lacks something (`SignaturesEntiteEngagement`):
 *   the summary, the signatories not open, and the way back to the commitment;
 * - open (`SignaturesEntite`): each signatory reads, then signs on their own device;
 * - every signature given (`SignaturesEntiteAcceptation`): the signed form, 1vest reviewing;
 * - confirmed by 1vest (`SignaturesEntiteConfirme`).
 * A phase 4 closed for another reason (the file not approved) goes back to the tunnel's current
 * screen. The signatories, the rule and the summaries are `core`'s (#721 point 21).
 */
/** « 900 000 017 », « FR76 0000 DEMO … »: a number in groups, with no-break spaces. */
const spaced = (raw: string, size: number) =>
  (raw.replace(/\s+/g, '').match(new RegExp(`.{1,${size}}`, 'g')) ?? []).join('\u00a0')

/** The offices `core` names a signatory by (INV-60's codes); `other` has no label. */
const OFFICES = ['president', 'chief_executive', 'manager']

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [tunnel, sub] = await Promise.all([readTunnel(id), api.subscription(id)])
  if (!tunnel || !sub) notFound()
  const phase = tunnel.phases.find((p) => p.key === 'signatures')
  const acceptance = tunnel.phases.find((p) => p.key === 'acceptance')
  const locked = !phase || phase.state === 'locked'
  if (locked && phase?.lockedBy !== 'commitment')
    redirect((tunnel.current && phasePath(id, tunnel.current)) || '/')
  const [vehicle, signatories, readings, fund, lines, phone] = await Promise.all([
    readVehicle(id),
    readSignatories(id),
    api.readings(id),
    api.fund(sub.fundId),
    api.timeline(id),
    signingDevice(),
  ])
  const x = await sayer()
  const state: 'locked' | 'open' | 'waiting' | 'confirmed' = locked
    ? 'locked'
    : acceptance?.state === 'done'
      ? 'confirmed'
      : phase.state === 'done'
        ? 'waiting'
        : 'open'
  const entity = vehicle?.entities.find((e) => e.holderId === vehicle.chosen)
  const entityName = entity?.name ?? tunnel.entity?.name ?? ''
  const shareClass = fund?.shareClasses.find((c) => c.id === sub.shareClassId)
  const fundName = fund?.name ?? tunnel.fund.name
  // The reader signs here and now: `core` names them a signatory still to sign, in phase 4. The
  // declarations are accepted once, for the entity (#721 point 22): no signatory's own gate.
  const asked =
    state === 'open' && tunnel.expected.party === 'you' && tunnel.expected.phase === 'signatures'
      ? tunnel.expected.items
      : null
  // A restricted file suspends every signature in `core` (`file_restricted`, by any door): the
  // gesture is held and the reason said before any click (#897). `core`'s tunnel says it to every
  // reader (#721 point 25.2); the vehicle's file status, to a reader of it, before that read.
  const restricted =
    (tunnel.expected.party === 'none' && tunnel.expected.suspended === 'file_restricted') ||
    entity?.file?.status === 'restricted' ||
    signatories?.suspended?.reason === 'file_restricted'
  // The entity file 1vest refused (D1 suite v23 `SignaturesEntiteRefuse`, #1009): nobody acts,
  // the signature is « Non proposée », and the banner says who refused, when, and who tells more.
  const refused =
    tunnel.expected.party === 'none' && tunnel.expected.suspended === 'file_rejected'
      ? { at: tunnel.expected.rejectedAt }
      : null
  const mine =
    Boolean(asked?.signature) && !restricted && !refused && tunnel.commitment?.can?.sign !== false

  const lead = leadOf()
  function leadOf() {
    const approved = entity?.file?.approvedAt
      ? x.say('inv.signatures.lead.approved', {
          entity: entityName,
          date: x.day(entity.file.approvedAt),
        })
      : ''
    if (state === 'locked') return `${approved} ${x.say('inv.signatures.lead.locked')}`.trim()
    if (state === 'waiting') return x.say('inv.signatures.lead.waiting', { entity: entityName })
    if (state === 'confirmed') {
      const at = signatories?.acceptance?.confirmedAt
      return at
        ? x.say('inv.signatures.lead.confirmed', {
            entity: entityName,
            fund: fundName,
            date: x.day(at),
          })
        : x.say('inv.signatures.lead.confirmed.undated', { entity: entityName, fund: fundName })
    }
    const rule = signatories?.rule
    const left = (signatories?.signers ?? []).filter((s) => s.state !== 'signed')
    if (!rule || rule.needed < 2 || left.length === 0) return approved
    const n = number(rule.needed)
    const others = left.filter((s) => !s.you).map((s) => s.name)
    const tail = left.some((s) => s.you)
      ? x.say('inv.signatures.lead.yours', { n })
      : x.say('inv.signatures.lead.others', {
          n,
          names: new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
            type: 'conjunction',
          }).format(others),
        })
    return `${approved} ${tail}`.trim()
  }
  function number(n: number) {
    return n >= 2 && n <= 4 ? x.say(`inv.signatures.n.${n}` as MessageKey) : String(n)
  }

  const rule = ruleOf(signatories)
  function ruleOf(s: Signatories | null) {
    if (!s || s.rule.needed < 2) return null
    const count = x.say(
      s.rule.done === 1 || (x.l === 'fr' && s.rule.done === 0)
        ? 'inv.signatures.rule.count.one'
        : 'inv.signatures.rule.count.other',
      { done: s.rule.done, needed: s.rule.needed },
    )
    return s.rule.done >= s.rule.needed
      ? x.say('inv.signatures.rule.done', { count })
      : x.say('inv.signatures.rule.open', { n: number(s.rule.needed), count })
  }
  function roleLabel(code: string, civility: string | null) {
    const key = `inv.vehicle.role.${code}.${civility === 'Mme' ? 'f' : 'm'}`
    const label = OFFICES.includes(code) ? x.say(key as MessageKey) : ''
    return label ? label.charAt(0).toLocaleUpperCase(x.l) + label.slice(1) : ''
  }
  const signers: Signer[] = (signatories?.signers ?? []).map((s) => {
    // `core` gives the office as a code; its label follows the civility (« Présidente »), with a
    // capital at the head of the line (« Président. Signé le … »).
    const office = s.role ? roleLabel(s.role, s.civility) : ''
    // « Président. Signé le … » with what follows, « Directrice générale » alone (D1 v269).
    // A form signed on paper: its day, no time and no means (D1 (suite) v11, #721 point 26.6).
    const paperDay = s.onPaper ? (signatories?.paper?.signedOn ?? s.signedAt) : null
    const held = restricted && s.state === 'to_sign'
    const notOffered = refused !== null && s.state === 'to_sign'
    const said =
      s.state === 'signed' && paperDay
        ? x.say('inv.signatures.signer.paper', { date: x.day(paperDay) })
        : notOffered
          ? // D1 suite v23: the reader's own line « Vous », another's office alone.
            s.you
            ? x.say('inv.signatures.signer.you.plain')
            : ''
          : held
            ? // The file restricted (`SignaturesEntiteEtats`): the reader's own line « Vous »,
              // another's « Suspendue »; no gesture is offered.
              x.say(s.you ? 'inv.signatures.signer.you.plain' : 'inv.signatures.signer.suspended')
            : s.state === 'not_needed'
              ? x.say('inv.signatures.signer.not_needed')
              : signedSaid(s)
    return {
      name: s.name,
      meta: said
        ? [office ? x.say('inv.signatures.signer.role', { role: office }) : '', said]
            .filter(Boolean)
            .join(' ')
        : office,
      status:
        s.state === 'signed'
          ? { tone: 'success', label: x.say('inv.signatures.badge.signed') }
          : notOffered
            ? { tone: 'plain', label: x.say('inv.signatures.badge.not_offered') }
            : held
              ? { tone: 'plain', label: x.say('inv.signatures.badge.waiting') }
              : s.state === 'to_sign'
                ? { tone: 'warning', label: x.say('inv.signatures.badge.to_sign') }
                : s.state === 'not_needed'
                  ? { tone: 'plain', label: x.say('inv.signatures.badge.not_needed') }
                  : { tone: 'neutral', label: x.say('inv.signatures.badge.not_open') },
    }
  })
  function signedSaid(s: Signatories['signers'][number]) {
    return s.state === 'signed' && s.signedAt
      ? // No method from `core` (a form signed on paper): none is made up.
        s.method
        ? x.say('inv.signatures.signer.signed', {
            date: x.day(s.signedAt),
            time: x.hour(s.signedAt),
            method: x.say(`inv.signatures.method.${s.method}`),
          })
        : x.say('inv.signatures.signer.signed.plain', {
            date: x.day(s.signedAt),
            time: x.hour(s.signedAt),
          })
      : s.state === 'to_sign' && s.you
        ? x.say('inv.signatures.signer.you')
        : ''
  }

  // « L'engagement » (v269): the fund, the entity and who chose it, the amount and who
  // confirmed it, the category 1vest decided; then the declarations.
  const eng = signatories?.engagement
  const accepted = (sub.declarationsAccepted ?? []).filter(
    (d) => d.version === COMMITMENT_VERSION && COMMITMENT_GROUPS.some((g) => g === d.key),
  )
  const groupsAccepted = new Set(accepted.map((d) => d.key)).size
  // Who accepted them is `core`'s to say (the signatories' read): the subscription's own rows
  // carry a date, never a person, so without that read the open state names nobody.
  const declaredAt =
    eng?.declarationsAcceptedAt ??
    (state === 'waiting' || state === 'confirmed'
      ? accepted
          .map((d) => d.acceptedAt)
          .sort()
          .at(-1)
      : undefined)
  const groups = x.say('inv.signatures.eng.groups')
  // `core` names whoever accepted the last group: one person is named only when every group's
  // first acceptance is theirs (as INV-67 says each), else the date alone.
  const oneAuthor =
    eng?.declarationsAcceptedBy != null &&
    COMMITMENT_GROUPS.every(
      (g) => acceptanceOf(sub, lines, g)?.name === eng.declarationsAcceptedBy?.name,
    )
  const declarations =
    state === 'locked'
      ? null
      : !declaredAt
        ? null
        : state === 'waiting' || state === 'confirmed'
          ? x.say('inv.signatures.eng.decl.signed', { date: x.day(declaredAt), groups })
          : !eng?.declarationsAcceptedBy || !oneAuthor
            ? x.say('inv.signatures.eng.decl.at', { date: x.day(declaredAt), groups })
            : !eng.declarationsAcceptedBy.you
              ? // « Votre signature les confirme » to a signatory; to any other reader, each one's.
                x.say(
                  signatories?.signers.some((s) => s.you)
                    ? 'inv.signatures.eng.decl.by'
                    : 'inv.signatures.eng.decl.by.reader',
                  {
                    name: eng.declarationsAcceptedBy.name,
                    date: x.day(declaredAt),
                    time: x.hour(declaredAt),
                    groups,
                  },
                )
              : x.say('inv.signatures.eng.decl.you', {
                  date: x.day(declaredAt),
                  time: x.hour(declaredAt),
                  groups,
                })
  // The amount against 1vest's, read as INV-67 reads it (D1 (suite) v11, #721 point 26).
  const given = tunnel.commitment?.amountByOnevest
  const amountView = amountViewOf(
    sub.amount,
    given !== undefined ? given : amountByOnevest(sub, lines) ? sub.amount : null,
    lines,
  )
  const funds = originsOf(tunnel.commitment?.sourceOfFunds)
  const commitmentHref = phasePath(id, 'commitment')
  // « Le dossier de l'entité » (D1 v248): `core`'s summary, to a reader of the file only; each
  // part says where it came from. « Signée par » is not recorded anywhere, so never said.
  const file = signatories?.fileSummary ?? null
  const approvedAt = file?.approvedAt ?? entity?.file?.approvedAt ?? null
  const fileHref = phasePath(id, 'entity_file')
  const sep = x.say('inv.signatures.file.sep')
  const names = (list: string[]) =>
    new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' }).format(list)
  // A part a person entered is « Saisie » (identity) or « Saisi » (account); a declaration they
  // prepared for signing, « Préparée » (control, tax: D1 v248). Who signed it is recorded nowhere.
  const origin = (o: Origin, row: 'f' | 'm' | 'fp' | 'prepared') =>
    o.kind === 'register' ? (
      <Mark
        icon="shield-check"
        text={
          o.names.length > 0
            ? x.say('inv.signatures.file.from.register.by', { names: names(o.names) })
            : x.say('inv.signatures.file.from.register')
        }
      />
    ) : o.kind === 'document' ? (
      <Mark icon="document" text={x.say('inv.signatures.file.from.document')} />
    ) : o.names.length > 0 ? (
      <Mark
        icon="person"
        text={x.say(`inv.signatures.file.from.person.${row}`, { names: names(o.names) })}
      />
    ) : null
  const country = (code: string) =>
    new Intl.DisplayNames([x.l === 'en' ? 'en-GB' : 'fr-FR'], { type: 'region' }).of(code) ?? code
  const summaryOfFile = file
    ? [
        {
          key: 'identity',
          label: x.say('inv.signatures.file.identity'),
          value: (
            <>
              {[
                file.identity.legalForm && file.identity.city
                  ? x.say('inv.signatures.file.identity.at', {
                      form: file.identity.legalForm,
                      city: file.identity.city,
                    })
                  : (file.identity.legalForm ?? file.identity.city),
                file.identity.siren
                  ? x.say('inv.signatures.file.siren', { siren: spaced(file.identity.siren, 3) })
                  : null,
              ]
                .filter(Boolean)
                .join(sep)}
              {origin(file.identity.origin, 'f')}
            </>
          ),
        },
        {
          key: 'control',
          label: x.say('inv.signatures.file.control'),
          value: (
            <>
              {[
                x.say(
                  file.control.beneficialOwners === 1
                    ? 'inv.signatures.file.owners.one'
                    : 'inv.signatures.file.owners.other',
                  { n: file.control.beneficialOwners },
                ),
                file.control.dismembered ? x.say('inv.signatures.file.dismembered') : null,
              ]
                .filter(Boolean)
                .join(sep)}
              {origin(file.control.origin, 'prepared')}
            </>
          ),
        },
        {
          key: 'people',
          label: x.say('inv.signatures.file.people'),
          value: (
            <>
              {x.say(
                file.people.count === 1
                  ? 'inv.signatures.file.people.one'
                  : 'inv.signatures.file.people.other',
                {
                  n: file.people.count,
                  signers: x.say(
                    file.people.signatories === 1
                      ? 'inv.signatures.file.signers.one'
                      : file.people.joint
                        ? 'inv.signatures.file.signers.joint'
                        : 'inv.signatures.file.signers.other',
                    { n: file.people.signatories },
                  ),
                },
              )}
              {/* Who entered the people (#721 point 25.3, v248 « Saisies par … »): the authors
                  of the documents their links were read from, else whoever entered the identity;
                  the register when its officers alone are the people. */}
              {file.people.origin &&
                origin(
                  file.people.origin.kind === 'document' && file.people.origin.names.length > 0
                    ? { ...file.people.origin, kind: 'person' }
                    : file.people.origin,
                  'fp',
                )}
            </>
          ),
        },
        {
          key: 'tax',
          label: x.say('inv.signatures.file.tax'),
          value: (
            <>
              {[
                file.tax.country ? country(file.tax.country) : null,
                file.tax.kind ? x.say(`inv.signatures.file.tax.${file.tax.kind}`) : null,
              ]
                .filter(Boolean)
                .join(sep)}
              {origin(file.tax.origin, 'prepared')}
            </>
          ),
        },
        ...(file.account.iban
          ? [
              {
                key: 'account',
                label: x.say('inv.signatures.file.account'),
                value: (
                  <>
                    {x.say('inv.signatures.file.iban', { iban: spaced(file.account.iban, 4) })}
                    {origin(file.account.origin, 'm')}
                  </>
                ),
              },
            ]
          : []),
      ]
    : null
  const summary = (
    <>
      <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-eng">
        <div className="iv-box__head">
          <h2 className="iv-box__title" id="h-eng">
            {x.say('inv.signatures.eng.title')}
          </h2>
        </div>
        <KeyValue
          items={[
            {
              key: 'fund',
              label: x.say('inv.signatures.eng.fund'),
              value: (
                <>
                  {fundName}
                  {startedByOnevest(lines) && (
                    <Mark icon="entity" text={x.say('inv.commitment.by_onevest')} />
                  )}
                </>
              ),
            },
            {
              key: 'entity',
              label: x.say('inv.signatures.eng.entity'),
              value: (
                <>
                  {entityName}
                  {vehicle?.chosenBy && vehicle.chosenAt && (
                    <Mark
                      icon="person"
                      text={x.say('inv.signatures.eng.entity.by', {
                        name: vehicle.chosenBy,
                        date: x.day(vehicle.chosenAt),
                      })}
                    />
                  )}
                </>
              ),
            },
            ...(sub.amount
              ? [
                  {
                    key: 'amount',
                    label: x.say('inv.signatures.eng.amount'),
                    value: (
                      <span className="iv-tnum">
                        {x.money(sub.amount, sub.currency)}
                        {/* 1vest's amount, confirmed by the team when INV-67 sent it unchanged
                            (« Indiqué par 1vest, confirmé par … », v269); a changed amount names
                            who entered it. */}
                        {amountView.kind === 'confirmed' ? (
                          <Mark
                            icon="entity"
                            text={
                              amountView.name
                                ? x.say('inv.commitment.by_onevest.confirmed', {
                                    name: amountView.name,
                                    date: x.day(amountView.at),
                                  })
                                : x.say('inv.commitment.by_onevest.confirmed.plain', {
                                    date: x.day(amountView.at),
                                  })
                            }
                          />
                        ) : amountView.kind === 'to_confirm' ? (
                          <Mark
                            icon="entity"
                            text={x.say('inv.commitment.by_onevest.to_confirm')}
                          />
                        ) : amountView.kind === 'changed' && amountView.name && amountView.at ? (
                          <Mark
                            icon="edit"
                            text={x.say('inv.commitment.amount.changed', {
                              name: amountView.name,
                              date: x.day(amountView.at),
                              amount: x.money(amountView.instead, sub.currency),
                            })}
                          />
                        ) : eng?.amountConfirmedBy ? (
                          <Mark
                            icon="person"
                            text={x.say('inv.signatures.eng.amount.by', {
                              name: eng.amountConfirmedBy.name,
                              date: x.day(eng.amountConfirmedBy.at),
                            })}
                          />
                        ) : null}
                      </span>
                    ),
                  },
                ]
              : []),
            // « Origine des fonds » (v269): the entity file's origins, by their labels, and who
            // entered them (#721 point 25.1); to a reader of them only.
            ...(funds && funds.origins.length > 0
              ? [
                  {
                    key: 'origin',
                    label: x.say('inv.signatures.eng.origin'),
                    value: (
                      <>
                        {names(
                          funds.origins.map((o, i) =>
                            i === 0
                              ? x.say(`inv.commitment.origin.${o}`)
                              : x.say(`inv.commitment.origin.${o}`).toLocaleLowerCase(x.l),
                          ),
                        )}
                        {funds.enteredBy && (
                          <Mark
                            icon="person"
                            text={x.say('inv.signatures.eng.origin.by', {
                              name: funds.enteredBy.name,
                              date: x.day(funds.enteredBy.at),
                            })}
                          />
                        )}
                      </>
                    ),
                  },
                ]
              : []),
            ...(eng?.categoryDecidedAt
              ? [
                  {
                    key: 'category',
                    label: x.say('inv.signatures.eng.category'),
                    value: x.say('inv.signatures.eng.category.value', {
                      date: x.day(eng.categoryDecidedAt),
                    }),
                  },
                ]
              : []),
          ]}
        />
        {state === 'locked' ? (
          <p className="iv-t-footnote inv-flat">
            <span className="iv-badge iv-badge--warning">
              {x.say('inv.signatures.eng.incomplete')}
            </span>{' '}
            {x.say(
              groupsAccepted === 1 || (x.l === 'fr' && groupsAccepted === 0)
                ? 'inv.signatures.eng.incomplete.count.one'
                : 'inv.signatures.eng.incomplete.count',
              { n: groupsAccepted },
            )}{' '}
            {commitmentHref && (
              <NextLink className="iv-link" href={commitmentHref}>
                {x.say('inv.signatures.locked.action')}
              </NextLink>
            )}
          </p>
        ) : (
          declarations && (
            <p className="iv-confirm__done">
              <Icon name="check-circle" />
              {declarations}
            </p>
          )
        )}
      </section>
      {(entity?.file?.approvedAt || summaryOfFile) && (
        <section className="iv-box inv-stack inv-gap12" aria-labelledby="h-dos">
          <div className="iv-box__head">
            <h2 className="iv-box__title" id="h-dos">
              {x.say('inv.signatures.file.title')}
            </h2>
            {approvedAt && (
              <span className="iv-badge iv-badge--success">
                {x.say('inv.signatures.file.approved', { date: x.day(approvedAt) })}
              </span>
            )}
          </div>
          {summaryOfFile && <KeyValue items={summaryOfFile} />}
          {fileHref && summaryOfFile && (
            <div className="iv-box__foot">
              <NextLink className="iv-link iv-t-footnote" href={fileHref}>
                {x.say('inv.signatures.file.all')}
              </NextLink>
            </div>
          )}
        </section>
      )}
    </>
  )

  // What phase 3 still lacks, for the locked state's banner (the commitment's own counts).
  const missing = tunnel.commitment?.missing ?? []
  const toOpen = missing.filter((m) => m.startsWith('opened:')).length
  const toAccept = missing.filter((m) => m.startsWith('declaration:')).length
  const what = [
    // Phase 3's own words for what it lacks first (INV-67's foot): the class, then the amount.
    missing.includes('share_class') ? x.say('inv.commitment.left.share_class') : null,
    missing.includes('amount') ? x.say('inv.commitment.left.amount') : null,
    // 1vest's amount to confirm (#721 point 26), as INV-67's foot says it.
    missing.includes('amount_confirmation') ? x.say('inv.commitment.left.confirm') : null,
    toOpen > 0
      ? toOpen === 1
        ? x.say('inv.commitment.left.docs.one')
        : x.say('inv.commitment.left.docs.other', { n: toOpen })
      : null,
    toAccept > 0
      ? toAccept === 1
        ? x.say('inv.signatures.locked.groups.one')
        : x.say('inv.signatures.locked.groups.other', { n: toAccept })
      : null,
  ].filter((w): w is string => w !== null)
  const form = signatories?.signedForm
  // The form signed on paper, received and filed by 1vest that day (#721 point 26.6).
  const updateBy = signatories?.suspended?.updateBy ?? null
  const deposited = signatories?.paper?.depositedAt
  const paperLine = deposited
    ? { paper: x.say('inv.signatures.paper', { date: x.day(deposited) }) }
    : {}
  const still: Still =
    state === 'locked'
      ? {
          locked: {
            title: x.say('inv.signatures.lead.locked'),
            body: x.say('inv.signatures.locked.body', {
              what: new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', {
                type: 'conjunction',
              }).format(what),
            }),
            action: {
              label: x.say('inv.signatures.locked.action'),
              href: commitmentHref ?? '/',
            },
          },
          note: x.say('inv.signatures.locked.note'),
        }
      : state === 'open' && refused
        ? {
            locked: {
              title: x.say('inv.signatures.refused.title'),
              body: [
                refused.at
                  ? x.say('inv.signatures.refused.body', {
                      entity: entityName,
                      date: x.day(refused.at),
                    })
                  : x.say('inv.signatures.refused.body.undated', { entity: entityName }),
                tunnel.contact
                  ? x.say('inv.signatures.refused.contact', { name: tunnel.contact.name })
                  : null,
                // To whoever prepares (D1 suite v23): what stays readable.
                tunnel.commitment?.preparer?.you ? x.say('inv.signatures.refused.preparer') : null,
              ]
                .filter(Boolean)
                .join(' '),
              tone: 'error',
            },
            ...paperLine,
          }
        : state === 'open' && restricted
          ? {
              locked: {
                title: x.say('inv.sign.suspended.title'),
                // Who updates the file (#721 point 26.5): the preparer named to another reader;
                // to the preparer, the way to the update once the entity's file has its screen.
                body: [
                  x.say('inv.signatures.restricted.body', { entity: entityName }),
                  updateBy && !updateBy.you
                    ? x.say('inv.signatures.restricted.by', { name: updateBy.name })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' '),
                tone: 'warning',
                ...(updateBy?.you && fileHref
                  ? {
                      action: {
                        label: x.say('inv.signatures.restricted.go'),
                        href: fileHref,
                        primary: true,
                      },
                    }
                  : {}),
              },
              ...paperLine,
            }
          : state === 'open'
            ? { note: x.say('inv.signatures.caption'), ...paperLine }
            : {
                ...paperLine,
                signed: form
                  ? {
                      title: x.say('inv.signatures.form.signed'),
                      meta:
                        form.pages === null
                          ? x.say('inv.signatures.form.meta.unpaged', {
                              date: x.day(form.signedAt),
                            })
                          : x.say('inv.signatures.form.meta', {
                              n: form.pages,
                              date: x.day(form.signedAt),
                            }),
                      documentId: form.documentId,
                    }
                  : undefined,
                ...(state === 'confirmed'
                  ? {
                      done: {
                        title: x.say('inv.signatures.done.title'),
                        body: x.say('inv.signatures.done.body', {
                          amount: sub.amount != null ? x.money(sub.amount, sub.currency) : '',
                          entity: entityName,
                        }),
                        action: {
                          label: x.say('inv.signatures.done.action'),
                          href: '/engagements',
                        },
                      },
                    }
                  : {}),
                note: x.say(
                  state === 'confirmed'
                    ? 'inv.signatures.confirmed.note'
                    : 'inv.signatures.waiting.note',
                ),
              }

  const shown: Still = {
    ...still,
    ...(signatories === null && state !== 'locked'
      ? { unavailable: x.say('inv.signatures.signers.unavailable') }
      : {}),
  }
  const docs: ToRead[] | null =
    readings?.map((r) => ({
      key: r.category,
      version: r.version,
      documentId: r.documentId,
      title: CATEGORY_TITLES.includes(r.category)
        ? x.say(`inv.doc.cat.${r.category}` as MessageKey)
        : r.title,
      pages: Math.max(1, r.pages),
      page: r.page ?? 0,
      read: r.readAt ? { date: x.day(r.readAt), time: x.hour(r.readAt) } : null,
      meta: r.pages === 1 ? x.say('inv.sign.meta.one') : x.say('inv.sign.meta', { n: r.pages }),
    })) ?? null
  const years = fund?.horizonYears
  const warning = years ? x.say('inv.sign.r7.locked', { years }) : x.say('inv.sign.r7.locked.term')

  // The line « qui doit agir », with the way to what the reader is asked here.
  const who = whoActsOf(tunnel, x)
  const e = tunnel.expected
  const since = signatories?.acceptance?.since
  const band =
    refused && state === 'open'
      ? { who: 'none' as const, children: x.say('inv.signatures.who.none') }
      : state === 'waiting' && since
        ? {
            who: 'onevest' as const,
            children: x.say('inv.signatures.who.waiting', { date: x.day(since) }),
          }
        : state === 'confirmed' && signatories?.acceptance?.confirmedAt
          ? {
              who: 'onevest' as const,
              children: x.say('inv.signatures.who.confirmed', {
                date: x.day(signatories.acceptance.confirmedAt),
              }),
            }
          : who && {
              ...who,
              ...(mine
                ? {
                    link: {
                      label: x.say(
                        asked?.toRead ? 'inv.signatures.who.read' : 'inv.signatures.who.sign',
                      ),
                      href: '#h-sign',
                    },
                  }
                : e.party === 'you' && e.phase === 'commitment' && commitmentHref
                  ? {
                      link: { label: x.say('inv.signatures.who.commitment'), href: commitmentHref },
                    }
                  : {}),
            }
  const contact = tunnel.contact
  return (
    <SignaturesStep
      phases={phasesOf(tunnel, x)}
      at={indexOf(state === 'waiting' || state === 'confirmed' ? 'acceptance' : 'signatures')}
      who={band}
      lead={lead}
      summary={summary}
      signers={signers}
      rule={rule}
      still={shown}
      signing={
        mine
          ? {
              docs,
              mask: '',
              read: recordReading.bind(null, id),
              request: requestCode.bind(null, id),
              sign: sign.bind(null, id),
              formHref: `/engagement/${id}/signatures/bulletin`,
              next: `/engagement/${id}/signatures`,
              texts: {
                title: x.say('inv.signatures.title'),
                signTitle: x.say('inv.signatures.sign.title'),
                warning,
                // D1 v269 writes one caption for every device: each signatory on their own.
                caption: onEachBiometric('inv.sign.caption', () => x.say('inv.signatures.caption')),
                captionApp: x.say('inv.signatures.caption'),
                // The session carries no address: the hint names the account's (`core` sends to it).
                hint: x.say('inv.signatures.hint'),
                sent: x.say('inv.sign.sent'),
                of: x.say('inv.sign.of'),
                unavailable: x.say('inv.sign.unavailable'),
                failed: x.say('inv.sign.failed'),
                code: {
                  invalid: x.say('inv.sign.code.invalid'),
                  expired: x.say('inv.sign.code.expired'),
                  attempts: x.say('inv.sign.code.attempts'),
                  short: x.say('inv.sign.code.short'),
                },
              },
              faceId: phone
                ? {
                    fund: x.say('inv.amount.fund.value', {
                      fund: fundName,
                      code: shareClass?.code ?? '',
                    }),
                    amount: (sub.amount ?? 0) / 100,
                    total: (sub.amount ?? 0) / 100,
                    note: x.say('inv.faceid.sign.binding'),
                    challenge: askChallenge.bind(null, { purpose: 'sign', subscriptionId: id }),
                    sign: signWithFaceId.bind(null, id),
                  }
                : undefined,
            }
          : null
      }
      contact={
        contact
          ? {
              name: contact.name,
              role: contact.position || x.say('inv.group.contact.role'),
              email: contact.email,
              phone: contact.phone ?? '',
              tel: contact.phone ? `+33${contact.phone.replace(/\D/g, '').slice(1)}` : '',
            }
          : undefined
      }
      saved={savedAt(sub, x)}
      texts={{
        title: x.say('inv.signatures.title'),
        signTitle: x.say('inv.signatures.sign.title'),
        helpTitle: x.say('inv.vehicle.help.title'),
        helpBody: x.say('inv.vehicle.help.body'),
        risk: x.say('inv.risk'),
        later: x.say('inv.journey.later'),
        mobile: x.say('inv.journey.mobile'),
        handoverTitle: x.say('inv.journey.handover.title'),
        handoverBody: x.say('inv.journey.handover.body'),
        close: x.say('inv.close'),
      }}
      locale={x.l}
    />
  )
}
