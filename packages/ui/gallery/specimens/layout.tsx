import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  Button,
  Check,
  ChoiceGroup,
  Code,
  CodeBlock,
  DateField,
  Dialog,
  FieldGrid,
  fieldGridWide,
  KeyValue,
  PageColumns,
  Routes,
  Select,
  SignIn,
  StatusBanner,
  TextArea,
  TextField,
  Toast,
  Toasts,
  tx,
} from '../../src'
import { eur, funds } from '../data'
import type { Section } from '../types'

// The layout of a screen in two columns, the grid of short fields, the stacked body of a wide
// Dialog and the wide sign-in card (D0 v39). People, entities and dates are invented.

// The fund's terms are VCE 3's (part A); the sheet's text is a
// placeholder for the published presentation. The entities of the twin cards are invented.
const paragraphs = [
  'La présentation du fonds, sa stratégie et ses risques, tels qu’ils sont publiés.',
  'Les documents du fonds : le document d’informations clés et le règlement.',
  'Les performances passées et la valeur liquidative, à la date de leur publication.',
]

/** A fund's sheet in the investor space: the side column « Souscrire à ce fonds », 300 px with
 * its KeyValue stacked (D0 v42), stays in view while it fits. */
function Columns({ locale }: { locale: Locale }) {
  return (
    <PageColumns
      stay
      sideWidth="300px"
      sideLabel="Souscrire à ce fonds"
      main={[0, 1, 2].map((block) => (
        <section key={block} className="iv-box">
          <h3 className="iv-box__title">{`Partie ${block + 1}`}</h3>
          {paragraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </section>
      ))}
      side={
        <section className="iv-box">
          <h3 className="iv-box__title">{'Souscrire à ce fonds'}</h3>
          <KeyValue
            stacked
            items={[
              { label: 'Fonds', value: `${funds.vce3}, part A` },
              { label: 'Minimum', value: eur(20_000, locale) },
              { label: 'Valorisation', value: 'Hebdomadaire' },
            ]}
          />
          <Button>{'Souscrire'}</Button>
        </section>
      }
    />
  )
}

/** Two equal columns (D0 v41): twin cards keep the same label column. */
function Equal() {
  const entity = (name: string, form: string, signer: string) => (
    <section className="iv-box">
      <h3 className="iv-box__title">{name}</h3>
      <KeyValue
        items={[
          { label: 'Forme', value: form },
          { label: 'Pays', value: 'France' },
          { label: 'Signataire', value: signer },
        ]}
      />
    </section>
  )
  return (
    <PageColumns
      halves
      main={entity('Holding Arvel SAS', 'Société par actions simplifiée', 'Camille Laurent')}
      side={entity('Arvel Patrimoine', 'Société civile', 'Hugo Ferrand')}
    />
  )
}

// The settings of the back office (BO-94): eight families, past the ceiling of tabs (D0 v49).
const families = [
  'Périodes de revue',
  'Délais de relance',
  'Seuils',
  'Grille de risque',
  'Motifs de refus',
  'Modèles de demande',
  'Rémunération',
  'Démonstration',
]

function Sections() {
  const [open, setOpen] = useState('Seuils')
  return (
    <PageColumns
      sections={{
        label: 'Familles de paramètres',
        links: families.map((family) => ({
          key: family,
          href: `#${family}`,
          label: family,
          current: family === open,
        })),
        linkAs: ({ href, ...rest }: { href: string }) => (
          <a
            {...rest}
            href={href}
            onClick={(event) => {
              event.preventDefault()
              setOpen(decodeURIComponent(href.slice(1)))
            }}
          />
        ),
      }}
      main={
        <section className="iv-box">
          <h3 className="iv-box__title">{open}</h3>
          <p>
            {
              'Les paramètres de la famille choisie. Chaque modification est tracée avec son auteur.'
            }
          </p>
        </section>
      }
    />
  )
}

// The « Documentation de l'API » of BO-93 (D0 v49): the routes are examples, the response is
// invented, and the call's token is a placeholder, never a real one.
const response = `{
  "id": "SOUS-2026-00042",
  "fund": "VCE3",
  "amount": 20000.00,
  "status": "funds_received",
  "payments": [
    { "received_on": "2026-11-26", "amount": 15000.00 }
  ]
}`
const call =
  'curl -H "Authorization: Bearer <jeton>" "https://demo.exemple.fr/api/v1/subscriptions?fund=VCE3&status=funds_received&from=2026-11-01"'

function Api({ locale }: { locale: Locale }) {
  // Each copy is a new toast, read again. A failed copy is to be read and acted on: never a
  // toast (D0 v50), a banner in the page, until the next copy succeeds or it is closed.
  const [copied, setCopied] = useState<{ n: number; ok: boolean } | undefined>()
  const copy = (ok: boolean) => () => setCopied((was) => ({ n: (was?.n ?? 0) + 1, ok }))
  return (
    <div className="iv-vstack">
      {copied && !copied.ok && (
        <StatusBanner tone="warning" onDismiss={() => setCopied(undefined)} locale={locale}>
          {tx('ui.copy.failed', locale)}
        </StatusBanner>
      )}
      <section className="iv-box" aria-labelledby="api-routes">
        <div className="iv-box__head">
          <h3 className="iv-box__title" id="api-routes">
            {'Souscriptions'}
          </h3>
        </div>
        <Routes
          routes={[
            {
              key: 'list',
              method: 'GET',
              path: '/subscriptions',
              what: 'Liste des souscriptions',
              detail: 'Filtres : fonds, état, date',
            },
            {
              key: 'one',
              method: 'GET',
              path: '/subscriptions/{id}',
              what: 'Une souscription, ses paiements et ses documents',
            },
            {
              key: 'pay',
              method: 'POST',
              path: '/subscriptions/{id}/payments',
              what: 'Enregistrer un paiement reçu',
              detail: 'Rôle : middle office',
            },
            {
              key: 'draft',
              method: 'DELETE',
              path: '/subscriptions/{id}/draft',
              what: 'Supprimer un brouillon',
            },
          ]}
        />
      </section>
      <CodeBlock
        title="Réponse 200"
        code={response}
        onCopied={copy(true)}
        onCopyFailed={copy(false)}
        locale={locale}
      />
      <CodeBlock
        title="Exemple d’appel"
        code={call}
        onCopied={copy(true)}
        onCopyFailed={copy(false)}
        locale={locale}
      />
      <CodeBlock
        label="Message d’erreur"
        code="La valeur de la part du 03/12/2026 n’est pas saisie."
        wrap
      />
      <p>
        {'Le champ '}
        <Code>{'status'}</Code>
        {' prend la valeur '}
        <Code>{'funds_received'}</Code>
        {' une fois la somme des paiements égale au montant de l’ordre.'}
      </p>
      <Toasts>
        {copied?.ok && (
          <Toast
            key={copied.n}
            icon="check-circle"
            onClose={() => setCopied(undefined)}
            locale={locale}
          >
            {tx('ui.code.copied', locale)}
          </Toast>
        )}
      </Toasts>
    </div>
  )
}

/** The account's creation: first and last name side by side, the address across. */
function Grid({ locale }: { locale: Locale }) {
  return (
    <FieldGrid>
      <TextField label="Prénom" autoComplete="given-name" locale={locale} />
      <TextField label="Nom" autoComplete="family-name" locale={locale} />
      <TextField
        label="Adresse"
        autoComplete="street-address"
        className={fieldGridWide}
        locale={locale}
      />
      <TextField label="Code postal" autoComplete="postal-code" locale={locale} />
      <TextField label="Ville" autoComplete="address-level2" locale={locale} />
    </FieldGrid>
  )
}

/** Adding a holder: a sentence, a selector, a grid of fields, a group of radio buttons, a note. */
function Stacked({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {'Ajouter un détenteur'}
      </Button>
      <Dialog
        open={open}
        wide
        stack
        onClose={() => setOpen(false)}
        title="Ajouter un détenteur"
        actions={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              {'Annuler'}
            </Button>
            <Button onClick={() => setOpen(false)}>{'Ajouter'}</Button>
          </>
        }
        locale={locale}
      >
        <p>{'Une personne qui détient plus de 25 % du capital ou des droits de vote.'}</p>
        <Select
          label="Entité détenue"
          options={[
            { value: 'holding', label: 'Holding Arvel SAS' },
            { value: 'patrimoine', label: 'Arvel Patrimoine' },
          ]}
          locale={locale}
        />
        <FieldGrid>
          <TextField label="Prénom" locale={locale} />
          <TextField label="Nom" locale={locale} />
          <DateField label="Date de naissance" help="Au format JJ/MM/AAAA" locale={locale} />
          <TextField label="Part du capital" suffix="%" inputMode="decimal" locale={locale} />
        </FieldGrid>
        <ChoiceGroup legend="Détention">
          <Check type="radio" name="gallery-holding" label="Directe" defaultChecked />
          <Check type="radio" name="gallery-holding" label="Indirecte" />
        </ChoiceGroup>
        <TextArea label="Note" optional rows={3} locale={locale} />
      </Dialog>
    </>
  )
}

/** The welcome after the first sign-in (INV-04): the wide card holds a notice. */
function Welcome({ locale }: { locale: Locale }) {
  return (
    <SignIn
      wide
      title="Bienvenue, Camille Laurent"
      onSubmit={(event) => event.preventDefault()}
      locale={locale}
    >
      <StatusBanner title="Votre espace est prêt" locale={locale}>
        {
          'Votre conseiller a préparé votre souscription. Vérifiez vos informations avant de signer.'
        }
      </StatusBanner>
      <Button type="submit">{'Continuer'}</Button>
    </SignIn>
  )
}

export const layoutSections: Section[] = [
  {
    id: 'page-layout',
    title: 'Page layout and forms (D0 v39)',
    specimens: [
      {
        name: 'PageColumns: the side column stays in view while it fits whole in the window',
        covers: ['PageColumns'],
        wide: true,
        Demo: Columns,
      },
      {
        name: 'PageColumns with two equal columns (halves, D0 v41)',
        covers: [],
        wide: true,
        Demo: Equal,
      },
      {
        name: 'PageColumns with a list of sections, past seven views of one object (D0 v49)',
        covers: [],
        wide: true,
        Demo: Sections,
      },
      {
        name: 'CodeBlock, Routes and Code: the API documentation of the back office (D0 v49)',
        covers: ['CodeBlock', 'Routes', 'Code', 'Toasts'],
        wide: true,
        Demo: Api,
      },
      {
        name: 'FieldGrid (two columns from 496 px of grid)',
        covers: ['FieldGrid'],
        Demo: Grid,
      },
      { name: 'Dialog with a stacked body', covers: [], Demo: Stacked },
      { name: 'SignIn, the wide card (INV-04)', covers: [], Demo: Welcome },
    ],
  },
]
