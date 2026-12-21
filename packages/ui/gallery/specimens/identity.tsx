import { AssetDot, AssetPill, CoBrandHeader, EntryHero, FundMedia, PageHero } from '../../src'
import type { Section } from '../types'

// The 2026 identity (D0 v147): the asset classes, a fund card's picture, the page hero and the
// entry hero. Invented data.

export const identitySections: Section[] = [
  {
    id: 'identity',
    title: 'Identity 2026',
    specimens: [
      {
        name: 'AssetClass',
        covers: ['AssetDot', 'AssetPill'],
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <p>
              <AssetDot assetClass="private_equity" />
              {'Fonds de capital-investissement'}
            </p>
            <p>
              <AssetDot assetClass="private_debt" />
              {'Fonds de dette privée'}
            </p>
            <p>
              <AssetDot assetClass="real_estate" />
              {'Fonds immobilier'}
            </p>
            <div className="iv-hstack">
              <AssetPill assetClass="private_equity" locale={locale} />
              <AssetPill assetClass="private_debt" locale={locale} />
              <AssetPill assetClass="real_estate" locale={locale} />
            </div>
          </div>
        ),
      },
      {
        name: 'FundMedia',
        covers: ['FundMedia'],
        Demo: ({ locale }) => (
          <article className="iv-fund iv-fund--media">
            <FundMedia assetClass="private_debt" locale={locale} />
            <h3 className="iv-fund__name">{'Fonds de dette privée'}</h3>
          </article>
        ),
      },
      {
        name: 'PageHero',
        covers: ['PageHero'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <PageHero
              greeting
              title="Bonjour Camille"
              sub="Votre espace investisseur"
              locale={locale}
            />
            <PageHero
              title="Fonds de capital-investissement"
              assetClass="growth"
              sub="Private Equity · FCPR"
              locale={locale}
            />
          </div>
        ),
      },
      {
        name: 'EntryHero',
        covers: ['EntryHero'],
        wide: true,
        Demo: ({ locale }) => (
          <EntryHero
            className="iv-entry"
            head={<CoBrandHeader app="Démonstration" inverse locale={locale} />}
            hero={
              <div className="iv-entry-wrap">
                <div className="iv-entry-intro">
                  <h1>{'Entrer dans l’espace investisseurs'}</h1>
                  <p>{'Choisissez une personne de démonstration.'}</p>
                </div>
              </div>
            }
            next="galerie-suite"
            locale={locale}
          >
            <div className="iv-entry-wrap">
              <p>{'La section suivante commence à 60 px sous l’encoche.'}</p>
            </div>
          </EntryHero>
        ),
      },
    ],
  },
]
