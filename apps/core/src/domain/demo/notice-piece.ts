import { createHash } from 'node:crypto'
import { type PageDocument, renderPdf } from '../documents/pdf'
import { dayOf, EXAMPLE, pairs, text } from './documents'

/** The notice's name in the guide card and its file name. */
export const NOTICE_TITLE = 'Avis de distribution'

/**
 * The sample notice of J8 (BO-82 « Déposer un document »): the distribution its example announces
 * again, QP 2020's put off, at the amount per unit entered for the demo (the owner, 8 December
 * 2026). A published fund is named, so the paper says on every page that it is an example and that the
 * fund announced nothing by it (AGENTS rule 9). Its text is the paper's own, in French as such
 * papers are, never the interface's.
 */
export function noticePaper(at: Date): PageDocument {
  const due = new Date(at.getTime() + 30 * 86_400_000)
  return {
    title: NOTICE_TITLE,
    language: 'fr',
    at,
    header: { first: 'Qorval Patrimoine 2020', next: `${NOTICE_TITLE} · ${EXAMPLE}` },
    footer: [`${EXAMPLE}. Aucune distribution de ce fonds n’est annoncée par ce document.`],
    pageLabel: (n, total) => `Page ${n} sur ${total}`,
    blocks: [
      { kind: 'tag', text: EXAMPLE },
      text(
        'Document établi pour la démonstration : le fonds existe, mais cette distribution et son montant sont fictifs.',
      ),
      { kind: 'title', text: NOTICE_TITLE },
      pairs([
        ['Fonds', 'Qorval Patrimoine 2020'],
        ['Catégorie de parts', 'A (FR1V43026635)'],
        ['Montant par part', '10,00 €'],
        ['Date de paiement prévue', dayOf(due)],
        ['Établi le', dayOf(at)],
      ]),
      text(
        'La distribution est versée aux porteurs de parts inscrits à la date de paiement, sur le compte bancaire de leur dossier.',
      ),
    ],
    logo: false,
  }
}

/** The notice rendered: its bytes, size, digest and pages. */
export async function noticePdf(at: Date) {
  const r = await renderPdf(noticePaper(at))
  const bytes = Buffer.from(r.bytes)
  return {
    bytes,
    sizeBytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    pageCount: r.pages,
  }
}
