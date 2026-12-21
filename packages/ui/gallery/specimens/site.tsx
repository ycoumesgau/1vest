import type { Locale } from '@1vest/i18n'
import { useState } from 'react'
import {
  Alert,
  ArticleHeader,
  Band,
  Breadcrumb,
  CallToAction,
  Card,
  CarouselArrow,
  CookieConsent,
  Cover,
  DateCard,
  Filter,
  Footer,
  formatNumber,
  Header,
  HeaderMobile,
  KeyFigures,
  KpiTile,
  NewsroomHero,
  PageHeader,
  Pill,
  Pillar,
  ProfileHeader,
  SiteStage,
  Slide,
  StackedBars,
  Table,
  Tabs,
  Tag,
} from '../../src'
import { people } from '../data'
import type { Section } from '../types'

// The site's and the presentations' components. Every figure is an example, written as such;
// the people are the seed's invented personas. The links go nowhere (`#`).

const social = [
  { network: 'linkedin', href: '#linkedin' },
  { network: 'x', href: '#x' },
  { network: 'youtube', href: '#youtube' },
  { network: 'instagram', href: '#instagram' },
] as const

const nav = [
  { label: 'Groupe', href: '#groupe', current: true },
  { label: 'Responsabilité', href: '#responsabilite' },
  { label: 'Métiers', href: '#metiers' },
  { label: 'Investissements', href: '#investissements' },
  { label: 'Publications', href: '#publications' },
  { label: 'Newsroom', href: '#newsroom' },
]

function SiteHeader({ locale }: { locale: Locale }) {
  return (
    <Header
      languages={[
        { label: 'FR', href: '#fr', current: locale === 'fr' },
        { label: 'EN', href: '#en', current: locale === 'en' },
      ]}
      quick={[
        { label: 'Shareholders', href: '#shareholders' },
        { label: 'Limited Partners', href: '#lp' },
        { label: 'Private clients', href: '#private' },
      ]}
      accessHref="#accessibilite"
      stock={{ price: '00,00 €', change: '+0,0 %' }}
      nav={nav}
      searchHref="#recherche"
      locale={locale}
    />
  )
}

function SiteMobile({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false)
  return (
    <div style={{ maxWidth: 375 }}>
      <HeaderMobile
        language={{ label: locale.toUpperCase(), href: `#${locale}` }}
        searchHref="#recherche"
        menuOpen={open}
        menuId="gallery-site-menu"
        onMenu={() => setOpen((o) => !o)}
        locale={locale}
      />
      <ul id="gallery-site-menu" hidden={!open} className="gallery-note">
        {nav.map((item) => (
          <li key={item.href}>{item.label}</li>
        ))}
      </ul>
    </div>
  )
}

function SiteFooter({ locale }: { locale: Locale }) {
  return (
    <Footer
      social={[...social]}
      columns={[
        { title: 'Rester connecté', links: [{ label: 'Newsletter', href: '#newsletter' }] },
        {
          title: 'Informations',
          links: [
            { label: 'Contacts', href: '#contacts' },
            { label: 'Plan du site', href: '#plan' },
            { label: 'Données personnelles', href: '#donnees' },
          ],
        },
      ]}
      locale={locale}
    />
  )
}

function Navigation({ locale }: { locale: Locale }) {
  return (
    <SiteStage>
      <div className="iv-vstack">
        <Breadcrumb
          items={[
            { label: 'Accueil', href: '#accueil' },
            { label: 'Groupe', href: '#groupe' },
            { label: 'Équipes', href: '#equipes' },
          ]}
          locale={locale}
        />
        <Tabs
          label="Sections de la page"
          items={[
            { label: 'Vue d’ensemble', href: '#vue', current: true },
            { label: 'Stratégie', href: '#strategie' },
            { label: 'Équipe', href: '#equipe' },
          ]}
        />
      </div>
    </SiteStage>
  )
}

function Cards({ locale }: { locale: Locale }) {
  return (
    <SiteStage tone="alt">
      <div className="iv-row">
        <Card variant="person" name={people.sales} position="Directeur commercial (exemple)" />
        <Card
          variant="news"
          meta="05/11/2026 · Communiqués de presse (exemple)"
          title="Un communiqué d’exemple, sur deux lignes au plus"
          href="#communique"
          cta="En savoir plus"
        />
        <Card
          variant="portfolio"
          title="Une participation d’exemple"
          tags={[{ label: 'Capital' }, { label: 'Cédée', tone: 'grey' }]}
        />
        <div className="iv-vstack">
          <DateCard day="05" month={locale === 'fr' ? 'mai' : 'May'} title="Assemblée générale" />
          <div className="iv-hstack">
            <Tag>{'Capital'}</Tag>
            <Tag tone="grey">{'Cédée'}</Tag>
            <Tag tone="plain">{'Private Equity'}</Tag>
            <Tag href="#tag">{'Lien'}</Tag>
          </div>
        </div>
      </div>
    </SiteStage>
  )
}

function Actions({ locale }: { locale: Locale }) {
  return (
    <div className="iv-vstack">
      <SiteStage>
        <div className="iv-row">
          <CallToAction variant="button" href="#decouvrir">
            {'Découvrir'}
          </CallToAction>
          <CallToAction
            variant="download"
            href="#communique.pdf"
            title="Communiqué (exemple)"
            meta="05/11/2026 · PDF"
          />
          <CallToAction variant="accent" href="#suite">
            {'Lire la suite'}
          </CallToAction>
        </div>
      </SiteStage>
      <SiteStage tone="dark">
        <div className="iv-row">
          <CallToAction variant="button" href="#demarche" inverse>
            {'Comprendre la démarche'}
          </CallToAction>
          <CallToAction variant="play" locale={locale} />
          <CarouselArrow direction="prev" locale={locale} />
          <CarouselArrow direction="next" locale={locale} />
        </div>
      </SiteStage>
    </div>
  )
}

function Lists({ locale }: { locale: Locale }) {
  const [sort, setSort] = useState('')
  return (
    <SiteStage>
      <div className="iv-vstack">
        <Table
          caption="Calendrier financier (exemple)"
          headers={['Date', 'Événement', 'Format']}
          info={2}
          rows={[
            {
              key: '1',
              cells: ['05/11/2026', 'Point d’activité (exemple)', 'Communiqué · Webcast'],
            },
            { key: '2', cells: ['06/05/2026', 'Assemblée générale (exemple)', 'Présentation PDF'] },
          ]}
        />
        <Filter
          variant="select"
          label="Trier"
          name="Trier les actualités"
          value={sort}
          onChange={setSort}
          options={[
            { value: 'recent', label: 'Plus récent' },
            { value: 'old', label: 'Plus ancien' },
          ]}
          locale={locale}
        />
        <Filter variant="search" action="#recherche" locale={locale} />
      </div>
    </SiteStage>
  )
}

function Alerts({ locale }: { locale: Locale }) {
  const [shown, setShown] = useState(true)
  return (
    <div className="iv-vstack">
      <Alert variant="flash" link={{ label: 'Accéder aux résultats', href: '#resultats' }}>
        {'Une annonce d’exemple, en une phrase.'}
      </Alert>
      <SiteStage tone="alt">
        {shown ? (
          <Alert
            variant="popin"
            title="Alerte vigilance"
            link={{ label: 'Pour plus d’information', href: '#vigilance' }}
            onClose={() => setShown(false)}
            locale={locale}
          >
            {'Tentatives de fraude et d’usurpation d’identité'}
          </Alert>
        ) : (
          <button
            type="button"
            className="iv-button iv-button--secondary"
            onClick={() => setShown(true)}
          >
            {'Afficher l’alerte'}
          </button>
        )}
      </SiteStage>
    </div>
  )
}

function Heads({ locale }: { locale: Locale }) {
  return (
    <div className="iv-vstack">
      <PageHeader
        crumb={[
          { label: 'Accueil', href: '#accueil' },
          { label: 'Groupe', href: '#groupe' },
          { label: 'Équipes', href: '#equipes' },
        ]}
        title="Équipes"
        locale={locale}
      />
      <NewsroomHero
        crumb="Newsroom › Communiqués de presse"
        title="Communiqués de presse"
        chips={[
          { label: 'Tous', href: '#tous', current: true },
          { label: 'Finance', href: '#finance' },
          { label: 'Impact', href: '#impact' },
        ]}
        locale={locale}
      />
      <div className="gallery-ground">
        <CookieConsent locale={locale} />
      </div>
      <SiteStage>
        <ProfileHeader name={people.sales} job="Directeur commercial (exemple)" />
      </SiteStage>
      <SiteStage>
        <ArticleHeader
          tags={[{ label: 'Tribune' }, { label: 'Impact', tone: 'grey' }]}
          title="Un titre d’article d’exemple"
          meta="05/11/2026 · 6 min de lecture"
          share={[social[0], social[1]]}
          locale={locale}
        >
          <p>{'Le corps de l’article suit le style du texte courant du site.'}</p>
        </ArticleHeader>
      </SiteStage>
    </div>
  )
}

function Figures({ locale }: { locale: Locale }) {
  const n = (value: number) => formatNumber(value, locale, 1)
  return (
    <SiteStage tone="alt">
      <div className="iv-vstack">
        <KeyFigures
          items={[
            { value: '00', unit: 'Mds€', note: 'd’actifs sous gestion (exemple)' },
            { value: '000', unit: 'entreprises (exemple)' },
          ]}
        />
        <div className="iv-row">
          <KpiTile label="Collecte (exemple)" value="0,0 Md€" />
          <KpiTile label="Encours (exemple)" value="+0 %" detail="(00 Md€)" />
        </div>
        <Band tone="teal">{'Une phrase d’exemple'}</Band>
        <Band>
          {'Collecte attendue au-delà de '}
          <em>{'0,0 Md€'}</em>
          {' (exemple)'}
        </Band>
        <Band tone="blue">{'00 M€ (exemple)'}</Band>
        <Pillar n={1}>{'Un premier axe d’exemple'}</Pillar>
        <Pillar n={2}>{'Un deuxième axe d’exemple'}</Pillar>
        <div className="iv-hstack">
          <Pill tone="blue">{'Private Equity'}</Pill>
          <Pill tone="amber">{'Private Debt'}</Pill>
          <Pill tone="coral">{'Real Assets'}</Pill>
          <Pill tone="teal">{'Third party'}</Pill>
        </div>
        <StackedBars
          title="Par stratégie (exemple, non réel)"
          label="Histogramme empilé d’exemple, deux périodes"
          series={[
            { name: 'Private Equity', colour: 'blue' },
            { name: 'Private Debt', colour: 'amber' },
            { name: 'Real Assets', colour: 'coral' },
          ]}
          periods={[
            { label: 'Période 1', values: [1.4, 1.7, 0.4] },
            { label: 'Période 2', values: [0.9, 1.6, 0.4] },
          ]}
          format={n}
          locale={locale}
        />
      </div>
    </SiteStage>
  )
}

function Slides({ locale }: { locale: Locale }) {
  return (
    <div className="gallery-slides">
      {(['light', 'navy'] as const).map((variant) => (
        <div key={variant} className="gallery-slide">
          <Slide
            variant={variant}
            kicker={variant === 'light' ? 'Collecte (exemple)' : undefined}
            title={variant === 'light' ? 'Un titre de diapositive d’exemple' : undefined}
            footer="3 · Présentation d’exemple · 05.11.2026"
            locale={locale}
          >
            {variant === 'navy' ? (
              <h2 className="gallery-slide__section">{'Ouverture de la séance (exemple)'}</h2>
            ) : (
              <div className="gallery-slide__body">
                <Band tone="teal">{'Une phrase d’exemple'}</Band>
                <KpiTile label="Collecte (exemple)" value="0,0 Md€" />
              </div>
            )}
          </Slide>
        </div>
      ))}
      <Cover title="1vest" text="Système de conception : site, présentations et données." />
    </div>
  )
}

export const siteSections: Section[] = [
  {
    id: 'site',
    title: 'Site and newsroom',
    specimens: [
      { name: 'Header', covers: ['Header'], wide: true, Demo: SiteHeader },
      { name: 'HeaderMobile', covers: ['HeaderMobile'], Demo: SiteMobile },
      { name: 'Footer', covers: ['Footer'], wide: true, Demo: SiteFooter },
      {
        name: 'Breadcrumb and Tabs',
        covers: ['Breadcrumb', 'Tabs', 'SiteStage'],
        Demo: Navigation,
      },
      {
        name: 'Card, DateCard and Tag',
        covers: ['Card', 'DateCard', 'Tag'],
        wide: true,
        Demo: Cards,
      },
      {
        name: 'CallToAction and CarouselArrow',
        covers: ['CallToAction', 'CarouselArrow'],
        Demo: Actions,
      },
      { name: 'Table and Filter', covers: ['Table', 'Filter'], Demo: Lists },
      { name: 'Alert', covers: ['Alert'], Demo: Alerts },
      {
        name: 'PageHeader, NewsroomHero, ProfileHeader, ArticleHeader',
        covers: ['PageHeader', 'NewsroomHero', 'CookieConsent', 'ProfileHeader', 'ArticleHeader'],
        wide: true,
        Demo: Heads,
      },
    ],
  },
  {
    id: 'decks',
    title: 'Presentations and key figures',
    specimens: [
      {
        name: 'KeyFigures, KpiTile, Band, Pillar, Pill, StackedBars',
        covers: ['KeyFigures', 'KpiTile', 'Band', 'Pillar', 'Pill', 'StackedBars'],
        wide: true,
        Demo: Figures,
      },
      { name: 'Slide and Cover', covers: ['Slide', 'Cover'], wide: true, Demo: Slides },
    ],
  },
]
