import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  Button,
  DataTable,
  formatAmount,
  PaymentCard,
  PaymentStatus,
  Resolution,
  type ResolutionVote,
  RunAnomalies,
  RunFacts,
  RunFields,
  RunGo,
  RunLayout,
  RunProgress,
  Select,
  SideNav,
  Statement,
  type StatementLine,
  StatusBanner,
  type VoteChoice,
} from '../../src'
import { entities, funds, iban, people } from '../data'
import type { Section } from '../types'

// The back office's runs, a firm's statement, a vote of an LP's entities and the payments of one
// order (D0 v47 and v48). Firms, people, rates, holdings and weights are invented; fund names are
// real, their figures are not.

/** The firm's account as a paid statement writes it: masked, its last three digits. */
const masked = `${iban.slice(0, 4)} •••• ${iban.replace(/\s/g, '').slice(-3)}`

/** Amounts with their cents, as a statement and a payment write them. */
const eur = (value: number, locale: Locale) => formatAmount(value, { locale })

const choose = (locale: Locale, onPreview: () => void) => (
  <>
    <RunFields>
      <Select label="Fonds" options={[{ value: 'vce3', label: funds.vce3 }]} locale={locale} />
      <Select label="Part" options={[{ value: 'a', label: 'Part A' }]} locale={locale} />
      <Select
        label="Date de centralisation"
        options={[{ value: 'd', label: 'Jeudi 3 décembre 2026, 12 h' }]}
        locale={locale}
      />
    </RunFields>
    <div>
      <Button onClick={onPreview}>{'Voir l’aperçu'}</Button>
    </div>
  </>
)

type Sub = { key: string; who: string; ref: string; amount: number; units: string; rest: number }
const subs: Sub[] = [
  {
    key: '42',
    who: people.client,
    ref: 'SOUS-2026-00042',
    amount: 20_000,
    units: '191,168',
    rest: 0.01,
  },
  { key: '47', who: people.lp, ref: 'SOUS-2026-00047', amount: 10_000, units: '95,584', rest: 0 },
  {
    key: '51',
    who: entities.ormelune,
    ref: 'SOUS-2026-00051',
    amount: 250_000,
    units: '2 389,6',
    rest: 0.05,
  },
]
const summary = `${funds.vce3}, part A, centralisation du jeudi 3 décembre 2026 à 12 h`

function Centralisation({ locale }: { locale: Locale }) {
  const [stage, setStage] = useState<'choose' | 'preview'>('preview')
  // D0 v49: the row whose detail is open, one at a time; its opener says it is expanded.
  const [open, setOpen] = useState<string | undefined>()
  const detail = `run-detail-${locale}`
  const shown = subs.find((row) => row.key === open)
  const table = (
    <DataTable
      id={`run-table-${locale}`}
      caption="Souscriptions de ce lancement"
      hideCaption
      wrap="iv-run__table"
      rowHead
      columns={[
        {
          key: 'who',
          header: 'Souscription',
          cell: (row: Sub) => (
            <button
              type="button"
              className="iv-link"
              aria-expanded={open === row.key}
              aria-controls={detail}
              onClick={() => setOpen(open === row.key ? undefined : row.key)}
            >
              {row.who}
            </button>
          ),
          sub: (row) => row.ref,
        },
        { key: 'amount', header: 'Montant', cell: (row) => eur(row.amount, locale), numeric: true },
        { key: 'units', header: 'Parts', cell: (row) => row.units, numeric: true },
        { key: 'rest', header: 'Reliquat', cell: (row) => eur(row.rest, locale), numeric: true },
      ]}
      rows={subs}
      rowKey={(row) => row.key}
      open={open}
      total={{
        label: 'Total, 3 souscriptions',
        values: { amount: eur(280_000, locale), units: '2 676,352', rest: eur(0.06, locale) },
      }}
      locale={locale}
    />
  )
  return (
    <RunLayout
      label="Lancement d’une centralisation"
      locale={locale}
      steps={
        stage === 'choose'
          ? [
              {
                key: 'choose',
                title: 'Choisir',
                state: 'current',
                children: choose(locale, () => setStage('preview')),
              },
              { key: 'preview', title: 'Aperçu', state: 'todo' },
              { key: 'run', title: 'Exécuter', state: 'todo' },
            ]
          : [
              {
                key: 'choose',
                title: 'Choisir',
                state: 'done',
                summary,
                onEdit: () => setStage('choose'),
              },
              {
                key: 'preview',
                title: 'Aperçu',
                state: 'current',
                children: (
                  <>
                    <RunFacts
                      facts={[
                        { label: 'Souscriptions payées avant la limite', value: '3' },
                        {
                          label: 'Valeur de la part au 03/12/2026',
                          value: eur(104.62, locale),
                          detail: 'Saisie par le middle office le 03/12/2026',
                        },
                        { label: 'Montant total', value: eur(280_000, locale) },
                        { label: 'Parts à émettre', value: '2 676,352' },
                      ]}
                    />
                    <RunAnomalies
                      locale={locale}
                      anomalies={[
                        {
                          key: 'withdrawal',
                          title: '1 souscription est encore dans son délai de rétractation',
                          detail:
                            'SOUS-2026-00047, jusqu’au 08/12/2026. Elle reste dans le lancement, signalée.',
                          href: '#sous-47',
                          action: 'Voir',
                        },
                      ]}
                    />
                    {table}
                    <p id={detail} hidden={!shown}>
                      {shown &&
                        `${shown.ref} : ${eur(shown.amount, locale)}, ${shown.units} parts, reliquat ${eur(shown.rest, locale)}.`}
                    </p>
                  </>
                ),
              },
              {
                key: 'run',
                title: 'Exécuter',
                state: 'ready',
                children: (
                  <RunGo
                    action="Exécuter la centralisation"
                    note="Chaque souscription reçoit ses parts, son avis d’opéré et sa notification."
                    locale={locale}
                  />
                ),
              },
            ]
      }
    />
  )
}

function Blocked({ locale }: { locale: Locale }) {
  return (
    <RunLayout
      label="Lancement d’une centralisation"
      locale={locale}
      steps={[
        { key: 'choose', title: 'Choisir', state: 'done', summary, onEdit: () => undefined },
        {
          key: 'preview',
          title: 'Aperçu',
          state: 'current',
          children: (
            <>
              <RunFacts
                facts={[
                  { label: 'Souscriptions payées avant la limite', value: '3' },
                  { label: 'Valeur de la part au 03/12/2026', value: 'Manquante' },
                  { label: 'Montant total', value: eur(280_000, locale) },
                  {
                    label: 'Parts à émettre',
                    value: (
                      <>
                        {'—'}
                        <span className="iv-sr">{'Non calculé'}</span>
                      </>
                    ),
                  },
                ]}
              />
              <RunAnomalies
                locale={locale}
                anomalies={[
                  {
                    key: 'nav',
                    title: 'La valeur de la part du 03/12/2026 n’est pas saisie',
                    detail: 'sans elle, aucune part ne peut être calculée.',
                    blocking: true,
                    href: '#nav',
                    action: 'Saisir la valeur',
                  },
                ]}
              />
            </>
          ),
        },
        {
          key: 'run',
          title: 'Exécuter',
          state: 'todo',
          children: <RunGo action="Exécuter la centralisation" locked locale={locale} />,
        },
      ]}
    />
  )
}

function Running({ locale }: { locale: Locale }) {
  const done = [
    { key: 'choose', title: 'Choisir', state: 'done' as const, summary },
    {
      key: 'preview',
      title: 'Aperçu',
      state: 'done' as const,
      summary: `3 souscriptions, ${eur(280_000, locale)}, 2 676,352 parts`,
    },
  ]
  return (
    <div className="iv-vstack" style={{ maxWidth: 720 }}>
      <RunLayout
        label="Lancement d’une centralisation"
        locale={locale}
        steps={[
          ...done,
          {
            key: 'run',
            title: 'Exécuter',
            state: 'current',
            children: (
              <RunProgress count="2 souscriptions sur 3" done={2} total={3} locale={locale} />
            ),
          },
        ]}
      />
      <RunLayout
        label="Lancement d’une centralisation"
        locale={locale}
        steps={[
          ...done,
          {
            key: 'run',
            title: 'Exécuter',
            state: 'done',
            children: (
              <StatusBanner
                tone="success"
                title={`Centralisation exécutée le 03/12/2026 à 14:02, par ${people.middle}`}
                actions={
                  <Button variant="secondary" size="sm">
                    {`Voir le lancement`}
                  </Button>
                }
                locale={locale}
              >
                {`3 souscriptions, ${eur(280_000, locale)}, 2 676,352 parts émises. Les avis d’opéré sont classés et les notifications envoyées.`}
              </StatusBanner>
            ),
          },
        ]}
      />
    </div>
  )
}

const lines: { key: string; label: string; subtotal: number; lines: StatementLine[] }[] = [
  {
    key: 'vce3',
    label: `${funds.vce3}, part A`,
    subtotal: 200.28,
    lines: [
      {
        key: 'a',
        client: people.client,
        base: '104 600,00 €',
        rate: '0,70 %',
        days: '92',
        amount: '184,55 €',
      },
      {
        key: 'b',
        client: people.lp,
        note: 'Entrée le 21/08/2026',
        base: '20 000,00 €',
        rate: '0,70 %',
        days: '41',
        amount: '15,73 €',
      },
    ],
  },
  {
    key: 'vfc3',
    label: `${funds.vfc3}, part A`,
    subtotal: 654.99,
    lines: [
      {
        key: 'c',
        client: people.client,
        base: '96 480,00 €',
        rate: '0,75 %',
        days: '92',
        amount: '182,39 €',
      },
      {
        key: 'd',
        client: people.signatory1,
        base: '250 000,00 €',
        rate: '0,75 %',
        days: '92',
        amount: '472,60 €',
      },
    ],
  },
]

function Statements({ locale }: { locale: Locale }) {
  const base = {
    period: '3e trimestre 2026',
    from: '01/07/2026',
    to: '30/09/2026',
    issued: '02/11/2026',
    onPdf: () => undefined,
    onSheet: () => undefined,
    groups: lines.map((group) => ({ ...group, subtotal: eur(group.subtotal, locale) })),
    totals: {
      net: eur(855.27, locale),
      vat: { rate: '20 %', amount: eur(171.05, locale), gross: eur(1026.32, locale) },
    },
    locale,
  }
  return (
    <div className="iv-vstack">
      <Statement
        {...base}
        id={`stmt-a-${locale}`}
        stage="issued"
        number="RET-2026-T3-014"
        actions={{
          text: '1vest a établi la facture au nom de votre cabinet. Validez-la, ou déposez la vôtre.',
          buttons: (
            <>
              <Button variant="secondary">{'Déposer ma facture'}</Button>
              <Button>{'Valider la facture'}</Button>
            </>
          ),
        }}
      />
      <Statement
        {...base}
        id={`stmt-b-${locale}`}
        stage="invoice"
        held
        number="RET-2026-T3-014"
        notice={
          <StatusBanner
            tone="warning"
            title="Paiement en attente : attestation annuelle à envoyer"
            actions={<Button size="sm">{'Envoyer l’attestation'}</Button>}
            locale={locale}
          >
            {`1vest paie ce relevé une fois reçue l’attestation annuelle de votre cabinet pour 2026.`}
          </StatusBanner>
        }
      />
      <Statement
        {...base}
        id={`stmt-c-${locale}`}
        stage="approved"
        firm="Hélianthe Patrimoine"
        actions={{
          text: `Approuvé le 05/11/2026 par ${people.middle}. Le paiement est simulé dans la démonstration.`,
          buttons: <Button>{'Payer'}</Button>,
        }}
      />
      <Statement
        {...base}
        id={`stmt-d-${locale}`}
        stage="paid"
        number="RET-2026-T3-009"
        totals={{ net: eur(855.27, locale) }}
        actions={{
          text: `Payé le 12/11/2026 sur le compte de votre cabinet, ${masked} (fictif).`,
        }}
      />
    </div>
  )
}

const votes = (cast: boolean): ResolutionVote[] => [
  {
    key: 'ormelune',
    entity: entities.ormelune,
    weight: 1.25,
    canVote: true,
    cast: cast
      ? { choice: 'for', by: people.signatory1, date: '02/12/2026', time: '10:14' }
      : undefined,
  },
  { key: 'vie', entity: entities.vie, weight: 0.4, canVote: false },
]

function Votes({ locale }: { locale: Locale }) {
  const [choice, setChoice] = useState<VoteChoice | undefined>()
  const common = {
    of: 3,
    title: 'Prolongation de la durée du fonds',
    text: 'Prolonger d’un an la durée du fonds, jusqu’au 31 décembre 2033, comme le permet l’article 8 de son règlement.',
    locale,
  }
  return (
    <div className="iv-vstack" style={{ maxWidth: 720 }}>
      <Resolution
        {...common}
        id={`res-a-${locale}`}
        number={1}
        votes={votes(false).map((vote) => (vote.canVote ? { ...vote, choice } : vote))}
        onVote={(_, next) => setChoice(next)}
        closes="15/12/2026 à 18 h"
      />
      <Resolution
        {...common}
        id={`res-b-${locale}`}
        number={1}
        votes={votes(true)}
        closes="15/12/2026 à 18 h"
      />
      <Resolution
        {...common}
        id={`res-c-${locale}`}
        number={1}
        votes={votes(true)}
        tally={{
          for: 58.4,
          against: 21,
          abstain: 10.4,
          novote: 10.2,
          adopted: true,
          rule: 'Majorité requise : plus de 50 % des engagements exprimés.',
        }}
      />
      <Resolution
        {...common}
        id={`res-d-${locale}`}
        number={2}
        title="Modification de la politique d’investissement"
        text="Porter de 15 % à 20 % la part d’une même société dans l’actif du fonds, comme le permet l’article 12 de son règlement."
        votes={votes(true)}
        tally={{ for: 38, against: 49.5, abstain: 12.5, adopted: false }}
      />
    </div>
  )
}

function Order({ locale }: { locale: Locale }) {
  return (
    <div className="iv-hstack" style={{ alignItems: 'flex-start' }}>
      <PaymentCard
        id={`order-a-${locale}`}
        title="Règlement par virement"
        status={{ tone: 'warning', label: 'Attendu' }}
        label="remaining"
        amount={eur(5000, locale)}
        note={`Sur un ordre de ${eur(20_000, locale)}. ${eur(15_000, locale)} sont déjà reçus.`}
        rows={[
          { label: 'Bénéficiaire', value: funds.vce3 },
          { label: 'IBAN (fictif)', value: iban, copyLabel: 'Copier l’IBAN' },
          { label: 'BIC (fictif)', value: 'DEMOFRPPXXX' },
          {
            label: 'Référence à indiquer pour le reste',
            value: 'SOUS-2026-00042-2',
            copyLabel: 'Copier la référence',
          },
        ]}
        onDownloadRib={() => undefined}
        payments={[
          {
            key: '1',
            label: 'Virement reçu le 26/11/2026',
            detail: 'Référence SOUS-2026-00042',
            amount: eur(15_000, locale),
            status: { tone: 'success', label: 'Rapproché' },
          },
        ]}
        state={
          <PaymentStatus state="expected" title="Reste attendu">
            {`Nous avons reçu une partie de la somme. Vos parts seront émises une fois le reste reçu.`}
          </PaymentStatus>
        }
        locale={locale}
      />
      <PaymentCard
        id={`order-b-${locale}`}
        title="Règlement par virement"
        status={{ tone: 'success', label: 'Rapproché' }}
        label="settled"
        amount={eur(20_000, locale)}
        payments={[
          {
            key: '1',
            label: 'Virement reçu le 26/11/2026',
            detail: 'Référence SOUS-2026-00042',
            amount: eur(20_500, locale),
            status: { tone: 'success', label: 'Rapproché' },
          },
          {
            key: '2',
            label: 'Remboursement envoyé le 27/11/2026',
            detail: 'Trop-perçu, renvoyé sur le compte d’origine',
            amount: `− ${eur(500, locale)}`,
            status: { tone: 'neutral', label: 'Remboursé' },
          },
        ]}
        state={
          <PaymentStatus state="matched" title="Rapproché le 27/11/2026">
            {`Vos parts seront émises à la prochaine centralisation.`}
          </PaymentStatus>
        }
        locale={locale}
      />
    </div>
  )
}

function Rows({ locale }: { locale: Locale }) {
  type Run = { key: string; at: string; what: string; by: string; n: number; amount: number }
  const runs: Run[] = [
    {
      key: '2',
      at: '03/12/2026, 14:02',
      what: 'VCE 3, part A, centralisation du 03/12/2026',
      by: people.middle,
      n: 3,
      amount: 280_000,
    },
    {
      key: '1',
      at: '26/11/2026, 14:10',
      what: 'VCE 3, part A, centralisation du 26/11/2026',
      by: people.middle,
      n: 5,
      amount: 95_000,
    },
  ]
  return (
    <div className="iv-vstack">
      <DataTable
        id={`runs-${locale}`}
        caption="Lancements passés"
        rowHead
        columns={[
          {
            key: 'at',
            header: 'Lancement',
            cell: (run: Run) => (
              <a className="iv-link" href={`#run-${run.key}`}>
                {run.at}
              </a>
            ),
            sub: (run) => run.what,
          },
          { key: 'by', header: 'Auteur', cell: (run) => run.by },
          { key: 'n', header: 'Souscriptions', cell: (run) => run.n, numeric: true },
          {
            key: 'amount',
            header: 'Montant',
            cell: (run) => eur(run.amount, locale),
            numeric: true,
          },
        ]}
        rows={runs}
        rowKey={(run) => run.key}
        locale={locale}
      />
      <DataTable
        id={`groups-${locale}`}
        caption="Lignes groupées par fonds, avec leur sous-total"
        rowHead
        columns={[
          { key: 'who', header: 'Fonds et client', cell: (line: StatementLine) => line.client },
          { key: 'amount', header: 'Montant', cell: (line) => line.amount, numeric: true },
        ]}
        rows={[]}
        groups={lines.map((group) => ({
          key: group.key,
          label: group.label,
          subtotal: eur(group.subtotal, locale),
          rows: group.lines,
        }))}
        rowKey={(line) => line.key}
        locale={locale}
      />
    </div>
  )
}

function Nav({ locale }: { locale: Locale }) {
  return (
    <div style={{ height: 380, display: 'flex' }}>
      <SideNav
        id={`sub-nav-${locale}`}
        label="Navigation principale"
        locale={locale}
        groups={[
          {
            items: [
              { href: '#home', label: 'Accueil', icon: 'home' },
              { href: '#clients', label: 'Clients', icon: 'group' },
              {
                href: '#firm',
                label: 'Cabinet',
                icon: 'settings',
                sub: [{ href: '#pay', label: 'Rémunération', current: true }],
              },
            ],
          },
        ]}
      />
    </div>
  )
}

export const runSections: Section[] = [
  {
    id: 'runs',
    title: 'Runs, statements and votes (D0 v47 and v48)',
    specimens: [
      {
        name: 'RunLayout: a centralisation, its preview and its run (« Modifier » folds back)',
        covers: ['RunLayout', 'RunFields', 'RunFacts', 'RunAnomalies', 'RunGo'],
        wide: true,
        Demo: Centralisation,
      },
      {
        name: 'RunLayout: a blocking anomaly closes the button',
        covers: [],
        wide: true,
        Demo: Blocked,
      },
      {
        name: 'RunLayout: under way, then done',
        covers: ['RunProgress'],
        Demo: Running,
      },
      {
        name: 'Statement: issued, on hold, in the back office, paid under the VAT franchise',
        covers: ['Statement'],
        wide: true,
        Demo: Statements,
      },
      {
        name: 'Resolution: to vote, voted, adopted, rejected',
        covers: ['Resolution'],
        Demo: Votes,
      },
      { name: 'PaymentCard: an order paid by the sum of its payments', covers: [], Demo: Order },
      {
        name: 'DataTable: row headers with a second line, groups with their subtotal',
        covers: [],
        wide: true,
        Demo: Rows,
      },
      { name: 'SideNav: a sub-entry, the current page', covers: [], Demo: Nav },
    ],
  },
]
