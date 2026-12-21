import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  Button,
  ContactCard,
  DemoTag,
  Dialog,
  EventGroup,
  EventList,
  EventRow,
  IconButton,
  MonthCalendar,
  type MonthEvent,
  NextEvents,
  PaymentCard,
  PaymentStatus,
  PerformanceFigure,
  type PerfView,
  VideoBlock,
} from '../../src'
import { entities, eur, funds, iban, people } from '../data'
import type { Section } from '../types'

// The life of a fund (D0 v46): its dates, the figures of a holding, its video, the 1vest
// contact of a group, the direct debit and the payments a holder receives. People, entities and
// amounts are invented; the dates on published funds follow D0's rule of coherence: a fund paid in
// full at subscription (an FCPR or FCPI of retail investors) has neither capital call nor meeting;
// a call by tranches and a meeting are on a committed fund of an LP; a distribution is on a fund
// in pre-liquidation; the open-ended fund shows the centralisation of its redemptions.

const ci2018 = 'Cap Innovation 2018'
const qp2020 = 'Qorval Patrimoine 2020'
const growth4 = '1vest Scale-up Fund IV'
const debt8 = '1vest Direct Lending VIII'
const planetary = '1vest Climate Transition Fund'

function Calendar({ locale }: { locale: Locale }) {
  const agenda = (what: string) => (
    <IconButton icon="calendar" label={`Ajouter à mon agenda : ${what}`} />
  )
  return (
    <div className="iv-vstack">
      <EventList label="Échéances à venir">
        <EventGroup title="Décembre 2026" />
        <EventRow
          date="2026-12-18"
          kind="Distribution"
          subject={ci2018}
          status={{ tone: 'info', label: 'À recevoir' }}
          amount={eur(1840, locale)}
          demo
          href="#event-oi"
          action={agenda('distribution du 18 décembre 2026')}
          locale={locale}
        />
        <EventRow
          date="2026-12-22"
          kind="Distribution"
          subject={qp2020}
          status={{ tone: 'neutral', label: 'Annoncée' }}
          toConfirm
          demo
          href="#event-ip"
          locale={locale}
        />
        <EventRow
          date="2026-12-31"
          kind="Rachat : centralisation"
          subject={funds.vce3}
          status={{ tone: 'neutral', label: 'Demande reçue' }}
          amount="12,5 parts"
          toConfirm
          href="#event-vce"
          action={agenda('centralisation du 31 décembre 2026')}
          locale={locale}
        />
        <EventGroup title="Janvier 2027" />
        <EventRow
          date="2027-01-31"
          kind="Mise à jour de votre dossier"
          subject="Pièce d’identité à renouveler"
          status={{ tone: 'warning', label: 'À faire' }}
          href="#file"
          locale={locale}
        />
      </EventList>
      <EventList label="Échéances passées">
        <EventGroup title="Passées" />
        <EventRow
          date="2026-10-29"
          kind="Rachat : centralisation"
          subject={funds.vce3}
          reason="Annulée par vous le 21/10/2026."
          status={{ tone: 'neutral', label: 'Demande annulée' }}
          amount="8 parts"
          off
          href="#event-vce-off"
          locale={locale}
        />
        <EventRow
          date="2026-10-20"
          kind="Distribution"
          subject={ci2018}
          status={{ tone: 'success', label: 'Reçu' }}
          amount={eur(920, locale)}
          href="#event-oi-past"
          locale={locale}
        />
        <EventRow
          date="2026-10-02"
          kind="Distribution"
          subject={qp2020}
          reason="Annulée le 28/09/2026 : opération reportée par le fonds."
          status={{ tone: 'neutral', label: 'Annulée' }}
          toConfirm
          off
          demo
          href="#event-ip-off"
          locale={locale}
        />
      </EventList>
    </div>
  )
}

function Group({ locale }: { locale: Locale }) {
  return (
    <EventList label="Échéances du groupe">
      <EventGroup title="Décembre 2026" />
      <EventRow
        date="2026-12-03"
        kind="Appel de fonds, tranche 3"
        before={entities.ormelune}
        subject={growth4}
        status={{ tone: 'warning', label: 'À payer' }}
        amount={eur(250_000, locale)}
        detail="Par virement"
        demo
        href="#call"
        locale={locale}
      />
      <EventRow
        date="2027-01-14"
        kind="Assemblée"
        before={entities.ormelune}
        subject={growth4}
        status={{ tone: 'neutral', label: 'Annoncée' }}
        demo
        href="#meeting"
        locale={locale}
      />
    </EventList>
  )
}

function Firm({ locale }: { locale: Locale }) {
  return (
    <EventList label="Agenda du cabinet">
      <EventGroup
        title="Semaine du 14 décembre 2026"
        totals={[
          { label: 'À recevoir', value: eur(1840, locale) },
          { label: 'À verser', value: eur(40_000, locale) },
        ]}
      />
      <EventRow
        date="2026-12-15"
        kind="Appel de fonds, tranche 2"
        before={people.lp}
        subject={debt8}
        status={{ tone: 'warning', label: 'À payer' }}
        amount={eur(40_000, locale)}
        detail="Par virement"
        demo
        href="#firm-call"
        locale={locale}
      />
      <EventRow
        date="2026-12-18"
        kind="Distribution"
        before={people.client}
        subject={ci2018}
        status={{ tone: 'info', label: 'À recevoir' }}
        amount={eur(1840, locale)}
        demo
        href="#firm-dist"
        action={
          <Button variant="secondary" size="sm">
            {'Fonds ouverts pour ce montant'}
          </Button>
        }
        locale={locale}
      />
      <EventGroup
        title="Semaine du 21 décembre 2026"
        totals={[
          { label: 'À recevoir', value: eur(0, locale) },
          { label: 'À verser', value: eur(0, locale) },
          { label: 'Hors totaux', value: '1 montant à confirmer' },
        ]}
      />
      <EventRow
        date="2026-12-22"
        kind="Distribution"
        before={people.client}
        subject={qp2020}
        status={{ tone: 'neutral', label: 'Annoncée' }}
        toConfirm
        demo
        href="#firm-tbc"
        locale={locale}
      />
    </EventList>
  )
}

const next = (locale: Locale) => [
  {
    id: 'a',
    date: '2026-12-18',
    kind: 'Distribution',
    subject: ci2018,
    status: { tone: 'info' as const, label: 'À recevoir' },
    amount: eur(1840, locale),
    demo: true,
    href: '#n1',
  },
  {
    id: 'b',
    date: '2026-12-22',
    kind: 'Distribution',
    subject: qp2020,
    status: { tone: 'neutral' as const, label: 'Annoncée' },
    toConfirm: true,
    demo: true,
    href: '#n2',
  },
  {
    id: 'c',
    date: '2026-12-31',
    kind: 'Rachat : centralisation',
    subject: funds.vce3,
    status: { tone: 'neutral' as const, label: 'Demande reçue' },
    amount: '12,5 parts',
    toConfirm: true,
    href: '#n3',
  },
  {
    id: 'd',
    date: '2027-01-31',
    kind: 'Mise à jour de votre dossier',
    subject: 'Pièce d’identité à renouveler',
    status: { tone: 'warning' as const, label: 'À faire' },
    href: '#n4',
  },
]

/** The « Mois » view of the calendar (D0 v50 and v51): December 2026, a day with four dates, an
 * empty February that leads to 12 March. The dates the seed invents carry their mention in the
 * rows. */
const monthEvents: Record<string, MonthEvent[]> = {
  '2026-12': [
    {
      id: 'call',
      date: '2026-12-15',
      kind: 'Appel de fonds, tranche 3',
      short: 'Appel de fonds',
      subject: '1vest Direct Lending VIII',
      status: { tone: 'warning', label: 'À payer' },
      amount: '120 000,00 €',
      demo: true,
      href: '#call',
    },
    {
      id: 'meeting',
      date: '2026-12-15',
      kind: 'Assemblée',
      subject: '1vest Scale-up Fund IV',
      status: { tone: 'neutral', label: 'Annoncée' },
      demo: true,
      href: '#meeting',
    },
    {
      id: 'd1',
      date: '2026-12-15',
      kind: 'Distribution',
      subject: '1vest Scale-up Fund IV',
      status: { tone: 'info', label: 'À recevoir' },
      amount: '4 200,00 €',
      demo: true,
      href: '#d1',
    },
    {
      id: 'd2',
      date: '2026-12-15',
      kind: 'Distribution',
      subject: '1vest Direct Lending VIII',
      status: { tone: 'neutral', label: 'Annoncée' },
      toConfirm: true,
      demo: true,
      href: '#d2',
    },
    {
      id: 'oi',
      date: '2026-12-18',
      kind: 'Distribution',
      subject: 'Cap Innovation 2018',
      status: { tone: 'info', label: 'À recevoir' },
      amount: '1 840,00 €',
      demo: true,
      href: '#oi',
    },
    {
      id: 'red',
      date: '2026-12-31',
      kind: 'Rachat : centralisation',
      short: 'Rachat',
      subject: funds.vce3,
      status: { tone: 'neutral', label: 'Demande reçue' },
      amount: '12,5 parts',
      toConfirm: true,
      href: '#red',
    },
  ],
  '2027-03': [
    {
      id: 'call4',
      date: '2027-03-12',
      kind: 'Appel de fonds, tranche 4',
      short: 'Appel de fonds',
      subject: '1vest Direct Lending VIII',
      status: { tone: 'neutral', label: 'Annoncé' },
      amount: '120 000,00 €',
      demo: true,
      href: '#call4',
    },
  ],
}

function Month({ locale }: { locale: Locale }) {
  const [month, setMonth] = useState('2026-12')
  return (
    <MonthCalendar
      month={month}
      today="2026-11-27"
      events={monthEvents[month] ?? []}
      next={month < '2026-12' ? '2026-12-15' : month < '2027-03' ? '2027-03-12' : undefined}
      onMonth={setMonth}
      locale={locale}
    />
  )
}

// D0 v107 (#488): the adviser's side, one entry per day, kind and fund that counts its clients,
// the month's line under the head, the end text; the same at 390 px.
const adviserRow = (id: string, date: string, client: string, amount: string) => ({
  id,
  date,
  kind: 'Distribution',
  subject: `${client} · Cap Innovation 2018`,
  status: { tone: 'info' as const, label: 'À recevoir' },
  amount,
  demo: true,
  href: `#${id}`,
})
const adviserRows = [
  adviserRow('cv', '2026-12-15', 'Camille Vasseur', '3 700,00 €'),
  adviserRow('lb', '2026-12-15', 'Léonie Barthès', '2 400,00 €'),
  adviserRow('hc', '2026-12-18', 'Hugo Castagné', '1 550,00 €'),
]
const adviserEntries = [
  {
    id: 'oi-15',
    date: '2026-12-15',
    kind: 'Distribution',
    subject: 'Cap Innovation 2018',
    status: { tone: 'info' as const, label: 'À recevoir' },
    amount: '6 100,00 €',
    count: 2,
    holders: ['cv', 'lb'],
    clients: '2 clients : Camille Vasseur 3 700,00 €, Léonie Barthès 2 400,00 €',
  },
  {
    id: 'oi-18',
    date: '2026-12-18',
    kind: 'Distribution',
    subject: 'Cap Innovation 2018',
    status: { tone: 'info' as const, label: 'À recevoir' },
    amount: '1 550,00 €',
    href: '#hc',
    count: 1,
    holders: ['hc'],
    clients: '1 client : Hugo Castagné 1 550,00 €',
  },
]

function AdviserMonth({ locale }: { locale: Locale }) {
  const calendar = (
    <MonthCalendar
      month="2026-12"
      today="2026-11-27"
      events={adviserRows}
      entries={adviserEntries}
      summary="En décembre 2026 : 7 650,00 € à recevoir · 0,00 € à verser"
      end="Aucune autre échéance annoncée pour vos clients d’ici au 28/02/2027."
      onMonth={() => {}}
      locale={locale}
    />
  )
  return (
    <div className="iv-vstack">
      {calendar}
      <div style={{ maxWidth: 390 }}>{calendar}</div>
    </div>
  )
}

function Next({ locale }: { locale: Locale }) {
  return (
    <div className="iv-vstack">
      <NextEvents events={next(locale)} calendarHref="#calendar" locale={locale} />
      <div style={{ maxWidth: 320 }}>
        <NextEvents events={next(locale)} calendarHref="#calendar" locale={locale} />
      </div>
      <NextEvents
        events={next(locale).slice(0, 2)}
        calendarHref="#agenda"
        totals={[
          { label: 'Cette semaine, à recevoir', value: eur(1840, locale) },
          { label: 'à verser', value: eur(40_000, locale) },
        ]}
        locale={locale}
      />
      <div style={{ maxWidth: 320 }}>
        <NextEvents events={[]} calendarHref="#calendar" locale={locale} />
      </div>
      <p>
        {'Détail d’une échéance : Distribution du 18/12/2026 '}
        <DemoTag locale={locale} />
      </p>
    </div>
  )
}

// The example of the foundations (4.4): 100,000 € paid in, 30,000 € received, units worth
// 105,000 €. DPI 0.30x, RVPI 1.05x, TVPI 1.35x. The rates are invented.
const example = {
  value: 105_000,
  paid: 100_000,
  distributed: 30_000,
  gain: 35_000,
  dpi: 0.3,
  rvpi: 1.05,
  multiple: 1.35,
}

const row = (
  name: string,
  values: [number, number, number, number, number, number, number, number],
  irr: number | 'too-recent',
  entity?: boolean,
) => ({
  name,
  entity,
  committed: values[0],
  called: values[1],
  uncalled: values[2],
  distributed: values[3],
  residual: values[4],
  dpi: values[5],
  rvpi: values[6],
  tvpi: values[7],
  irr: irr === 'too-recent' ? ('too-recent' as const) : { value: irr },
})

function Figures({ locale }: { locale: Locale }) {
  const [view, setView] = useState<PerfView>('simple')
  return (
    <div className="iv-vstack">
      <PerformanceFigure
        title="Vos chiffres"
        view={view}
        onView={setView}
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 9.4 } }}
        onLexicon={() => undefined}
        locale={locale}
      />
      <PerformanceFigure
        title="Vos chiffres"
        view="simple"
        columns={3}
        level={2}
        navDate="30/09/2026"
        figures={{
          value: 15_800,
          paid: 20_000,
          distributed: 0,
          gain: -4200,
          dpi: 0,
          rvpi: 0.79,
          multiple: 0.79,
          rate: 'too-recent',
        }}
        locale={locale}
      />
      <PerformanceFigure
        title="Vos chiffres"
        view="simple"
        views={['simple']}
        navDate="30/09/2026"
        figures={{ ...example, rate: { value: 7.8, final: true } }}
        locale={locale}
      />
    </div>
  )
}

function Complete({ locale }: { locale: Locale }) {
  const [view, setView] = useState<PerfView>('complete')
  return (
    <PerformanceFigure
      title="Chiffres du groupe"
      view={view}
      views={['simple', 'detailed', 'complete']}
      onView={setView}
      navDate="30/09/2026"
      figures={{ ...example, rate: { value: 9.6 } }}
      table={{
        rows: [
          row(
            entities.ormelune,
            [7_000_000, 4_600_000, 2_400_000, 770_000, 4_740_000, 0.17, 1.03, 1.2],
            9.6,
            true,
          ),
          row(
            growth4,
            [5_000_000, 3_000_000, 2_000_000, 450_000, 3_300_000, 0.15, 1.1, 1.25],
            11.2,
          ),
          row(debt8, [2_000_000, 1_600_000, 400_000, 320_000, 1_440_000, 0.2, 0.9, 1.1], 6.1),
          row(
            entities.vie,
            [3_000_000, 900_000, 2_100_000, 0, 855_000, 0, 0.95, 0.95],
            'too-recent',
            true,
          ),
          row(planetary, [3_000_000, 900_000, 2_100_000, 0, 855_000, 0, 0.95, 0.95], 'too-recent'),
        ],
        total: row(
          '',
          [10_000_000, 5_500_000, 4_500_000, 770_000, 5_595_000, 0.14, 1.02, 1.16],
          8.9,
        ),
      }}
      onExport={() => undefined}
      locale={locale}
    />
  )
}

// A poster of ours, drawn here as the sheet's example: the ink ground, two bronze circles,
// « Présentation du fonds » and the fund's name.
const poster = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720"><rect width="1280" height="720" fill="#23282f"/><circle cx="1110" cy="0" r="372" fill="none" stroke="#dcbd96" stroke-width="4" opacity=".55"/><circle cx="830" cy="-120" r="372" fill="none" stroke="#dcbd96" stroke-width="4" opacity=".25"/></svg>`,
)}`

// The host's player, stood in for: the gallery loads nothing from a host.
const player = `data:text/html;charset=utf-8,${encodeURIComponent(
  '<body style="margin:0;display:grid;place-items:center;height:100vh;background:#000;color:#fff;font:15px sans-serif">Ici, le lecteur de l’hébergeur (aperçu)</body>',
)}`

function Video({ locale }: { locale: Locale }) {
  return (
    <div className="iv-vstack">
      <VideoBlock
        title={funds.vce3}
        poster={poster}
        src={player}
        hostHref="https://host.example/"
        demo
        locale={locale}
      />
      <VideoBlock
        title={`${funds.vce3} (échec du lecteur)`}
        poster={poster}
        src="data:text/html,"
        hostHref="https://host.example/"
        timeout={1}
        locale={locale}
      />
      <VideoBlock title="1vest Founders Club 3" poster={poster} locale={locale} />
      <section className="iv-box">
        <VideoBlock
          title={funds.vce3}
          poster={poster}
          src={player}
          hostHref="https://host.example/"
          locale={locale}
        />
      </section>
    </div>
  )
}

const contact = {
  name: people.sales,
  role: 'Relations investisseurs',
  email: 'g.aubertin-lesueur@1vest.example',
  phone: '01 00 00 00 17',
  tel: '+33100000017',
}

function Contact({ locale }: { locale: Locale }) {
  return (
    <div className="iv-vstack">
      <ContactCard contact={contact} locale={locale} />
      <div className="iv-box" style={{ maxWidth: 360 }}>
        <h3 className="iv-t-headline" style={{ margin: '0 0 8px' }}>
          {'Besoin d’aide ?'}
        </h3>
        <p style={{ margin: '0 0 16px', color: 'var(--text-muted)' }}>
          {'Une question sur cette souscription ? Votre contact chez 1vest vous répond.'}
        </p>
        <ContactCard contact={contact} plain level={4} locale={locale} />
      </div>
      <ContactCard locale={locale} />
    </div>
  )
}

const debited = 'FR76 •••• •••• •••• •••• •••• 042 (fictif)'
const holder = `Compte au nom de ${people.client}`

function Debit({ locale }: { locale: Locale }) {
  const [confirm, setConfirm] = useState(false)
  const mandate = [
    { label: 'Mandat de prélèvement', value: 'MNDT-2026-00042 (fictif)' },
    { label: 'Compte prélevé', value: debited, note: holder },
    { label: 'Date du prélèvement', value: '03/12/2026' },
    { label: 'Fonds comptés comme reçus', value: 'À partir du 10/12/2026' },
  ]
  return (
    <div className="iv-vstack">
      <PaymentCard
        id="gallery-debit"
        title="Règlement par prélèvement"
        status={{ tone: 'info', label: 'Attendu' }}
        amount={eur(20_000, locale)}
        rows={mandate}
        steps={[
          {
            label: 'Prélèvement prévu le 03/12/2026',
            detail: 'Vous n’avez rien à faire : la somme sera prélevée sur votre compte.',
            state: 'current',
          },
          {
            label: 'Prélevé, en cours de confirmation',
            detail: 'Votre banque peut encore renvoyer le prélèvement pendant cinq jours ouvrés.',
            state: 'todo',
          },
          {
            label: 'Reçu',
            detail: 'Les fonds comptent comme reçus à partir du 10/12/2026.',
            state: 'todo',
          },
        ]}
        onSwitch={() => setConfirm(true)}
        locale={locale}
      />
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Régler par virement ?"
        role="alertdialog"
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {'Garder le prélèvement'}
            </Button>
            <Button onClick={() => setConfirm(false)}>{'Régler par virement'}</Button>
          </>
        }
        locale={locale}
      >
        <p>
          {
            'Le prélèvement prévu le 03/12/2026 sera annulé, et les instructions de virement prendront sa place. Vous ne pourrez plus revenir au prélèvement pour cette souscription.'
          }
        </p>
      </Dialog>
      <PaymentCard
        id="gallery-debit-done"
        title="Règlement par prélèvement"
        status={{ tone: 'info', label: 'Prélevé' }}
        amount={eur(20_000, locale)}
        rows={mandate}
        steps={[
          { label: 'Prélevé le 03/12/2026', state: 'done' },
          {
            label: 'Prélevé, en cours de confirmation',
            detail: 'Votre banque peut encore renvoyer le prélèvement pendant cinq jours ouvrés.',
            state: 'current',
          },
          {
            label: 'Reçu',
            detail: 'Les fonds comptent comme reçus à partir du 10/12/2026.',
            state: 'todo',
          },
        ]}
        locale={locale}
      />
      <PaymentCard
        id="gallery-debit-back"
        title="Règlement par virement"
        status={{ tone: 'error', label: 'Prélèvement rejeté' }}
        notice={
          <PaymentStatus state="error" title="Votre banque a renvoyé le prélèvement du 03/12/2026">
            {
              'Le fonds n’a pas reçu la somme. Pour garder votre souscription, réglez par virement, avec les instructions ci-dessous.'
            }
          </PaymentStatus>
        }
        amount={eur(20_000, locale)}
        rows={[
          { label: 'Bénéficiaire', value: funds.vce3 },
          {
            label: 'IBAN (fictif)',
            value: iban,
            copyLabel: 'Copier l’IBAN',
            copyValue: iban.replace(/ /g, ''),
          },
          { label: 'BIC (fictif)', value: 'DEMOFRPPXXX' },
          {
            label: 'Référence à indiquer',
            value: 'SOUS-2026-00042',
            copyLabel: 'Copier la référence',
          },
        ]}
        onDownloadRib={() => undefined}
        state={
          <PaymentStatus state="expected" title="Attendu">
            {
              'Nous n’avons pas encore reçu votre virement. Un virement met en général un à deux jours ouvrés.'
            }
          </PaymentStatus>
        }
        locale={locale}
      />
    </div>
  )
}

function Received({ locale }: { locale: Locale }) {
  return (
    <div className="iv-vstack">
      <PaymentCard
        id="gallery-dist"
        title="Paiement de la distribution"
        status={{ tone: 'info', label: 'À recevoir' }}
        amount={eur(1840, locale)}
        rows={[
          { label: 'Compte crédité', value: debited, note: holder },
          { label: 'Date de paiement', value: '18/12/2026' },
        ]}
        state={
          <PaymentStatus state="expected" title="À recevoir le 18/12/2026">
            {'Le fonds vous verse cette somme par virement. Vous n’avez rien à faire.'}
          </PaymentStatus>
        }
        locale={locale}
      />
      <PaymentCard
        id="gallery-redemption"
        title="Paiement du rachat"
        status={{ tone: 'neutral', label: 'Demande reçue' }}
        amount={eur(1307.75, locale)}
        estimate
        note="12,5 parts à 104,62 €, valeur de la part au 19/11/2026. Le montant sera fixé avec la valeur du 31/12/2026."
        rows={[
          { label: 'Compte crédité', value: debited, note: holder },
          {
            label: 'Date de paiement',
            value: 'Dans les dix jours ouvrés qui suivent le 31/12/2026',
          },
        ]}
        state={
          <PaymentStatus state="expected" title="En attente de la valeur de la part">
            {'Le fonds vous versera cette somme par virement, une fois le rachat exécuté.'}
          </PaymentStatus>
        }
        locale={locale}
      />
    </div>
  )
}

export const lifeSections: Section[] = [
  {
    id: 'fund-life',
    title: 'The life of a fund (D0 v46)',
    specimens: [
      {
        name: 'EventList by month: coming dates, past dates, « Ajouter à mon agenda »',
        covers: ['EventList', 'EventGroup', 'EventRow'],
        Demo: Calendar,
      },
      { name: 'EventList of an LP team: the entity before the fund', covers: [], Demo: Group },
      {
        name: 'EventList on the firm’s side: the client, the week’s totals, an action',
        covers: ['EventTotals'],
        Demo: Firm,
      },
      {
        name: 'MonthCalendar: a month in a grid, its dates in rows under it, the months around (D0 v50 and v51)',
        covers: ['MonthCalendar'],
        wide: true,
        Demo: Month,
      },
      {
        name: 'MonthCalendar on the adviser’s side: clients counted, the month’s line, the end text, and at 390 px (D0 v107)',
        covers: [],
        wide: true,
        Demo: AdviserMonth,
      },
      {
        name: 'NextEvents: the home block, in a side column, with totals, and empty; DemoTag alone',
        covers: ['NextEvents', 'DemoTag'],
        Demo: Next,
      },
      {
        name: 'PerformanceFigure: simple and detailed views, too recent, final',
        covers: ['PerformanceFigure'],
        Demo: Figures,
      },
      {
        name: 'PerformanceFigure: the complete view of an LP team',
        covers: [],
        wide: true,
        Demo: Complete,
      },
      {
        name: 'VideoBlock: loaded at the click, failing, a fund without video, in a card (D0 v49)',
        covers: ['VideoBlock'],
        Demo: Video,
      },
      {
        name: 'ContactCard: card, plain, and with no contact',
        covers: ['ContactCard'],
        Demo: Contact,
      },
      {
        name: 'PaymentCard: direct debit, debited, sent back by the bank',
        covers: [],
        Demo: Debit,
      },
      { name: 'PaymentCard: a payment the holder receives', covers: [], Demo: Received },
    ],
  },
]
