import { defaultLocale, t } from '@1vest/i18n'
import type { ReactNode } from 'react'
import { fill, tx, type WithLocale } from '../core'
import { logoOnLight } from '../logos'

// The pages of a composed document (the appointment file of PAR-71), drawn at A4 by D2: white,
// ink text, a bronze rule, grey-300 lines. They keep their light ground in every theme, as paper
// does, and hold no state: a server renders them for the PDF.

export type DocumentFirm = { name: string; logo?: string }

/** Both brands, as the cover and every page carry them: 1vest, a rule, the firm. */
function DocumentBrands({ firm, locale }: { firm: DocumentFirm } & WithLocale) {
  return (
    <header className="iv-docpage__brands">
      <img src={logoOnLight} alt={tx('ui.logo.alt', locale)} />
      <span className="iv-docpage__sep" aria-hidden="true" />
      {firm.logo ? (
        <img src={firm.logo} alt={firm.name} />
      ) : (
        <span className="iv-docpage__firm">{firm.name}</span>
      )}
    </header>
  )
}

/** The foot of every page: the AI line when the assistant drafted text, R10, the page count. */
function DocumentFoot({
  page,
  pages,
  risk,
  ai,
  locale,
}: { page: number; pages: number; risk?: boolean; ai?: boolean } & WithLocale) {
  return (
    <footer className="iv-docpage__foot">
      {risk && <p className="iv-t-footnote">{tx('ui.docpage.risk', locale)}</p>}
      {ai && <p className="iv-t-footnote iv-docpage__muted">{tx('ui.docpage.ai', locale)}</p>}
      <p className="iv-t-footnote iv-docpage__muted">{t('demo.banner', locale ?? defaultLocale)}</p>
      <p className="iv-t-footnote iv-docpage__muted iv-docpage__count">
        {fill(tx('ui.builder.page', locale), { n: page, total: pages })}
      </p>
    </footer>
  )
}

/**
 * DocumentCover: the A4 cover of a composed document (PAR-71). Both logos, the purpose and the
 * date, the title, the client, then the adviser's details and the firm's regulatory status, and
 * the foot with R1, the AI line and R10.
 */
export function DocumentCover({
  firm,
  kicker,
  title,
  recipient,
  adviser,
  regulatory,
  page = 1,
  pages,
  ai = true,
  locale,
}: {
  firm: DocumentFirm
  /** « Point annuel · 25/11/2026 ». */
  kicker: ReactNode
  /** « Dossier de rendez-vous ». */
  title: ReactNode
  /** The client's name: « Préparé pour … ». */
  recipient: string
  /** The adviser's name, then one line each: position and firm, e-mail, phone, address. */
  adviser: { name: string; lines: ReactNode[] }
  /** One line each: « Conseiller en investissements financiers (CIF) », the ORIAS number… */
  regulatory: ReactNode[]
  page?: number
  pages: number
  /** The document holds text drafted with the assistant (the AI line in the foot). */
  ai?: boolean
} & WithLocale) {
  return (
    <article className="iv-docpage" data-theme="light" lang={locale ?? defaultLocale}>
      <DocumentBrands firm={firm} locale={locale} />
      <div className="iv-docpage__title">
        <span className="iv-docpage__rule" aria-hidden="true" />
        <p className="iv-t-footnote iv-docpage__muted">{kicker}</p>
        <h1 className="iv-t-title-1">{title}</h1>
        <p className="iv-t-title-3">{fill(tx('ui.docpage.for', locale), { name: recipient })}</p>
      </div>
      <section className="iv-docpage__contact" aria-label={tx('ui.docpage.adviser', locale)}>
        <div className="iv-vstack iv-docpage__lines">
          <p className="iv-t-footnote iv-docpage__muted">{tx('ui.docpage.adviser', locale)}</p>
          <p className="iv-t-body iv-docpage__name">{adviser.name}</p>
          {adviser.lines.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines are fixed, in order
            <p key={i} className="iv-t-footnote">
              {line}
            </p>
          ))}
        </div>
        <div className="iv-vstack iv-docpage__lines">
          <p className="iv-t-footnote iv-docpage__muted">{tx('ui.docpage.status', locale)}</p>
          {regulatory.map((line, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines are fixed, in order
            <p key={i} className="iv-t-footnote">
              {line}
            </p>
          ))}
        </div>
      </section>
      <DocumentFoot page={page} pages={pages} risk ai={ai} locale={locale} />
    </article>
  )
}

/**
 * DocumentPage: an inner A4 page of the same document (« Fonds présenté », « Votre portefeuille »):
 * both logos, the section's title, its content, and the foot. The content carries the mentions
 * its figures call for (R1, R2, R5), as the page preview of PAR-71 shows them.
 */
export function DocumentPage({
  firm,
  title,
  children,
  page,
  pages,
  ai,
  locale,
}: {
  firm: DocumentFirm
  title: ReactNode
  children: ReactNode
  page: number
  pages: number
  ai?: boolean
} & WithLocale) {
  return (
    <article className="iv-docpage" data-theme="light" lang={locale ?? defaultLocale}>
      <DocumentBrands firm={firm} locale={locale} />
      <div className="iv-docpage__heading">
        <h2 className="iv-t-title-2">{title}</h2>
      </div>
      <div className="iv-docpage__body">{children}</div>
      <DocumentFoot page={page} pages={pages} ai={ai} locale={locale} />
    </article>
  )
}
