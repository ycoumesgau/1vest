import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-63 « Importer un fichier » as the server renders it (D3 v151 `BO-63-import`,
// `BO-63-import-etats`), `core`'s read stood in for: the choice of a report, the reading, nothing
// read, and the lines read to check and keep.
const read = vi.hoisted(() => ({ fundHoldings: vi.fn(), locale: 'fr' as 'fr' | 'en' }))
vi.mock('../../../../../../lib/holdings', async (actual) => ({
  ...(await actual<typeof import('../../../../../../lib/holdings')>()),
  fundHoldings: read.fundHoldings,
}))
vi.mock('../../../../../../lib/say', async () => {
  const { formatsOf } = await import('../../../../../../lib/formats')
  return { words: async () => ({ ...formatsOf(read.locale), me: null }) }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../actions', () => ({
  startImportAction: () => undefined,
  keepImportAction: () => undefined,
  abandonImportAction: () => undefined,
}))

const { default: Import63 } = await import('./page')

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const doc = (id: string, periodEnd: string | null, over: Record<string, unknown> = {}) => ({
  id,
  title: `Document ${id}`,
  category: 'periodic_report',
  periodEnd,
  keptAt: null,
  ...over,
})
const fund = (over: Record<string, unknown> = {}) => ({
  fund: { id: FUND, name: 'Qorval Patrimoine 2020', shortName: 'QP 2020' },
  asOf: '2025-12-31',
  items: [],
  documents: [
    doc('old', '2025-06-30'),
    doc('new', '2026-06-30'),
    doc('kept', '2025-12-31', { keptAt: '2026-01-15T10:00:00.000Z' }),
    doc('dici', null, { category: 'kid' }),
  ],
  reports: [],
  countries: [],
  import: null,
  readings: { cap: 30, reached: false },
  ...over,
})
const readLine = (name: string, over: Record<string, unknown> = {}) => ({
  name,
  sector: 'Smart City',
  country: 'Allemagne',
  weightBp: 1850,
  activity: 'Véhicules autonomes',
  page: 3,
  pageLast: null,
  doubt: null,
  ...over,
})
const lines = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  documentId: 'new',
  state: 'read',
  startedAt: '2026-12-01T10:00:00.000Z',
  asOf: '2026-06-30',
  basis: { basis: 'portfolio_value', page: 2, text: 'en % de la valeur du portefeuille' },
  lines: [
    readLine('Wilavald', { pageLast: 4 }),
    readLine('Agrivane', { weightBp: null, country: null, doubt: 'name' }),
    readLine('Elvecland', { weightBp: null, country: null }),
  ],
  replaces: {
    count: 0,
    importedAt: null,
    corrected: 0,
    correctedNames: [],
    added: 0,
    retouchedNames: [],
    documentId: null,
  },
  ...over,
})

const page = async (query: Record<string, string> = {}) => {
  const markup = renderToStaticMarkup(
    await Import63({ params: Promise.resolve({ id: FUND }), searchParams: Promise.resolve(query) }),
  )
  return { markup, text: markup.replace(/<[^>]+>/g, ' ').replace(/[ \t\n ]+/g, ' ') }
}

beforeEach(() => {
  read.fundHoldings.mockReset()
  read.locale = 'fr'
})

describe('BO-63 import, 1. « Choisir le document »', () => {
  it('the reports newest first, the older one closed, the one imported dated', async () => {
    read.fundHoldings.mockResolvedValue(fund())
    const { markup, text } = await page()
    expect(text.includes('Participations de Qorval Patrimoine 2020')).toBe(true)
    const order = ['Rapport périodique au 30/06/2026', 'au 31/12/2025', 'au 30/06/2025'].map((t) =>
      text.indexOf(t),
    )
    expect(order.every((at, i) => at > 0 && (i === 0 || at > (order[i - 1] ?? 0)))).toBe(true)
    // Not a report: not offered.
    expect(text.includes('Document dici')).toBe(false)
    expect(text.includes('Plus ancien que les lignes actuelles, au 31/12/2025')).toBe(true)
    expect(text.includes('Déjà importé le 15/01/2026')).toBe(true)
    // Never imported, after the lines: its lines are added at its date (D3 v157, 3).
    expect(text.includes('Jamais importé : ses lignes s’ajouteront, à la date du 30/06/2026')).toBe(
      true,
    )
    expect(text.split('Jamais importé').length).toBe(2)
    const radio = (id: string) => markup.match(new RegExp(`<input[^>]*value="${id}"[^>]*>`))?.[0]
    expect(/\sdisabled/.test(radio('old') ?? '')).toBe(true)
    expect(/\schecked/.test(radio('new') ?? '')).toBe(true)
    expect(/\schecked/.test(radio('kept') ?? '')).toBe(false)
    expect(text.includes('Lire le document')).toBe(true)
    // The deposit panel of « Documents », on this fund.
    expect(markup.includes(`href="/documents?fonds=${FUND}&amp;deposer=1"`)).toBe(true)
  })

  it('a fund with no report says where one is published, and reads nothing (D3 v157, 3 bis)', async () => {
    read.fundHoldings.mockResolvedValue(
      fund({ documents: [doc('dici', null, { category: 'kid' })] }),
    )
    const { markup, text } = await page()
    expect(markup.includes('name="document"')).toBe(false)
    expect(text.includes('Lire le document')).toBe(false)
    expect(text.includes('Aucun rapport publié pour ce fonds')).toBe(true)
    expect(
      text.includes(
        'Un rapport se publie d’abord dans « Documents », puis s’importe ici. Vous pouvez aussi ajouter les participations à la main, d’après un document publié.',
      ),
    ).toBe(true)
    expect(text.includes('Publier un rapport dans « Documents »')).toBe(true)
    // The deposit panel of « Documents », on this fund.
    expect(markup.includes(`href="/documents?fonds=${FUND}&amp;deposer=1"`)).toBe(true)
    expect(markup.includes(`href="/fonds/${FUND}/participations?ajouter=1"`)).toBe(true)
  })

  it('the day’s readings spent: said, and « Lire le document » shut (D3 v157, 4)', async () => {
    read.fundHoldings.mockResolvedValue(fund({ readings: { cap: 30, reached: true } }))
    const { markup, text } = await page()
    expect(text.includes('Plus de lecture automatique aujourd’hui')).toBe(true)
    expect(
      text.includes(
        'Votre compte a fait les 30 lectures automatiques permises par jour dans cette démonstration. Elles reprennent demain. En attendant, ajoutez les participations à la main.',
      ),
    ).toBe(true)
    const button = markup.match(/<button[^>]*>Lire le document/)?.[0] ?? ''
    expect(/\sdisabled/.test(button)).toBe(true)
    expect(button.includes('aria-describedby="bo63-cap"')).toBe(true)
    expect(markup.includes('id="bo63-cap"')).toBe(true)
    // Not spent: open, and nothing said.
    read.fundHoldings.mockResolvedValue(fund())
    const open = await page()
    expect(open.text.includes('Plus de lecture automatique')).toBe(false)
    expect(/\sdisabled/.test(open.markup.match(/<button[^>]*>Lire le document/)?.[0] ?? '')).toBe(
      false,
    )
  })

  it('a report of unknown period comes after the dated ones, and is not chosen first', async () => {
    read.fundHoldings.mockResolvedValue(
      fund({
        documents: [doc('undated', null, { title: 'Rapport CAC' }), doc('new', '2026-06-30')],
      }),
    )
    const { markup, text } = await page()
    expect(text.indexOf('Rapport périodique au 30/06/2026') < text.indexOf('Rapport CAC')).toBe(
      true,
    )
    const radio = (id: string) => markup.match(new RegExp(`<input[^>]*value="${id}"[^>]*>`))?.[0]
    expect(/\schecked/.test(radio('new') ?? '')).toBe(true)
    expect(/\schecked/.test(radio('undated') ?? '')).toBe(false)
  })

  it('a refusal of `core` comes back over the choice', async () => {
    read.fundHoldings.mockResolvedValue(fund())
    const { text } = await page({ erreur: 'invalid.documentId.before_report' })
    expect(text.includes('Ce rapport est plus ancien que les lignes actuelles')).toBe(true)
  })
})

describe('BO-63 import, 2. reading and nothing read', () => {
  it('the reading runs: step 2, the bar, and leaving is safe', async () => {
    read.fundHoldings.mockResolvedValue(
      fund({ import: { id: 'r1', documentId: 'new', state: 'reading', startedAt: '' } }),
    )
    const { markup, text } = await page()
    expect(markup.includes('iv-progress--indeterminate')).toBe(true)
    expect(text.includes('Vous pouvez quitter la page')).toBe(true)
    expect(text.includes('Lire le document')).toBe(false)
  })

  it('nothing read: the error, another document or back to the list', async () => {
    read.fundHoldings.mockResolvedValue(
      fund({ import: { id: 'r1', documentId: 'new', state: 'empty', startedAt: '' } }),
    )
    const { markup, text } = await page()
    expect(text.includes('Aucune participation lue dans ce document')).toBe(true)
    expect(/value="choose"[^>]*name="to">Choisir un autre document/.test(markup)).toBe(true)
    expect(/value="list"[^>]*name="to">Revenir aux participations/.test(markup)).toBe(true)
    expect(markup.includes('name="reading" value="r1"')).toBe(true)
  })
})

describe('BO-63 import, 3. « Vérifier et garder »', () => {
  it('the lines to check first, what was not read, « Garder les 3 lignes »', async () => {
    read.fundHoldings.mockResolvedValue(fund({ import: lines() }))
    const { markup, text } = await page()
    expect(text.includes('3 lignes lues dans le document')).toBe(true)
    expect(text.includes('Rapport périodique au 30/06/2026, pages 3 et 4.')).toBe(true)
    // The uncertain line comes first, with what to check and where.
    expect(text.indexOf('Agrivane') < text.indexOf('Wilavald')).toBe(true)
    // Only v151's doubt has its line; another shows the badge alone (#534, 7).
    expect(text.includes('Lecture incertaine, à vérifier')).toBe(true)
    expect(text.includes('vérifiez-le page 3')).toBe(false)
    expect(text.split('Lecture nette').length).toBe(3)
    expect(
      text.includes(
        'Pays et poids de 2 sociétés : le document ne les publie pas. Elles restent « Non publié ».',
      ),
    ).toBe(true)
    expect(text.includes('Garder les 3 lignes')).toBe(true)
    expect(text.includes('Abandonner l’import')).toBe(true)
    // Nothing to replace: the lines are added at a new date (D3 v157, 2), and the note does not
    // say lines are replaced.
    expect(text.includes('Ces lignes remplacent')).toBe(false)
    expect(text.includes('Ces 3 lignes s’ajoutent, à une nouvelle date : le 30/06/2026')).toBe(true)
    expect(
      text.includes(
        'Les participations actuelles sont au 31/12/2025 : elles restent, rien n’est remplacé. La vue par transparence des porteurs passe au 30/06/2026 dès que vous gardez les lignes.',
      ),
    ).toBe(true)
    expect(text.includes('Les lignes gardées remplacent')).toBe(false)
    expect(text.includes('L’activité en anglais est traduite ensuite')).toBe(true)
    expect(markup.includes('name="reading" value="r1"')).toBe(true)
  })

  it('what keeping replaces, and « rien de votre travail ne se perd » only when it holds', async () => {
    const replaces = {
      count: 8,
      importedAt: '2026-11-25T10:00:00.000Z',
      corrected: 0,
      correctedNames: [],
      added: 0,
      retouchedNames: [],
      documentId: 'new',
    }
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ replaces }) }))
    const same = await page()
    expect(same.text.includes('Ces lignes remplacent les 8 lignes au 30/06/2026')).toBe(true)
    expect(same.text.includes('Les lignes gardées remplacent celles du 30/06/2026')).toBe(true)
    expect(same.text.includes('Importées le 25/11/2026 depuis le même document.')).toBe(true)
    for (const other of [
      { corrected: 1, correctedNames: ['Wilavald'], retouchedNames: ['Wilavald'] },
      { added: 1, retouchedNames: ['Elvecland'] },
      { documentId: 'old' },
    ]) {
      read.fundHoldings.mockResolvedValue(
        fund({ import: lines({ replaces: { ...replaces, ...other } }) }),
      )
      const { text } = await page()
      expect(text.includes('Ces lignes remplacent les 8 lignes')).toBe(true)
      expect(text.includes('rien de votre travail ne se perd')).toBe(false)
    }
  })

  it('names three lines retouched, then « et N autres », once more than three were (D3 v159, 7)', async () => {
    const replaces = {
      count: 8,
      importedAt: '2026-11-25T10:00:00.000Z',
      corrected: 3,
      correctedNames: ['Vorilore', 'Tanizor', 'Lunoris'],
      added: 2,
      retouchedNames: ['Vorilore', 'Tanizor', 'Elvecland', 'Lunoris', 'Tesquil'],
      documentId: 'new',
    }
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ replaces }) }))
    const { markup, text } = await page()
    expect(markup.includes('iv-banner--warning')).toBe(true)
    expect(
      text.includes(
        'Ces lignes remplacent les 8 lignes au 30/06/2026, dont 5 retouchées à la main Vorilore, Tanizor, Elvecland et 2 autres ont été corrigées ou ajoutées à la main. En gardant l’import, ce travail se perd : les lignes lues prennent leur place. Comparez avant de garder, et corrigez de nouveau après si besoin. Le journal d’audit garde les anciennes valeurs, ligne par ligne.',
      ),
    ).toBe(true)
    expect(text.includes('Lunoris')).toBe(false)
    read.fundHoldings.mockResolvedValue(
      fund({
        import: lines({
          replaces: {
            ...replaces,
            added: 1,
            retouchedNames: ['Vorilore', 'Tanizor', 'Elvecland', 'Lunoris'],
          },
        }),
      }),
    )
    const four = await page()
    expect(
      four.text.includes(
        'Vorilore, Tanizor, Elvecland et une autre ont été corrigées ou ajoutées à la main.',
      ),
    ).toBe(true)
    // In English too, with the count and the singular (the keys' placeholders).
    read.locale = 'en'
    expect(
      (await page()).text.includes(
        'Vorilore, Tanizor, Elvecland and one other were corrected or added by hand.',
      ),
    ).toBe(true)
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ replaces }) }))
    expect(
      (await page()).text.includes(
        'Vorilore, Tanizor, Elvecland and 2 others were corrected or added by hand. By keeping the import, this work is lost',
      ),
    ).toBe(true)
  })

  it('names the lines a person changed, which keeping loses (D3 v157, 1)', async () => {
    const replaces = {
      count: 8,
      importedAt: '2026-11-25T10:00:00.000Z',
      corrected: 2,
      correctedNames: ['Vorilore', 'Tanizor'],
      added: 1,
      // Three lines retouched: every name is given, as v157 draws (D3 v159, 7).
      retouchedNames: ['Vorilore', 'Tanizor', 'Elvecland'],
      documentId: 'new',
    }
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ replaces }) }))
    const { markup, text } = await page()
    expect(markup.includes('iv-banner--warning')).toBe(true)
    expect(
      text.includes(
        'Ces lignes remplacent les 8 lignes au 30/06/2026, dont 3 retouchées à la main Vorilore et Tanizor ont été corrigées à la main, et une ligne a été ajoutée à la main. En gardant l’import, ces corrections et cet ajout se perdent : les lignes lues prennent leur place. Comparez avant de garder, et corrigez de nouveau après si besoin. Le journal d’audit garde les anciennes valeurs.',
      ),
    ).toBe(true)
    // In place of the information banner, not beside it; nor a new date.
    expect(text.includes('Les lignes gardées remplacent')).toBe(true)
    expect(text.includes('à une nouvelle date')).toBe(false)
    read.fundHoldings.mockResolvedValue(
      fund({
        import: lines({
          replaces: {
            ...replaces,
            corrected: 1,
            correctedNames: ['Tanizor'],
            added: 0,
            retouchedNames: ['Tanizor'],
          },
        }),
      }),
    )
    const one = await page()
    expect(
      one.text.includes(
        'dont 1 retouchée à la main Tanizor a été corrigée à la main. En gardant l’import, cette correction se perd :',
      ),
    ).toBe(true)
    read.fundHoldings.mockResolvedValue(
      fund({
        import: lines({
          replaces: {
            ...replaces,
            corrected: 0,
            correctedNames: [],
            added: 2,
            retouchedNames: ['Elvecland', 'Wilavald'],
          },
        }),
      }),
    )
    const added = await page()
    expect(
      added.text.includes(
        '2 lignes ont été ajoutées à la main. En gardant l’import, ces ajouts se perdent :',
      ),
    ).toBe(true)
  })

  it('a report at a new date of a fund with no line yet: no date to compare', async () => {
    read.fundHoldings.mockResolvedValue(fund({ asOf: null, import: lines() }))
    const { text } = await page()
    expect(text.includes('à une nouvelle date')).toBe(false)
  })

  it('the basis read, chosen in advance with where it is read (D3 v158, 1)', async () => {
    read.fundHoldings.mockResolvedValue(fund({ import: lines() }))
    const { markup, text } = await page()
    expect(text.includes('Les poids lus sont une part de')).toBe(true)
    expect(
      text.includes(
        'Lu page 2 du document : « en % de la valeur du portefeuille ». Changez-le seulement si la lecture s’est trompée.',
      ),
    ).toBe(true)
    expect(/aria-checked="true"[^>]*>La valeur du portefeuille/.test(markup)).toBe(true)
    expect(
      markup.includes(
        '<input type="hidden" form="bo63-keep" name="basis" value="portfolio_value"/>',
      ),
    ).toBe(true)
    expect(markup.includes('id="bo63-keep"')).toBe(true)
    // Above the lines read.
    expect(text.indexOf('Les poids lus') < text.indexOf('3 lignes lues')).toBe(true)
    const keep = markup.match(/<button[^>]*>Garder les 3 lignes/)?.[0] ?? ''
    expect(/\sdisabled/.test(keep)).toBe(false)
  })

  it('weights read without a basis: none chosen, « Garder » shut until one is (D3 v158, 2)', async () => {
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ basis: null }) }))
    const { markup, text } = await page()
    expect(
      text.includes(
        'La lecture automatique a trouvé des poids, mais pas de quoi ils sont une part. Cherchez-le dans le document, souvent en tête ou au pied du tableau du portefeuille, puis choisissez.',
      ),
    ).toBe(true)
    expect(markup.includes('aria-checked="true"')).toBe(false)
    expect(
      text.includes('Choisissez de quoi les poids sont une part pour garder les lignes.'),
    ).toBe(true)
    const keep = markup.match(/<button[^>]*>Garder les 3 lignes/)?.[0] ?? ''
    expect(/\sdisabled/.test(keep)).toBe(true)
    expect(text.includes('sans elle, les lignes ne se gardent pas')).toBe(false)
  })

  it('`core` refusing weights without a basis says it under the field (D3 v158, 3)', async () => {
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ basis: null }) }))
    const { markup, text } = await page({ erreur: 'invalid.basis.unknown' })
    expect(
      text.split(
        'Choisissez de quoi les poids sont une part : sans elle, les lignes ne se gardent pas.',
      ).length,
    ).toBe(2)
    expect(/<fieldset[^>]*aria-invalid="true"/.test(markup)).toBe(true)
    expect(markup.includes('iv-field__error')).toBe(true)
    // « Garder » open, as drawn; no banner over the page.
    const keep = markup.match(/<button[^>]*>Garder les 3 lignes/)?.[0] ?? ''
    expect(/\sdisabled/.test(keep)).toBe(false)
    expect(text.includes('pour garder les lignes.')).toBe(false)
    // The reading ended meanwhile: the banner says the refusal, nothing is lost.
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ state: 'abandoned' }) }))
    const ended = await page({ erreur: 'invalid.basis.unknown' })
    expect(ended.markup.includes('iv-banner')).toBe(true)
    expect(ended.text.includes('Le document ne dit pas de quoi ses poids sont une part')).toBe(true)
  })

  it('a reading older than the lines held: no new date announced (D3 v157, 2)', async () => {
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ asOf: '2025-06-30' }) }))
    const { text } = await page()
    expect(text.includes('à une nouvelle date')).toBe(false)
  })

  it('no weight read: no basis to check (D3 v158, 4)', async () => {
    read.fundHoldings.mockResolvedValue(
      fund({
        import: lines({
          basis: null,
          lines: [
            readLine('Wilavald', { weightBp: null }),
            readLine('Elvecland', { weightBp: null }),
          ],
        }),
      }),
    )
    const { markup, text } = await page()
    expect(text.includes('Les poids lus sont une part de')).toBe(false)
    expect(markup.includes('name="basis"')).toBe(false)
    const keep = markup.match(/<button[^>]*>Garder les 2 lignes/)?.[0] ?? ''
    expect(/\sdisabled/.test(keep)).toBe(false)
  })

  it('a weight read from a chart says where to check it, as v151 draws', async () => {
    read.fundHoldings.mockResolvedValue(
      fund({
        import: lines({ lines: [readLine('Wilavald', { doubt: 'weight_chart', page: 4 })] }),
      }),
    )
    const { text } = await page()
    expect(text.includes('Poids lu dans un graphique : vérifiez-le page 4.')).toBe(true)
  })

  it('one line read: in the singular', async () => {
    read.fundHoldings.mockResolvedValue(fund({ import: lines({ lines: [readLine('Wilavald')] }) }))
    const { text } = await page()
    expect(text.includes('1 ligne lue dans le document')).toBe(true)
    expect(text.includes('Garder la ligne')).toBe(true)
  })
})
