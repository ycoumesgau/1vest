import { createHash } from 'node:crypto'
import { type Block, type PageDocument, renderPdf } from '../documents/pdf'
import type { Storage } from '../documents/storage'

/**
 * The papers BO-94's checkpoints file (issue #28): the adviser's suitability report on client 1
 * (S-A, step 3) and the five documents Corbélie Participations SAS's preparer uploaded (BO-42).
 * Invented, as every person and firm of the demo, and marked « Exemple de démonstration » on
 * every page; their text is the seed's data, in French as such papers are, never the interface's.
 * They agree with the rows the checkpoints write: the SC's statutes give Bastien Montclar's 40 %
 * on page 4, where the reading proposed it (`montclar.ts`), and the SAS's article 14 its rule of
 * two signatories. Dated from their row's day (the issue, the extract, the minutes, the update of
 * the SAS's statutes), so that none looks months old; the SC's statutes keep their own day. Their
 * size, digest and page count are the rows', and their bytes are written under the keys.
 */
export const CHECKPOINT_DOCUMENT_KEYS = [
  'demo/checkpoints/client-1-suitability-report.pdf',
  'demo/checkpoints/montclar-kbis.pdf',
  'demo/checkpoints/montclar-statuts-sas.pdf',
  'demo/checkpoints/montclar-table-de-capitalisation.pdf',
  'demo/checkpoints/montclar-pv-nomination.pdf',
  'demo/checkpoints/montclar-statuts-sc.pdf',
  'demo/checkpoints/montclar-identite-hugues.pdf',
  'demo/checkpoints/montclar-identite-aurelie.pdf',
  'demo/checkpoints/montclar-identite-bastien.pdf',
  'demo/checkpoints/montclar-autocertification.pdf',
] as const
/**
 * The papers J7's start adds to Corbélie's file (`institutional-run.ts`), beside the checkpoint's:
 * the items the rules ask that the checkpoint leaves to provide (its accounts, the declaration of
 * its beneficial owners, its share register, its account, the origin of the funds).
 */
export const J7_DOCUMENT_KEYS = [
  'demo/parcours/montclar-comptes-annuels.pdf',
  'demo/parcours/montclar-declaration-beneficiaires.pdf',
  'demo/parcours/montclar-registre-titres.pdf',
  'demo/parcours/montclar-releve-bancaire.pdf',
  'demo/parcours/montclar-origine-des-fonds.pdf',
] as const
export type CheckpointDocumentKey =
  | (typeof CHECKPOINT_DOCUMENT_KEYS)[number]
  | (typeof J7_DOCUMENT_KEYS)[number]

/** The papers' own tag, the seed's words as their text is (rule 9's « Exemple de démonstration »). */
export const EXAMPLE = 'Exemple de démonstration'
/** A day in Paris, in words (« 18 novembre 2026 »), `days` before `issued`. */
export const dayOf = (issued: Date, days = 0) =>
  new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Europe/Paris' }).format(
    new Date(issued.getTime() - days * 86_400_000),
  )
const SAS = 'Corbélie Participations SAS'
const SC = 'SC Montclar Patrimoine'
const SEAT = '8 quai de la Démonstration, 69002 Lyon'
/** Visibly fictitious registration numbers, as the seed's firms have (999 …). */
const RCS_SAS = '999 400 101 R.C.S. Lyon'
const RCS_SC = '999 400 102 R.C.S. Lyon'

export const text = (value: string): Block => ({ kind: 'text', runs: [{ text: value }] })
export const article = (title: string, ...paragraphs: string[]): Block[] => [
  { kind: 'heading', text: title },
  ...paragraphs.map(text),
]
export const pairs = (rows: [string, string][]): Block => ({
  kind: 'pairs',
  rows: rows.map(([label, value]) => ({ label, value: [{ text: value }] })),
})
/** The tag on top of every paper: it is not a real one. */
const marked = (blocks: Block[]): Block[] => [
  { kind: 'tag', text: EXAMPLE },
  text(
    'Document fictif établi pour la démonstration : aucune des personnes ni des sociétés citées n’existe.',
  ),
  ...blocks,
]

export function paper(
  title: string,
  at: Date,
  issuer: string,
  blocks: Block[],
  logo = false,
): PageDocument {
  return {
    title,
    language: 'fr',
    at,
    header: { first: issuer, next: `${title} · ${EXAMPLE}` },
    footer: [`${EXAMPLE}. Données fictives, aucune opération réelle.`],
    pageLabel: (n, total) => `Page ${n} sur ${total}`,
    blocks: marked(blocks),
    logo,
  }
}

/** The adviser's report (S-A, step 3), on the firm's paper: the firm's own, not 1vest's. */
const suitabilityReport = (issued: Date) =>
  paper('Rapport d’adéquation', issued, 'Hélianthe Patrimoine · Lyon', [
    { kind: 'title', text: 'Rapport d’adéquation' },
    pairs([
      ['Client', 'Mme Camille VASSEUR, née le 12/04/1966 à Lyon'],
      ['Conseiller', 'Julien Abadie, Hélianthe Patrimoine (CIF, ORIAS 00 000 000)'],
      ['Placement', '1vest Capital Europe 3, part A'],
      ['Montant', '20 000 €, frais d’entrée de 2 %'],
      ['Date', dayOf(issued)],
    ]),
    ...article(
      'Votre situation et vos objectifs',
      'Vous souhaitez placer une partie de votre épargne disponible sur un horizon long, d’au moins huit ans, en sachant que le rachat de vos parts n’est possible qu’une fois par mois et peut être plafonné : vous n’êtes pas assuré de récupérer votre argent au moment où vous le souhaitez.',
      'Ce placement représente moins de 10 % de votre patrimoine financier. Vos besoins de liquidité à court terme sont couverts par ailleurs.',
    ),
    ...article(
      'Votre connaissance et votre expérience',
      'Vous détenez des fonds de capital-investissement depuis plusieurs années et vous avez lu le document d’informations clés du fonds avec votre conseiller.',
    ),
    ...article(
      'Notre recommandation',
      'Au regard de vos objectifs, de votre horizon et de votre capacité à supporter une perte, nous considérons que la souscription de 20 000 € dans ce fonds vous est adaptée.',
      'Vous pouvez perdre tout ou partie du capital investi, et la performance passée ne préjuge pas de la performance future.',
    ),
    ...article('Signature', 'Julien Abadie, conseiller en investissements financiers.'),
  ])

/** The registration extract: Hugues Montclar's powers as president rest on it (BO-42). */
const kbis = (issued: Date) =>
  paper('Extrait Kbis', issued, 'Greffe du tribunal de commerce de Lyon (fictif)', [
    { kind: 'title', text: 'Extrait d’immatriculation principale au registre du commerce' },
    text(`À jour au ${dayOf(issued, 2)}.`),
    { kind: 'heading', text: 'Identification de la personne morale' },
    pairs([
      ['Immatriculation', RCS_SAS],
      ['Dénomination', 'CORBÉLIE PARTICIPATIONS'],
      ['Forme juridique', 'Société par actions simplifiée'],
      ['Capital social', '2 000 000,00 euros'],
      ['Adresse du siège', SEAT],
      ['Activité', 'Prise de participations, gestion de portefeuille de valeurs mobilières'],
      ['Durée', '99 ans à compter de l’immatriculation'],
    ]),
    { kind: 'heading', text: 'Gestion, direction, administration' },
    // BO-42's « Registres »: both officers, as the register writes them. Her powers rest on the
    // minutes, which compliance has not accepted yet; his on this extract.
    pairs([
      ['Président', 'M. Hugues MONTCLAR'],
      ['Directeur général', 'Mme Aurélie MONTCLAR'],
    ]),
  ])

/** The SAS's statutes: article 14, two signatories jointly (the holder's signature rule). */
const statutesSas = (issued: Date) =>
  paper('Statuts de la SAS', issued, `${SAS} · ${RCS_SAS}`, [
    { kind: 'title', text: `Statuts de ${SAS}` },
    text(`Mis à jour le ${dayOf(issued, 30)}.`),
    ...article('Article 1 – Forme', 'La société est une société par actions simplifiée.'),
    ...article('Article 2 – Dénomination', `La société a pour dénomination ${SAS}.`),
    ...article(
      'Article 3 – Objet',
      'La société a pour objet la prise de participations dans toutes sociétés et la gestion d’un portefeuille de valeurs mobilières.',
    ),
    ...article('Article 4 – Siège', `Le siège est fixé au ${SEAT}.`),
    ...article(
      'Article 7 – Capital social',
      'Le capital social est fixé à 2 000 000 euros, divisé en 20 000 actions de 100 euros chacune, entièrement libérées.',
    ),
    ...article(
      'Article 12 – Président',
      'La société est représentée à l’égard des tiers par un président, personne physique ou morale, associé ou non.',
    ),
    ...article(
      'Article 13 – Directeur général',
      'Sur proposition du président, les associés peuvent nommer un directeur général, qui dispose des mêmes pouvoirs que le président à l’égard des tiers.',
    ),
    ...article(
      'Article 14 – Engagement de la société',
      'Tout engagement de la société d’un montant supérieur à 100 000 euros, et toute souscription de parts ou d’actions d’un fonds d’investissement, requiert la signature conjointe de deux des dirigeants mentionnés aux articles 12 et 13.',
    ),
  ])

/** Who holds the SAS's capital: the SC 80 %, Hugues Montclar 20 % (BO-42's graph). */
const capTable = (issued: Date) =>
  paper('Table de capitalisation', issued, `${SAS} · ${RCS_SAS}`, [
    { kind: 'title', text: `Table de capitalisation de ${SAS}` },
    text(`Au ${dayOf(issued, 1)}, certifiée par le président.`),
    {
      kind: 'table',
      columns: [
        { label: 'Associé', width: 330 },
        { label: 'Actions', width: 168, align: 'right' },
        { label: 'Capital et droits de vote', width: 168, align: 'right' },
      ],
      rows: [
        [{ text: SC }, { text: '16 000' }, { text: '80 %' }],
        [{ text: 'M. Hugues MONTCLAR' }, { text: '4 000' }, { text: '20 %' }],
        [{ text: 'Total' }, { text: '20 000' }, { text: '100 %' }],
      ],
    },
    text(`Fait à Lyon, le ${dayOf(issued, 1)}. Hugues Montclar, président.`),
  ])

/** Aurélie Montclar named chief executive: her powers wait for compliance (BO-42). */
const appointment = (issued: Date) =>
  paper('Procès-verbal de nomination', issued, `${SAS} · ${RCS_SAS}`, [
    { kind: 'title', text: 'Procès-verbal des décisions collectives des associés' },
    text(`Du ${dayOf(issued, 30)}, au siège social.`),
    pairs([
      ['Associés présents', `${SC}, représentée par M. Hugues MONTCLAR ; M. Hugues MONTCLAR`],
      ['Capital représenté', '100 %'],
    ]),
    ...article(
      'Première décision – Nomination d’une directrice générale',
      'Sur proposition du président, les associés nomment Mme Aurélie MONTCLAR directrice générale de la société, pour une durée indéterminée, avec les pouvoirs que lui confère l’article 13 des statuts.',
      'Mme Aurélie MONTCLAR a déclaré accepter ces fonctions.',
    ),
    ...article(
      'Pouvoirs',
      'Tous pouvoirs sont donnés au porteur d’une copie du présent procès-verbal pour accomplir les formalités.',
    ),
    text('Le président, Hugues Montclar.'),
  ])

/**
 * The SAS's tax self-certification, signed on paper by its president before INV-65 put the form
 * online: a passive non-financial entity resident in France, its two declared beneficial owners
 * (`montclar.ts`, BO-42 « Déclaration de l'entité ») as the persons who control it. The numbers are
 * visibly fictitious, as the register's (999 …).
 */
const selfCertification = (issued: Date) =>
  paper('Auto-certification fiscale', issued, `${SAS} · ${RCS_SAS}`, [
    { kind: 'title', text: 'Auto-certification de résidence fiscale – entité (FATCA et CRS)' },
    pairs([
      ['Entité', SAS],
      ['Siège', SEAT],
      ['Résidence fiscale', 'France'],
      ['Numéro fiscal', '999 400 101'],
      ['Entité américaine', 'Non'],
      ['Statut CRS', 'Entité non financière passive'],
    ]),
    ...article(
      'Personnes qui contrôlent l’entité',
      'Hugues MONTCLAR, résidence fiscale en France, numéro fiscal 99 99 999 999 001, bénéficiaire effectif (68 %).',
      'Aurélie MONTCLAR, résidence fiscale en France, numéro fiscal 99 99 999 999 002, bénéficiaire effectif (48 %).',
    ),
    ...article(
      'Engagement',
      'Le soussigné certifie l’exactitude des informations ci-dessus et s’engage à signaler tout changement dans un délai de 30 jours.',
    ),
    text(`Fait à Lyon, le ${dayOf(issued)}. Le président, Hugues Montclar.`),
  ])

/**
 * The SC's statutes, five pages: the dismemberment of 60 % (usufruct Hugues, bare ownership
 * Aurélie) and, on page 4, Bastien Montclar's 40 %, the link the reading proposed.
 */
const statutesSc = (issued: Date) =>
  paper(`Statuts de ${SC}`, issued, `${SC} · ${RCS_SC}`, [
    { kind: 'title', text: `Statuts de ${SC}` },
    text('Société civile au capital de 1 000 000 euros. Mis à jour le 12 janvier 2026.'),
    ...article(
      'Article 1 – Forme',
      'La société est une société civile régie par les articles 1832 et suivants du Code civil.',
    ),
    ...article('Article 2 – Dénomination', `La société a pour dénomination ${SC}.`),
    ...article(
      'Article 3 – Objet',
      'La société a pour objet l’acquisition, la gestion et l’administration de tous biens et droits mobiliers, et notamment de participations dans toutes sociétés.',
    ),
    { kind: 'heading', text: 'Article 4 – Siège', breakBefore: true },
    text(`Le siège est fixé au ${SEAT}.`),
    ...article('Article 5 – Durée', 'La durée de la société est de 99 ans.'),
    ...article(
      'Article 6 – Apports',
      'Les associés ont apporté à la société une somme totale de 1 000 000 euros en numéraire.',
    ),
    { kind: 'heading', text: 'Article 7 – Capital social', breakBefore: true },
    text(
      'Le capital social est fixé à 1 000 000 euros, divisé en 10 000 parts de 100 euros chacune.',
    ),
    ...article(
      'Article 8 – Démembrement',
      'Lorsque des parts sont démembrées, l’usufruitier exerce le droit de vote aux décisions ordinaires et le nu-propriétaire aux décisions qui modifient les statuts.',
    ),
    { kind: 'heading', text: 'Article 9 – Répartition des parts', breakBefore: true },
    text('Les 10 000 parts sociales sont réparties comme suit :'),
    {
      kind: 'table',
      columns: [
        { label: 'Associé', width: 330 },
        { label: 'Parts', width: 168, align: 'right' },
        { label: 'Capital', width: 168, align: 'right' },
      ],
      rows: [
        [
          {
            text: 'Parts démembrées : usufruit de M. Hugues MONTCLAR, nue-propriété de Mme Aurélie MONTCLAR',
          },
          { text: '6 000' },
          { text: '60 %' },
        ],
        [{ text: 'M. Bastien MONTCLAR, en pleine propriété' }, { text: '4 000' }, { text: '40 %' }],
        [{ text: 'Total' }, { text: '10 000' }, { text: '100 %' }],
      ],
    },
    text(
      'Les 6 000 parts démembrées sont détenues en usufruit par M. Hugues MONTCLAR et en nue-propriété par Mme Aurélie MONTCLAR. M. Bastien MONTCLAR détient 4 000 parts en pleine propriété, soit 40 % du capital.',
    ),
    { kind: 'heading', text: 'Article 10 – Gérance', breakBefore: true },
    text('La société est gérée par M. Hugues MONTCLAR, gérant, pour une durée indéterminée.'),
    ...article(
      'Article 11 – Cession des parts',
      'Les parts ne peuvent être cédées, même entre associés, qu’avec l’agrément des associés représentant au moins les trois quarts du capital.',
    ),
  ])

/**
 * INV-64: the identity piece of each of the SAS's people, as its preparer gave it, the fields the
 * cards hold (`montclar.ts`). A copy laid out as text, with no state's emblem: not a real card.
 */
export const MONTCLAR_PIECES = {
  hugues: {
    name: 'M. Hugues MONTCLAR',
    type: 'identity_card',
    label: 'Carte nationale d’identité',
    number: 'DEMO00101',
    birthDate: '1958-03-12',
    birthPlace: 'Lyon (69)',
    expiresOn: '2031-09-08',
  },
  aurelie: {
    name: 'Mme Aurélie MONTCLAR',
    type: 'passport',
    label: 'Passeport',
    number: 'DEMO00102',
    birthDate: '1986-06-27',
    birthPlace: 'Lyon (69)',
    expiresOn: '2030-01-19',
  },
  bastien: {
    name: 'M. Bastien MONTCLAR',
    type: 'identity_card',
    label: 'Carte nationale d’identité',
    number: 'DEMO00103',
    birthDate: '1998-06-17',
    birthPlace: 'Lyon 6e (69)',
    expiresOn: '2033-03-02',
  },
} as const
const frenchDay = (iso: string) => iso.split('-').reverse().join('/')
const identityCopy = (who: keyof typeof MONTCLAR_PIECES) => (issued: Date) => {
  const piece = MONTCLAR_PIECES[who]
  return paper(`${piece.label} (copie)`, issued, 'Pièce d’identité, copie de démonstration', [
    { kind: 'title', text: `${piece.label}, copie` },
    pairs([
      ['Titulaire', piece.name],
      ['Né(e) le', frenchDay(piece.birthDate)],
      ['À', piece.birthPlace],
      ['Nationalité', 'Française'],
      ['Numéro', piece.number],
      ['Valable jusqu’au', frenchDay(piece.expiresOn)],
    ]),
    text(`Copie déposée le ${dayOf(issued)}.`),
  ])
}

/** INV-61's accounts: the SAS's last year, in short (a holding: dividends in, little else). */
const annualAccounts = (issued: Date) =>
  paper('Comptes annuels 2025', issued, SAS, [
    { kind: 'title', text: 'Comptes annuels de l’exercice clos le 31 décembre 2025' },
    pairs([
      ['Société', `${SAS}, ${RCS_SAS}`],
      ['Siège', SEAT],
      ['Total du bilan', '24 850 000 €'],
      ['Capitaux propres', '1 960 000 €'],
      ['Chiffre d’affaires', '310 000 €'],
      ['Résultat net', '1 120 000 €'],
    ]),
    text('Comptes approuvés par l’assemblée générale des associés le 18 juin 2026.'),
  ])

/** The declaration of beneficial owners filed with the register, as BO-42 reads it. */
const ownersDeclaration = (issued: Date) =>
  paper('Déclaration des bénéficiaires effectifs', issued, SAS, [
    { kind: 'title', text: 'Déclaration des bénéficiaires effectifs' },
    pairs([
      ['Société', `${SAS}, ${RCS_SAS}`],
      [
        'M. Hugues MONTCLAR',
        '68 % : 20 % en direct, 48 % par l’usufruit de SC Montclar Patrimoine',
      ],
      ['Mme Aurélie MONTCLAR', '48 % : nue-propriété des parts de SC Montclar Patrimoine'],
    ]),
    text(`Déclaration à jour au ${dayOf(issued, 3)}.`),
  ])

/** The share register: the SC's 80 % and Hugues Montclar's 20 %. */
const shareRegister = (issued: Date) =>
  paper('Registre des mouvements de titres', issued, SAS, [
    { kind: 'title', text: 'Registre des mouvements de titres (extrait)' },
    pairs([
      ['SC Montclar Patrimoine', '160 000 actions, 80 %'],
      ['M. Hugues MONTCLAR', '40 000 actions, 20 %'],
      ['Total', '200 000 actions de 10 € de nominal'],
    ]),
    text(`Extrait certifié conforme par le président le ${dayOf(issued, 1)}.`),
  ])

/** The account the commitment is paid from: a statement's header, a visibly fictitious IBAN. */
const bankHeader = (issued: Date) =>
  paper('Relevé de compte (en-tête)', issued, 'Banque de démonstration (fictive)', [
    { kind: 'title', text: 'Relevé de compte, en-tête' },
    pairs([
      ['Titulaire', SAS],
      ['Adresse', SEAT],
      ['IBAN', 'FR00 0000 0000 0000 0000 0000 000'],
      ['Période', `au ${dayOf(issued, 5)}`],
    ]),
  ])

/** The origin of the funds, as INV-66 asks it: the subsidiaries' dividends of 2026. */
const fundsOrigin = (issued: Date) =>
  paper('Attestation sur l’origine des fonds', issued, SAS, [
    { kind: 'title', text: 'Attestation sur l’origine des fonds' },
    text(
      'Les fonds de l’engagement dans 1vest Scale-up Fund IV proviennent des dividendes versés en 2026 par les sociétés du groupe Montclar, au titre de l’exercice 2025.',
    ),
    pairs([
      ['Société', `${SAS}, ${RCS_SAS}`],
      ['Signée par', 'M. Hugues MONTCLAR, président'],
      ['Le', dayOf(issued)],
    ]),
  ])

const BUILDERS: Record<CheckpointDocumentKey, (issued: Date) => PageDocument> = {
  'demo/checkpoints/client-1-suitability-report.pdf': suitabilityReport,
  'demo/checkpoints/montclar-kbis.pdf': kbis,
  'demo/checkpoints/montclar-statuts-sas.pdf': statutesSas,
  'demo/checkpoints/montclar-table-de-capitalisation.pdf': capTable,
  'demo/checkpoints/montclar-pv-nomination.pdf': appointment,
  'demo/checkpoints/montclar-statuts-sc.pdf': statutesSc,
  'demo/checkpoints/montclar-identite-hugues.pdf': identityCopy('hugues'),
  'demo/checkpoints/montclar-identite-aurelie.pdf': identityCopy('aurelie'),
  'demo/checkpoints/montclar-identite-bastien.pdf': identityCopy('bastien'),
  'demo/checkpoints/montclar-autocertification.pdf': selfCertification,
  'demo/parcours/montclar-comptes-annuels.pdf': annualAccounts,
  'demo/parcours/montclar-declaration-beneficiaires.pdf': ownersDeclaration,
  'demo/parcours/montclar-registre-titres.pdf': shareRegister,
  'demo/parcours/montclar-releve-bancaire.pdf': bankHeader,
  'demo/parcours/montclar-origine-des-fonds.pdf': fundsOrigin,
}

export type CheckpointPdf = {
  bytes: Buffer
  sizeBytes: number
  sha256: string
  pageCount: number
  /** The page each block of the document is on, the tag and its sentence first. */
  placement: number[]
}

/** The last papers rendered, by key and day: a restore renders each once. */
const rendered = new Map<string, Promise<CheckpointPdf>>()

/**
 * The day a paper is issued, at 09:00 UTC on its day in Paris: two restores of one day render
 * the same bytes, so that a restore rolled back leaves in the bucket the bytes its rows name.
 */
const issuedOn = (at: Date) =>
  new Date(`${at.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })}T09:00:00.000Z`)

/** A checkpoint's paper, as it is laid out before rendering, issued on `issued`'s day. */
export const checkpointPaper = (key: CheckpointDocumentKey, issued: Date): PageDocument =>
  BUILDERS[key](issuedOn(issued))

/**
 * A checkpoint's paper, rendered: the same bytes for the same key and day, nothing of the clock
 * entering the file. A failed render is not kept.
 */
export function checkpointPdf(key: CheckpointDocumentKey, issued: Date): Promise<CheckpointPdf> {
  const id = `${key}@${issuedOn(issued).toISOString()}`
  let pdf = rendered.get(id)
  if (!pdf) {
    if (rendered.size > 24) rendered.clear()
    pdf = renderPdf(checkpointPaper(key, issued)).then((r) => {
      const bytes = Buffer.from(r.bytes)
      return {
        bytes,
        sizeBytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        pageCount: r.pages,
        placement: r.placement,
      }
    })
    pdf.catch(() => rendered.delete(id))
    rendered.set(id, pdf)
  }
  return pdf
}

/**
 * A document row's file, issued on the row's day: its key, size, digest and pages as the paper
 * renders, and its bytes written under the key in the restore's transaction, over the last
 * restore's (`replace`, as the signed form). Without a bucket, the row still says what it holds.
 */
export async function checkpointFile(
  key: CheckpointDocumentKey,
  issued: Date,
  storage: Storage | null,
) {
  const pdf = await checkpointPdf(key, issued)
  if (storage) await storage.write(key, pdf.bytes, 'application/pdf', true)
  return {
    storageKey: key,
    mimeType: 'application/pdf',
    sizeBytes: pdf.sizeBytes,
    sha256: pdf.sha256,
    pageCount: pdf.pageCount,
    createdAt: issued,
  }
}
