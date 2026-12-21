import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as React from 'react'
import { describe, expect, it } from 'vitest'
import * as actions from './app/actions'
import * as content from './app/content'
import * as demohome from './app/demohome'
import * as navigation from './app/navigation'
import * as screens from './app/screens'
import * as tabbarDrop from './app/tabbar-drop'
import * as calendar from './business/calendar'
import * as contact from './business/contact'
import * as credit from './business/credit-line'
import * as documents from './business/document'
import * as identity from './business/identity'
import * as messages from './business/messages'
import * as run from './business/run'
import * as statement from './business/statement'
import * as core from './core'
import * as helpers from './helpers'
import * as deck from './site/deck'
import * as site from './site/site'
import * as sort from './site/sort'

// Run with React's server build (project `ui-server`, condition `react-server`), as a server
// component is: there, useState, useEffect, useRef, createContext… do not exist. Each component
// of a module without 'use client' is rendered here with what a server page can give it (no
// handler), and every element it produces is read: a client hook throws, and a function on an
// element (a handler of its own) is refused, as React refuses it in a server component.

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

const internals = (React as unknown as Record<string, { H: unknown }>)
  .__SERVER_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE as { H: unknown }

/** The hooks a server component may call, the others are absent from React's server build. */
let ids = 0
const serverDispatcher = {
  useId: () => `_s${ids++}_`,
  useMemo: <T,>(make: () => T) => make(),
  useCallback: <T,>(fn: T) => fn,
  useDebugValue: () => undefined,
}

type Seen = { rendered: Set<string>; problems: string[] }

/**
 * The components of a 'use client' module a server module renders (the site's « Trier »): in a
 * server page they are client references. Their bodies run in the browser, never here; their
 * props cross to it, so a function among them is refused, as React refuses it. TabBar's drop
 * (D0 v153) is one too.
 */
const clientComponents = new Set<unknown>([...Object.values(sort), ...Object.values(tabbarDrop)])

function walk(node: unknown, path: string, seen: Seen): void {
  if (node == null || typeof node === 'boolean' || typeof node === 'string') return
  if (typeof node === 'number' || typeof node === 'bigint') return
  if (Array.isArray(node)) {
    node.forEach((child, i) => {
      walk(child, `${path}[${i}]`, seen)
    })
    return
  }
  if (typeof node === 'function') {
    seen.problems.push(`${path}: a function as a child`)
    return
  }
  if (!React.isValidElement(node)) return
  const { type, props } = node as { type: unknown; props: Record<string, unknown> }
  if (typeof type === 'function' && clientComponents.has(type)) {
    const name = (type as { name: string }).name
    for (const [key, value] of Object.entries(props))
      if (typeof value === 'function') seen.problems.push(`${path} > ${name}: ${key} is a function`)
    walk(props.children, `${path} > ${name}`, seen)
    return
  }
  if (typeof type === 'function') {
    const name = (type as { name: string }).name
    seen.rendered.add(name)
    walk((type as (p: unknown) => unknown)(props), `${path} > ${name}`, seen)
    return
  }
  if (type === React.Fragment) {
    walk(props.children, path, seen)
    return
  }
  if (typeof type === 'string') {
    for (const [key, value] of Object.entries(props))
      if (key !== 'children' && typeof value === 'function')
        seen.problems.push(`${path} > ${type}: ${key} is a function`)
    walk(props.children, `${path} > ${type}`, seen)
    return
  }
  seen.problems.push(`${path}: an element of an unknown kind`)
}

function render(element: React.ReactNode): Seen {
  const seen: Seen = { rendered: new Set(), problems: [] }
  const before = internals.H
  internals.H = serverDispatcher
  try {
    walk(element, 'page', seen)
  } finally {
    internals.H = before
  }
  return seen
}

const link = { label: 'Lien', href: '#' }
const graph = helpers.layoutGraph([], [])

/** A server page using every component of the server-safe modules, with server props only. */
const page = (
  <>
    <actions.Button>{'Continuer'}</actions.Button>
    <actions.Button disabled type="submit">
      {'Continuer'}
    </actions.Button>
    <actions.Button busy>{'Envoi'}</actions.Button>
    <actions.ButtonLink href="#">{'Voir'}</actions.ButtonLink>
    <actions.IconButton icon="close" label="Fermer" />
    <actions.TextButton>{'Annuler'}</actions.TextButton>
    <actions.Link href="https://example.org" external>
      {'Lien'}
    </actions.Link>
    <content.List>
      <content.ListItem title="Ligne" href="#" />
    </content.List>
    <content.Amount trend="up">{'1 000 €'}</content.Amount>
    <calendar.EventList label="Échéances">
      <calendar.EventGroup title="Décembre 2026" totals={[{ label: 'À recevoir', value: '1 €' }]} />
      <calendar.EventRow
        date="2026-12-18"
        kind="Distribution"
        subject="Fonds"
        status={{ tone: 'info', label: 'À recevoir' }}
        amount="1 €"
        demo
        href="#e"
      />
    </calendar.EventList>
    <calendar.NextEvents
      events={[
        {
          id: 'a',
          date: '2026-12-18',
          kind: 'Distribution',
          subject: 'Fonds',
          status: { tone: 'neutral', label: 'Annoncée' },
          toConfirm: true,
          href: '#a',
        },
      ]}
      calendarHref="#c"
    />
    <calendar.NextEvents events={[]} calendarHref="#c" />
    <calendar.DemoTag />
    <contact.ContactCard
      contact={{
        name: 'Nom Prénom',
        role: 'Fonction',
        email: 'a@b.example',
        phone: '01',
        tel: '+331',
      }}
    />
    <contact.ContactCard plain level={4} />
    <credit.BuilderCredit links={{ linkedin: '#l', website: '#s' }} photo="#p" />
    <credit.BuilderFooterLine links={{ website: '#s' }} />
    <run.RunLayout
      label="Lancement"
      steps={[
        { key: 'a', title: 'Choisir', state: 'done', summary: 'VCE 3' },
        {
          key: 'b',
          title: 'Aperçu',
          state: 'current',
          children: (
            <>
              <run.RunFields>
                <span>Fonds</span>
              </run.RunFields>
              <run.RunFacts facts={[{ label: 'Montant', value: '1 €' }]} />
              <run.RunAnomalies
                anomalies={[
                  { key: 'x', title: 'X', detail: 'Y', blocking: true, href: '#', action: 'Voir' },
                ]}
              />
            </>
          ),
        },
        {
          key: 'c',
          title: 'Exécuter',
          state: 'ready',
          children: (
            <>
              <run.RunGo action="Exécuter" note="Chaque souscription reçoit ses parts." />
              <run.RunGo action="Exécuter" locked />
              <run.RunProgress count="2 sur 3" done={2} total={3} />
            </>
          ),
        },
      ]}
    />
    <statement.Statement
      id="st"
      period="3e trimestre 2026"
      stage="invoice"
      held
      firm="Cabinet"
      from="01/07/2026"
      to="30/09/2026"
      issued="02/11/2026"
      groups={[
        {
          key: 'g',
          label: 'VCE 3, part A',
          subtotal: '1 €',
          lines: [
            { key: 'l', client: 'C', note: 'n', base: '1', rate: '1', days: '1', amount: '1' },
          ],
        },
      ]}
      totals={{ net: '1 €', vat: { rate: '20 %', amount: '0 €', gross: '1 €' } }}
      actions={{ text: 'Approuver' }}
    />
    <content.Amount masked />
    <content.AmountsToggle masked />
    <content.Amount unavailable="Non publiée" />
    <content.List>
      <content.ListItem title="Choix" select={{ name: 'a', checked: true }} selected />
      <content.ListItem title="Indisponible" href="#" disabled />
    </content.List>
    <content.SummaryCard id="g" label="Total" values={[{ label: 'A', value: '1' }]} action="Voir" />
    <content.SummaryCard id="l" label="Total" loading />
    <content.DocumentRow title="Avis" type="PDF" meta="1 page" download="busy" />
    <content.DocumentRow title="Avis" type="PDF" meta="1 page" download="error" />
    <content.ErrorState title="Erreur" retrying />
    <navigation.Pagination label="Pages" compact current={1} total={3} href={(n) => `#${n}`} />
    <navigation.Menu
      label="Trier"
      items={[
        { label: 'Date', checked: true },
        { label: 'Non', checked: false, disabled: 'Pas pour ce fonds' },
      ]}
    />
    <navigation.TabBar label="Onglets" items={[{ ...link, count: 2 }]} />
    <navigation.SideNav label="Navigation" collapsed groups={[{ items: [link] }]} />
    <navigation.NavBar search={'Recherche'} />
    <content.SummaryCard id="s" label="Total" value="1 000 €" />
    <content.DataTable
      id="t"
      caption="Tableau"
      columns={[{ key: 'a', header: 'A', cell: (row: { a: string }) => row.a, sort: 'none' }]}
      rows={[{ a: 'x' }]}
      rowKey={(row) => row.a}
      level={() => 0}
      selected={() => false}
    />
    <content.BarChart
      id="b"
      title="Barres"
      bars={[{ label: 'A', value: 1, display: '1' }]}
      labelHeader="Libellé"
      valueHeader="Valeur"
    />
    <content.DocumentRow title="Avis" type="PDF" meta="12 Ko" href="#" reading="unread" />
    <content.KeyValue items={[{ label: 'Clé', value: 'Valeur' }]} stacked />
    <content.Disclosures>
      <content.Disclosure summary="Voir le détail" meta="2" plain>
        {'Détail'}
      </content.Disclosure>
    </content.Disclosures>
    <content.EmptyState title="Rien">{'Rien encore'}</content.EmptyState>
    <content.ErrorState title="Erreur" code="E1" />
    <navigation.TabBar label="Onglets" items={[{ ...link, icon: 'dashboard', current: true }]} />
    <navigation.NavBar title="Titre" />
    <navigation.SideNav label="Navigation" groups={[{ title: 'Groupe', items: [link] }]} />
    <navigation.SideNav
      label="Navigation"
      bar={{ firm: { name: 'Cabinet' }, search: 'Recherche' }}
      groups={[{ items: [link] }]}
    />
    <navigation.Menu label="Actions" items={['separator']} />
    <navigation.Pagination label="Pages" current={4} total={12} href={(n) => `#${n}`} />
    <navigation.AppFooter hrefs={{ legal: '#', privacy: '#', accessibility: '#', about: '#' }} />
    <demohome.DemoHome
      hosts={{ investor: '#a', partner: '#b', backoffice: '#c' }}
      end={'Langue'}
      footer={'Pied'}
    />
    <identity.AssetDot assetClass="private_debt" />
    <identity.AssetPill assetClass="real_estate" onImage />
    <identity.FundMedia assetClass="venture" name="Fonds" />
    <identity.PageHero title="Bonjour Camille" sub="Votre espace" greeting heading="h2" />
    <identity.PageHero title="Fonds" assetClass="private_equity" name="Fonds" />
    <identity.EntryHero head={'Tête'} hero={'Titre'} next="suite" footer={'Pied'}>
      {'Suite'}
    </identity.EntryHero>
    <navigation.Stepper label="Étapes" steps={['Un', 'Deux']} current={1} />
    <screens.SignIn title="Se connecter" action="/sign-in">
      {'Champs'}
    </screens.SignIn>
    <screens.SignInDivider />
    <screens.SkipLink />
    <screens.AppLock kind="lock" />
    <screens.AppLock cover />
    <screens.AppShell top={'Haut'}>{'Contenu'}</screens.AppShell>
    <screens.WebShell nav={'Navigation'} title="Titre" collapsed>
      {'Contenu'}
    </screens.WebShell>
    <screens.WebShell
      nav={'Navigation'}
      title="Titre"
      crumb={<navigation.AppBreadcrumb items={[link]} current="Titre" />}
    >
      {'Contenu'}
    </screens.WebShell>
    <screens.WebShell
      nav={'Navigation'}
      title="Titre"
      bar={{ firm: { name: 'Cabinet', logo: '/l.svg' }, search: <b>{'Recherche'}</b> }}
    >
      {'Contenu'}
    </screens.WebShell>
    <core.Icon name="close" />
    <core.Logo />
    <site.SiteStage>
      <site.Header
        languages={[{ ...link, current: true }]}
        quick={[link]}
        accessHref="#"
        stock={{ price: '00,00 €', change: '+0,0 %' }}
        nav={[link]}
        searchHref="#"
      />
      <site.HeaderMobile language={link} searchHref="#" />
      <site.Footer
        social={[{ network: 'x', href: '#' }]}
        columns={[{ title: 'Infos', links: [link] }]}
      />
      <site.Breadcrumb items={[link, { label: 'Page', href: '#p' }]} />
      <site.PageHeader crumb={[link]} title="Titre" image="/a b(1).jpg" />
      <site.Tabs label="Sections" items={[link]} />
      <site.Tag href="#">{'Tag'}</site.Tag>
      <site.Card variant="person" name="Nom" position="Fonction" />
      <site.Card variant="news" meta="Date" title="Titre" href="#" cta="Lire" />
      <site.Card variant="portfolio" title="Titre" tags={[{ label: 'Tag' }]} visual="/v.jpg" />
      <site.DateCard day="05" month="mai" title="Assemblée" />
      <site.Table caption="Tableau" headers={['A']} rows={[{ key: '1', cells: ['x'] }]} />
      <site.Filter variant="select" label="Trier" options={[{ value: 'a', label: 'A' }]} />
      <site.Filter variant="search" action="/recherche" />
      <site.CallToAction variant="button" href="#">
        {'Découvrir'}
      </site.CallToAction>
      <site.CallToAction variant="download" href="#" title="Communiqué" meta="PDF" />
      <site.CallToAction variant="accent" href="#">
        {'Lire'}
      </site.CallToAction>
      <site.CallToAction variant="play" />
      <site.CarouselArrow direction="prev" />
      <site.Alert variant="flash" link={link}>
        {'Annonce'}
      </site.Alert>
      <site.Alert variant="popin" title="Alerte">
        {'Texte'}
      </site.Alert>
      <site.NewsroomHero crumb="Newsroom" title="Titre" chips={[link]} />
      <site.CookieConsent />
      <site.ProfileHeader name="Nom" job="Fonction" />
      <site.ArticleHeader
        tags={[{ label: 'Tag' }]}
        title="Titre"
        meta="Date"
        share={[{ network: 'x', href: '#' }]}
      />
    </site.SiteStage>
    <deck.Slide kicker="Kicker" title="Titre" footer="Pied">
      <deck.Band tone="teal">{'Bande'}</deck.Band>
      <deck.KpiTile label="Collecte" value="0" detail="(0)" />
      <deck.Pillar n={1}>{'Axe'}</deck.Pillar>
      <deck.Pill tone="blue">{'Classe'}</deck.Pill>
    </deck.Slide>
    <deck.Cover title="Titre" text="Ligne" />
    <documents.DocumentCover
      firm={{ name: 'Cabinet' }}
      kicker="Point annuel"
      title="Dossier"
      recipient="Nom"
      adviser={{ name: 'Nom', lines: ['Ligne'] }}
      regulatory={['Statut']}
      pages={2}
    />
    <documents.DocumentPage
      firm={{ name: 'Cabinet', logo: '/l.png' }}
      title="Fonds"
      page={2}
      pages={2}
      ai
    >
      {'Contenu'}
    </documents.DocumentPage>
    <messages.MailView subject="Objet" address="demo@example.com" to="Camille" time="09:42">
      <messages.EmailMessage
        title="Titre"
        greeting="Camille"
        tag
        action={link}
        small="Petit"
        code={{ digits: '482913', from: 'app' }}
        adviser={{ name: 'Julien Abadie', firm: 'Cabinet' }}
        ignore
        preferences="#"
      >
        <p>{'Ligne'}</p>
      </messages.EmailMessage>
    </messages.MailView>
    <messages.PushNotification title="Titre" text="Ligne" time="maintenant" banner />
    <messages.AppIcon size="lg" badge={2} />
    <messages.LockScreen label="Écran" date="samedi" clock="09:41">
      <messages.PushNotification title="T" text="L" time="maintenant" />
    </messages.LockScreen>
    <messages.LockScreen form="app" label="App" />
    <messages.LockScreen form="home" label="Accueil" badge={2} />
    <deck.KeyFigures items={[{ value: '00', unit: 'Mds€' }]} />
    <deck.StackedBars
      title="Barres"
      label="Barres"
      series={[{ name: 'A', colour: 'blue' }]}
      periods={[{ label: 'P', values: [graph.width] }]}
      format={(value) => String(value)}
    />
  </>
)

describe('the server-safe modules, as server components', () => {
  const seen = render(page)

  it('render with React’s server build: no client hook, no handler of their own', () => {
    expect(seen.problems).toEqual([])
  })

  it('every component of a module without « use client » is in the page above', () => {
    const modules = {
      actions,
      content,
      demohome,
      navigation,
      screens,
      core,
      site,
      deck,
      documents,
      identity,
      messages,
      calendar,
      contact,
      run,
      statement,
    }
    const components = Object.values(modules).flatMap((module) =>
      Object.entries(module)
        .filter(([name, value]) => typeof value === 'function' && /^[A-Z]/.test(name))
        .map(([name]) => name),
    )
    expect(components.length).toBeGreaterThan(50)
    expect(components.filter((name) => !seen.rendered.has(name))).toEqual([])
  })

  it('the modules read here are exactly those without « use client »', () => {
    const files = ['app', 'business', 'site']
      .flatMap((dir) => readdirSync(join(root, 'src', dir)).map((file) => `src/${dir}/${file}`))
      .concat('src/core.tsx')
      .filter((path) => /\.tsx$/.test(path) && !read(path).startsWith("'use client'"))
    expect(files.sort()).toEqual([
      'src/app/actions.tsx',
      'src/app/chart-caption.tsx',
      'src/app/content.tsx',
      'src/app/demohome.tsx',
      'src/app/navigation.tsx',
      'src/app/screens.tsx',
      'src/business/calendar.tsx',
      'src/business/contact.tsx',
      'src/business/credit-line.tsx',
      'src/business/document.tsx',
      'src/business/identity.tsx',
      'src/business/messages.tsx',
      'src/business/run.tsx',
      'src/business/statement.tsx',
      'src/core.tsx',
      'src/site/deck.tsx',
      'src/site/site.tsx',
    ])
  })

  it('a client component given a function by a server page is refused', () => {
    const refused = render(
      <site.Filter
        variant="select"
        label="Trier"
        options={[{ value: 'a', label: 'A' }]}
        onChange={() => undefined}
      />,
    )
    expect(refused.problems).toEqual(['page > Filter > SiteSort: onChange is a function'])
  })

  it('a client hook does throw here (the build is the server one)', () => {
    expect(typeof (React as Record<string, unknown>).useState).toBe('undefined')
  })
})
