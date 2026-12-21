import type { MessageKey } from '@1vest/i18n'
import { COUNTRIES } from '@1vest/places'
import { notFound, redirect } from 'next/navigation'
import { oneLine } from '@/lib/invitation'
import { sayer } from '@/lib/text'
import {
  ENTITY_KINDS,
  indexOf,
  phasePath,
  phasesOf,
  readTunnel,
  readVehicle,
  type VehicleEntity,
  whoActsOf,
} from '@/lib/tunnel'
import { aifUnconfirmed, cardOf, fundLineOf, lostBody } from '@/lib/vehicle'
import { VehicleStep } from './vehicle-step'

/** « 900 000 017 »: a SIREN by threes, as the frame prints it. */
const spaced = (number: string) => number.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 ')
/** « SAS »: the short form D1 prints of a form the register names in full, by its key. */
const SHORT_FORMS: Record<string, MessageKey> = {
  'Société par actions simplifiée': 'inv.vehicle.form.sas',
}
/** The officers' roles the portal words; another is written by the name alone. */
const ROLES = new Set(['president', 'chief_executive', 'manager'])

/**
 * INV-60 « Entité qui souscrit » (investor PRD 10, D1 v236 `Vehicule`, v271 `VehiculeEtats` and
 * `VehiculeLecture`): phase 1 of an institutional subscription. The group's entities 1vest
 * knows, each with its file's state; for the one chosen, what the public register (or its file)
 * holds of it and the kind of entity, proposed from the register and confirmed by the reader,
 * which sets the file's requirements (10.2). Three ways to read it: the reader chooses; the
 * vehicle is chosen (« Choix enregistré à 09:52 », nothing to change); or a colleague chooses and
 * the reader follows (« En lecture »). Anyone else goes home.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const [tunnel, vehicle] = await Promise.all([readTunnel(id), readVehicle(id)])
  if (!tunnel || !vehicle) notFound()
  const expected = tunnel.expected
  const choosers =
    expected.party === 'colleague' && expected.phase === 'vehicle' ? expected.names : []
  const mode = vehicle.choosing
    ? 'choose'
    : vehicle.chosen
      ? 'chosen'
      : choosers.length > 0 && vehicle.entities.length > 0
        ? 'read'
        : null
  if (!mode) redirect('/')
  const x = await sayer()
  const regions = x.l === 'en' ? new Intl.DisplayNames(['en-GB'], { type: 'region' }) : null
  const form = (e: VehicleEntity) => {
    const short = e.legalForm ? SHORT_FORMS[e.legalForm] : undefined
    return short ? x.say(short) : e.legalForm
  }
  const entities = vehicle.entities.map((e) => {
    const card = cardOf(e.file, e.withheld, x)
    // The list asks the kind of a file to put together only (D1 v271 `VehiculeEtats`).
    const asked = e.open && (!e.file || e.file.status === 'draft' || !e.kind)
    return {
      holderId: e.holderId,
      name: e.name,
      line: [
        form(e),
        e.registration
          ? e.registration.siren
            ? x.say('inv.group.entity.siren', { number: spaced(e.registration.number) })
            : e.registration.number
          : null,
        e.address?.city,
      ]
        .filter(Boolean)
        .join(' · '),
      ...card,
      facts: [
        e.registeredOn && form(e)
          ? {
              key: 'registration',
              label: x.say('inv.vehicle.registration'),
              value: x.say('inv.vehicle.registered', {
                form: form(e) as string,
                date: x.day(e.registeredOn),
              }),
            }
          : null,
        e.address?.line1
          ? {
              key: 'seat',
              label: x.say('inv.vehicle.seat'),
              value: [
                e.address.line1,
                [e.address.postalCode, e.address.city].filter(Boolean).join(' '),
              ]
                .filter(Boolean)
                .join(', '),
            }
          : null,
        e.officers.length > 0
          ? {
              key: 'officers',
              label: x.say('inv.vehicle.officers'),
              value: e.officers
                .map((o) => {
                  if (!ROLES.has(o.role)) return o.name
                  const role = `inv.vehicle.role.${o.role}.${o.civility === 'Mme' ? 'f' : 'm'}`
                  return x.say('inv.vehicle.officer', {
                    name: o.name,
                    role: x.say(role as MessageKey),
                  })
                })
                .join('. '),
            }
          : null,
      ].filter((f): f is { key: string; label: string; value: string } => f !== null),
      // The kind its file declares, else the register's proposal, confirmed by the reader.
      kind: e.kind ?? e.proposed.kind,
      asked,
      // Any other file the reader sees: what the step shows is the file's.
      // Facts from the file: one beyond a draft, not asked again (a draft read by who cannot fill
      // it keeps the register's mark).
      fromFile: Boolean(e.file) && e.file?.status !== 'draft' && !asked,
      declared: e.kind,
      // A file approved: the kind it confirmed, and when (D1 v271 `VehiculeEtats`).
      confirmed:
        !e.open && e.kind && e.file?.approvedAt && !aifUnconfirmed(e)
          ? x.say('inv.vehicle.kind.confirmed', { date: x.day(e.file.approvedAt) })
          : null,
      fundType: e.kind === 'investment_fund' ? (e.fundType ?? null) : null,
      // A fund's type on the kind's line; an AIF declared, until 1vest checks it (D1 v278).
      fundLine: fundLineOf(e, x),
      proposed: e.kind
        ? null
        : e.proposed.from
          ? x.say(`inv.vehicle.proposed.${e.proposed.from}`)
          : null,
    }
  })
  const who = whoActsOf(tunnel, x)
  const names = new Intl.ListFormat(x.l === 'en' ? 'en-GB' : 'fr-FR', { type: 'conjunction' })
  const contact = tunnel.contact
  return (
    <VehicleStep
      key={vehicle.chosen ?? mode}
      id={id}
      mode={mode}
      // The band as drawn: who acts and what, no date on the step itself (`VehiculeLecture`).
      who={who && { who: who.who, children: who.children }}
      phases={phasesOf(tunnel, x)}
      at={indexOf('vehicle')}
      entities={entities}
      chosen={vehicle.chosen}
      kinds={ENTITY_KINDS.map((k) => ({ value: k, label: x.say(`inv.vehicle.kind.${k}`) }))}
      funds={(['aif', 'ucits', 'other'] as const).map((f) => ({
        value: f,
        label: x.say(`inv.vehicle.fund.${f}`),
        description: x.say(`inv.vehicle.fund.${f}.help`),
      }))}
      // After the choice, the entity's file (phase 2) once it has a screen; until then the
      // commitment, which `core` opens beside it, never the home (INV-61 is not built yet).
      next={phasePath(id, 'entity_file') ?? phasePath(id, 'commitment') ?? '/'}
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
      texts={{
        title: x.say('inv.tunnel.phase.vehicle'),
        legend: x.say('inv.vehicle.legend'),
        legendHelp:
          mode === 'read'
            ? x.say(choosers.length > 1 ? 'inv.vehicle.read.help.many' : 'inv.vehicle.read.help', {
                name: names.format(choosers.map(oneLine)),
              })
            : x.say('inv.vehicle.legend.help'),
        read: x.say('inv.vehicle.read'),
        saved:
          mode === 'chosen' && vehicle.chosenAt
            ? x.say('inv.vehicle.saved', { time: x.hour(vehicle.chosenAt) })
            : '',
        fromFile: x.say('inv.vehicle.kind.from_file'),
        takenTitle: x.say('inv.vehicle.taken.title'),
        takenSee: x.say('inv.vehicle.taken.see'),
        lostTitle: x.say('inv.vehicle.lost.title'),
        lostBody: lostBody(tunnel.administrators, x.say),
        home: x.say('inv.vehicle.lost.home'),
        registry: x.say('inv.vehicle.registry'),
        kind: x.say('inv.vehicle.kind'),
        note: x.say('inv.vehicle.kind.note'),
        specialTitle: x.say('inv.vehicle.special.title'),
        specialBody: x.say('inv.vehicle.special.body'),
        helpTitle: x.say('inv.vehicle.help.title'),
        helpBody: x.say('inv.vehicle.help.body'),
        failed: x.say('inv.vehicle.failed'),
        risk: x.say('inv.risk'),
        later: x.say('inv.journey.later'),
        mobile: x.say('inv.journey.mobile'),
        next: x.say('inv.journey.next'),
        handoverTitle: x.say('inv.journey.handover.title'),
        handoverBody: x.say('inv.journey.handover.body'),
        close: x.say('inv.close'),
        fundLegend: x.say('inv.vehicle.fund'),
        fundHelp: x.say('inv.vehicle.fund.help'),
      }}
      locale={x.l}
      adding={mode === 'choose' && Boolean(vehicle.adding)}
      // A French company is searched in the register, never typed: France is not offered.
      countries={COUNTRIES.filter((c) => c.iso2 !== 'FR')
        .map((c) => ({ value: c.iso2, label: (regions?.of(c.iso2) ?? c.name) as string }))
        .sort((a, b) => a.label.localeCompare(b.label, x.l))}
      other={{ label: x.say('inv.vehicle.other'), description: x.say('inv.vehicle.other.desc') }}
      searchTexts={{
        label: x.say('inv.vehicle.search.label'),
        button: x.say('inv.vehicle.search.button'),
        results: x.say('inv.vehicle.search.results'),
        demo: x.say('inv.vehicle.search.demo'),
        real: x.say('inv.vehicle.search.real'),
        realLegend: x.say('inv.vehicle.search.real.legend'),
        realBadge: x.say('inv.vehicle.search.real.badge'),
        realMeta: x.say('inv.vehicle.search.real.meta'),
        all: x.say('inv.vehicle.search.all'),
        notListed: x.say('inv.vehicle.search.not_listed'),
        foreignOpen: x.say('inv.vehicle.foreign.open'),
        foreignTitle: x.say('inv.vehicle.foreign.title'),
        foreignBack: x.say('inv.vehicle.foreign.back'),
        foreignLead: x.say('inv.vehicle.foreign.lead'),
        country: x.say('inv.vehicle.foreign.country'),
        countryHelp: x.say('inv.vehicle.foreign.country.help'),
        number: x.say('inv.vehicle.foreign.number'),
        numberHelp: x.say('inv.vehicle.foreign.number.help'),
        numberFrench: x.say('inv.vehicle.foreign.number.french'),
        name: x.say('inv.vehicle.foreign.name'),
        form: x.say('inv.vehicle.foreign.form'),
        kind: x.say('inv.vehicle.kind'),
        kindHelp: x.say('inv.vehicle.foreign.kind.help'),
        foreignNote: x.say('inv.vehicle.foreign.note'),
        capped: x.say('inv.vehicle.search.capped'),
        cappedTitle: x.say('inv.vehicle.search.capped.title'),
        failed: x.say('inv.vehicle.search.failed'),
        inGroupBadge: x.say('inv.vehicle.search.in_group.badge'),
        inGroupMeta: x.say('inv.vehicle.search.in_group.meta'),
      }}
    />
  )
}
