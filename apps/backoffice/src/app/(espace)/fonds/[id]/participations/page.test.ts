import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// BO-63 as the server renders it (D3 v154), `core`'s read stood in for: « Corriger » on a line
// added by hand (its sub, « Supprimer la ligne », the basis of a date added by hand), the
// confirmation in its two cases, and the banner after the date's last line.
const read = vi.hoisted(() => ({ fundHoldings: vi.fn(), locale: 'fr' as 'fr' | 'en' }))
vi.mock('../../../../../lib/holdings', async (actual) => ({
  ...(await actual<typeof import('../../../../../lib/holdings')>()),
  fundHoldings: read.fundHoldings,
}))
vi.mock('../../../../../lib/say', async () => {
  const { formatsOf } = await import('../../../../../lib/formats')
  return { words: async () => ({ ...formatsOf(read.locale), me: null }) }
})
vi.mock('@1vest/portal/server', () => ({ PATHS: { signIn: '/connexion' } }))
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: () => undefined,
  useRouter: () => ({ push: () => undefined }),
  useSearchParams: () => new URLSearchParams(),
}))
// The kit's Dialog opens in a layer once mounted, which a server render never shows: its words
// stand in a plain section.
vi.mock('../../../_parts/overlay', async (actual) => {
  const { createElement: h } = await import('react')
  return {
    ...(await actual<typeof import('../../../_parts/overlay')>()),
    UrlDialog: ({
      title,
      submit,
      children,
    }: {
      title: string
      submit: string
      children: unknown
    }) =>
      h(
        'section',
        { 'data-dialog': '' },
        h('h2', null, title),
        children as never,
        h('button', null, submit),
      ),
  }
})
// The kit's toast opens in its region once mounted: its title and line stand in a section.
vi.mock('../../../_parts/enter', async () => {
  const { createElement: h } = await import('react')
  return {
    EnterDone: ({ title, text, close }: { title: string; text: string; close: string }) =>
      h('section', { 'data-toast': close }, h('b', null, title), text),
  }
})
vi.mock('./actions', () => ({
  addHoldingAction: () => undefined,
  correctHoldingAction: () => undefined,
  deleteHoldingAction: () => undefined,
  retryTranslationAction: () => undefined,
}))

const { default: Page63 } = await import('./page')

const FUND = '9d675f72-3fec-49c4-a04c-f4195305cee5'
const line = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: `Ligne ${id}`,
  weightBp: 1850,
  weightBasis: 'nav',
  amount: null,
  sector: null,
  country: null,
  activity: null,
  activityEnByHand: false,
  activityEnBy: null,
  translation: null,
  isCodeName: false,
  asOf: '2026-12-31',
  sourceDocumentId: 'doc',
  sourcePage: 3,
  sourcePageLast: null,
  position: null,
  importedAt: '2026-12-01T10:00:00.000Z',
  corrected: null,
  added: { at: '2026-12-01T10:00:00.000Z', by: 'Sarah Benali' },
  ...over,
})
const fund = (
  items: ReturnType<typeof line>[],
  reports = [{ asOf: '2026-12-31', basis: 'nav' }],
) => ({
  fund: { id: FUND, name: '1vest Capital Europe 3', shortName: 'VCE 3' },
  asOf: items[0]?.asOf ?? null,
  items,
  documents: [
    {
      id: 'doc',
      title: 'Compte rendu',
      category: 'semi_annual_report',
      periodEnd: '2026-06-30',
      keptAt: null,
    },
  ],
  import: null,
  reports: [...reports, { asOf: '2026-06-30', basis: 'nav' }],
  countries: [],
})

const page = async (query: Record<string, string>) => {
  const markup = renderToStaticMarkup(
    await Page63({ params: Promise.resolve({ id: FUND }), searchParams: Promise.resolve(query) }),
  )
  return { markup, text: markup.replace(/<[^>]+>/g, ' ').replace(/[ \t\n\u00a0]+/g, ' ') }
}

beforeEach(() => {
  read.fundHoldings.mockReset()
  read.locale = 'fr'
})

describe('BO-63, a line added by hand (D3 v154)', () => {
  it('« Corriger »: the sub, « Supprimer la ligne », the basis of a date added by hand', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a'), line('b')]))
    const { markup, text } = await page({ ligne: 'a' })
    expect(text.includes('Ajoutée à la main le 01/12/2026 par Sarah B.')).toBe(true)
    expect(markup.includes(`href="/fonds/${FUND}/participations?ligne=a&amp;supprimer=1"`)).toBe(
      true,
    )
    expect(text.includes('Supprimer la ligne')).toBe(true)
    expect(text.includes('Le poids est une part de')).toBe(true)
    expect(/aria-checked="true"[^>]*>L’actif net/.test(markup)).toBe(true)
    expect(markup.includes('name="basis" value=""')).toBe(true)
    expect(text.includes('Une ligne ajoutée à la main se supprime')).toBe(true)
    expect(text.includes('Les 2 lignes')).toBe(true)
    // The caption names the report with its own date, not the date added by hand.
    expect(/Source : \S.* au 30\/06\/2026\./.test(text)).toBe(true)
    expect(text.includes('au 31/12/2026. Ces lignes')).toBe(false)
    // A line with a neighbour walks: its keys and its position.
    expect(markup.includes('iv-keys')).toBe(true)
    expect(text.includes('Ligne 1 sur 2')).toBe(true)
  })

  it('an imported line has neither « Supprimer la ligne » nor the basis', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null }), line('b')]))
    const imported = await page({ ligne: 'a', supprimer: '1' })
    expect(imported.text.includes('Supprimer la ligne')).toBe(false)
    expect(imported.text.includes('Le poids est une part de')).toBe(false)
    expect(imported.text.includes('Importée le 01/12/2026')).toBe(true)
    // A line added by hand, at a date with an imported line: deleted, but no basis to change.
    const mixed = await page({ ligne: 'b' })
    expect(mixed.text.includes('Supprimer la ligne')).toBe(true)
    expect(mixed.text.includes('Le poids est une part de')).toBe(false)
  })
})

describe('BO-63, « Supprimer la ligne ? » (D3 v154)', () => {
  it('the date keeps other lines: they stay, with their weight and basis', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a'), line('b'), line('c')]))
    const { markup, text } = await page({ ligne: 'a', supprimer: '1' })
    expect(text.includes('Supprimer la ligne ?')).toBe(true)
    expect(text.includes('« Ligne a » disparaît des participations au 31/12/2026.')).toBe(true)
    expect(text.includes('Les 2 autres lignes de cette date restent')).toBe(true)
    expect(markup.includes('name="last" value=""')).toBe(true)
    expect(text.includes('Porteurs')).toBe(false)
  })

  it('one other line: it stays, said in the singular', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a'), line('b')]))
    const { text } = await page({ ligne: 'a', supprimer: '1' })
    expect(text.includes('L’autre ligne de cette date reste, avec son poids et sa base.')).toBe(
      true,
    )
  })

  it("the date's only line: the date goes with its basis, the views go back", async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a')]))
    const { markup, text } = await page({ ligne: 'a', supprimer: '1' })
    expect(text.includes('1 ligne') && !text.includes('Les 1 lignes')).toBe(true)
    // A date's only line: nothing to walk, no keys, no arrows (D3 v154, 1).
    expect(markup.includes('iv-keys')).toBe(false)
    expect(markup.includes('Ligne suivante')).toBe(false)
    expect(
      text.includes(
        '« Ligne a » est la seule ligne au 31/12/2026. La date disparaît avec elle, et sa base, « L’actif net ».',
      ),
    ).toBe(true)
    expect(text.includes('revient aux participations au 30/06/2026')).toBe(true)
    expect(text.includes('Leur vue du fonds revient aussi au 30/06/2026.')).toBe(true)
    expect(text.includes('ajoutez-la de nouveau, à la bonne date.')).toBe(true)
    expect(markup.includes('name="last" value="1"')).toBe(true)
  })

  it("the fund's only date (D3 v155, 2): no lists, one sentence, and the toast says so", async () => {
    read.fundHoldings.mockResolvedValue({
      ...fund([line('a')]),
      reports: [{ asOf: '2026-12-31', basis: 'nav' }],
    })
    const { text } = await page({ ligne: 'a', supprimer: '1' })
    expect(text.includes('Porteurs')).toBe(false)
    expect(
      text.includes(
        '« Ligne a » est la seule ligne au 31/12/2026, et le fonds n’a aucune autre date. La date disparaît avec elle, et sa base, « L’actif net ».',
      ),
    ).toBe(true)
    expect(
      text.includes(
        'Les porteurs et les conseillers ne voient plus de participations pour ce fonds, comme avant la première ligne.',
      ),
    ).toBe(true)
    // « à la bonne date » only when another date stays (the frame's state 2 has none).
    expect(text.includes('ajoutez-la de nouveau. Elle reste dans le journal d’audit.')).toBe(true)
    expect(text.includes('à la bonne date')).toBe(false)
    // Without a weight, no basis to name.
    read.fundHoldings.mockResolvedValue({
      ...fund([line('a', { weightBp: null, weightBasis: null })]),
      reports: [{ asOf: '2026-12-31', basis: null }],
    })
    expect(
      (await page({ ligne: 'a', supprimer: '1' })).text.includes(
        '« Ligne a » est la seule ligne au 31/12/2026, et le fonds n’a aucune autre date. La date disparaît avec elle. ',
      ),
    ).toBe(true)
    read.fundHoldings.mockResolvedValue({ ...fund([], []), asOf: null, reports: [] })
    const after = await page({ fait: 'holding.deleted.last', date: '2026-12-31' })
    expect(after.text.includes('Ligne supprimée Le fonds n’a plus de participation.')).toBe(true)
  })

  it("core's refusal (D3 v155, 5): at the top of the panel, titled by what was refused", async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null }), line('b')]))
    const deleted = await page({
      ligne: 'a',
      refus: 'supprimer',
      erreur: 'conflict.wrong_status.imported',
    })
    expect(
      /id="bo63-ligne"[\s\S]*La ligne n’a pas été supprimée[\s\S]*Cette date vient d’un rapport importé[\s\S]*id="bo63-form"/.test(
        deleted.markup,
      ),
    ).toBe(true)
    // Once, in the panel: not the page's banner too.
    expect(deleted.text.split('Cette date vient d’un rapport importé').length).toBe(2)
    expect(deleted.text.includes('Supprimer la ligne')).toBe(false)
    const rebased = await page({ ligne: 'b', erreur: 'conflict.wrong_status.imported' })
    expect(rebased.text.includes('La base n’a pas été changée')).toBe(true)
    // The panel closed, the refusal goes with it.
    const closed = await page({ erreur: 'conflict.wrong_status.imported' })
    expect(closed.text.includes('La base n’a pas été changée')).toBe(false)
    // An old link whose panel is gone: the page's banner says it.
    expect(closed.text.includes('Cette date vient d’un rapport importé')).toBe(true)
  })

  it("core's refusal of a weight without a basis: under the field, not over the page (D3 v157)", async () => {
    // A date whose lines have no weight, so no basis yet.
    read.fundHoldings.mockResolvedValue(
      fund([line('a', { added: null, weightBp: null, weightBasis: null })], []),
    )
    const { markup, text } = await page({ ligne: 'a', erreur: 'invalid.weightBp.basis_unknown' })
    expect(/<fieldset[^>]*aria-invalid="true"/.test(markup)).toBe(true)
    expect(
      text.split('Choisissez de quoi le poids est une part : aucune ligne de cette date').length,
    ).toBe(2)
    expect(markup.includes('iv-banner')).toBe(false)
    // Another refusal keeps the page's banner.
    const other = await page({ ligne: 'a', erreur: 'invalid.weightBp.invalid' })
    expect(other.markup.includes('iv-banner')).toBe(true)
    // « Ajouter » comes back empty, with no date to say it at: the banner says it.
    const adding = await page({ ajouter: '1', erreur: 'invalid.weightBp.basis_unknown' })
    expect(adding.markup.includes('iv-banner')).toBe(true)
    // A line whose date has a basis has no field to say it: the banner does.
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null })]))
    const based = await page({ ligne: 'a', erreur: 'invalid.weightBp.basis_unknown' })
    expect(based.markup.includes('iv-banner')).toBe(true)
  })

  it('no confirmation for an imported line, nor without « supprimer »', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null })]))
    expect((await page({ ligne: 'a', supprimer: '1' })).text.includes('Supprimer la ligne ?')).toBe(
      false,
    )
    read.fundHoldings.mockResolvedValue(fund([line('a')]))
    expect((await page({ ligne: 'a' })).text.includes('Supprimer la ligne ?')).toBe(false)
  })

  it("after the date's last line: the list shows the previous date again", async () => {
    read.fundHoldings.mockResolvedValue({
      ...fund([line('z', { asOf: '2026-06-30', added: null })], []),
      asOf: '2026-06-30',
    })
    const { text } = await page({ fait: 'holding.deleted.last', date: '2026-12-31' })
    expect(
      text.includes(
        'Ligne supprimée Le fonds n’a plus de ligne au 31/12/2026 : la liste montre de nouveau le 30/06/2026.',
      ),
    ).toBe(true)
    // Another line of the date deleted: the title alone; closing drops `?fait=`.
    const other = await page({ fait: 'holding.deleted' })
    expect(other.text.includes('Ligne supprimée')).toBe(true)
    expect(other.text.includes('Le fonds n’a plus')).toBe(false)
    expect(other.markup.includes(`data-toast="/fonds/${FUND}/participations"`)).toBe(true)
  })

  it('a date the address bar made up, or the one still shown: the title alone', async () => {
    read.fundHoldings.mockResolvedValue({
      ...fund([line('z', { asOf: '2026-06-30', added: null })], []),
      asOf: '2026-06-30',
    })
    for (const date of ['2026-13-45', '2026-02-30', '2026-06-30']) {
      const { text } = await page({ fait: 'holding.deleted.last', date })
      expect(text.includes('Ligne supprimée')).toBe(true)
      expect(text.includes('Le fonds n’a plus')).toBe(false)
    }
  })
})

describe('BO-63, « Ajouter une participation » (D3 v151, #513)', () => {
  it('the « Corriger » panel, empty: no row to walk, « Annuler » then the held main action', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null })]))
    const { markup, text } = await page({ ajouter: '1' })
    expect(markup.includes('id="bo63-ajout-panel"')).toBe(true)
    expect(markup.includes('aria-modal="false"')).toBe(true)
    expect(markup.includes('iv-keys')).toBe(false)
    expect(text.includes('Ligne 1 sur')).toBe(false)
    expect(
      /Annuler<\/a><button type="submit" form="bo63-ajout" class="iv-button iv-button--primary" aria-disabled="true">Ajouter la participation/.test(
        markup,
      ),
    ).toBe(true)
    expect(markup.includes('aria-controls="bo63-ajout-panel"')).toBe(true)
    // The weight is optional (D3 v155, 3): the company, the date and the document are not.
    const input = (name: string) => markup.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))?.[0]
    expect(input('weight') !== undefined).toBe(true)
    expect(/\srequired/.test(input('weight') ?? '')).toBe(false)
    expect(/\srequired/.test(input('name') ?? '')).toBe(true)
    expect(text.includes('Société, date des données et document source sont obligatoires')).toBe(
      true,
    )
  })
})

describe('BO-63, the import and the translation (D3 v151, v155)', () => {
  it('« Importer un fichier » leads to the import, before « Ajouter une participation »', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null })]))
    const { markup } = await page({})
    expect(
      new RegExp(
        `href="/fonds/${FUND}/participations/import"><span[^>]*--iv-icon-upload[^>]*></span>Importer un fichier</a><a[^>]*href="/fonds/${FUND}/participations\\?ajouter=1"`,
      ).test(markup),
    ).toBe(true)
    expect(markup.includes('iv-empty')).toBe(false)
  })

  it('a fund with no line: the empty state, its two ways, and no table (D3 v155, 2)', async () => {
    read.fundHoldings.mockResolvedValue({ ...fund([], []), asOf: null, reports: [] })
    const { markup, text } = await page({})
    expect(markup.includes('iv-empty iv-box')).toBe(true)
    expect(text.includes('Aucune participation pour ce fonds')).toBe(true)
    expect(text.includes('Importez le rapport publié qui les liste')).toBe(true)
    expect(markup.split(`href="/fonds/${FUND}/participations/import"`).length).toBe(3)
    expect(markup.includes('<table')).toBe(false)
  })

  it('after « Garder les 8 lignes »: the toast, its count and date (D3 v151, 4)', async () => {
    read.fundHoldings.mockResolvedValue(fund([line('a', { added: null })]))
    const kept = await page({ fait: 'holding.imported', n: '8', date: '2026-06-30' })
    expect(
      kept.text.includes(
        '8 lignes gardées Les participations au 30/06/2026 sont à jour. La traduction anglaise de l’activité suit.',
      ),
    ).toBe(true)
    expect(kept.markup.includes(`data-toast="/fonds/${FUND}/participations"`)).toBe(true)
    const one = await page({ fait: 'holding.imported', n: '1', date: '2026-02-30' })
    expect(one.text.includes('1 ligne gardée')).toBe(true)
    expect(one.text.includes('sont à jour')).toBe(false)
    const made = await page({ fait: 'holding.imported', n: 'x' })
    expect(made.markup.includes('data-toast')).toBe(false)
  })

  it('« Activité, en anglais »: the machine’s, running, failed, a person’s (D3 v151, 5)', async () => {
    const activity = { fr: 'Logiciels', en: 'Software' }
    const states = [
      line('a', { added: null, activity }),
      line('b', { added: null, activity: { fr: 'Logiciels' }, translation: 'running' }),
      line('c', { added: null, activity: { fr: 'Logiciels' }, translation: 'failed' }),
      line('d', { added: null, activity, activityEnByHand: true }),
      line('e', {
        added: null,
        activity,
        activityEnByHand: true,
        activityEnBy: { at: '2026-12-01T10:00:00.000Z', by: 'Sarah Benali' },
      }),
      line('f', {
        added: null,
        activity,
        activityEnByHand: true,
        activityEnBy: { at: '2026-12-01T10:00:00.000Z', by: null },
      }),
    ]
    read.fundHoldings.mockResolvedValue(fund(states))
    const help = 'Traduction automatique du français, refaite tant que vous ne la réécrivez pas.'
    const machine = await page({ ligne: 'a' })
    expect(/iv-aitag[\s\S]*Traduction automatique du français/.test(machine.markup)).toBe(true)
    expect(machine.text.includes('Réessayer la traduction')).toBe(false)
    const running = await page({ ligne: 'b' })
    expect(
      /iv-spinner[\s\S]*iv-aitag[\s\S]*en cours, depuis le français/.test(running.markup),
    ).toBe(true)
    expect(running.text.includes(help)).toBe(false)
    const failed = await page({ ligne: 'c' })
    expect(failed.text.includes('La traduction automatique n’a pas abouti.')).toBe(true)
    expect(failed.markup.includes('iv-field__error')).toBe(true)
    expect(failed.text.includes('Réessayer la traduction')).toBe(true)
    expect(
      failed.text.includes('la vue par transparence en anglais montre alors le français'),
    ).toBe(true)
    const mine = await page({ ligne: 'd' })
    expect(mine.text.includes(help)).toBe(false)
    expect(mine.markup.includes('iv-aitag')).toBe(false)
    // Neither writer nor date, a line the seed marked (D3 v159, 8).
    expect(
      mine.text.includes(
        'Écrit à la main : la traduction automatique ne le remplace plus. Videz le champ pour la rendre à la machine.',
      ),
    ).toBe(true)
    // The date known, its writer not (D3 v159, 8).
    const unnamed = await page({ ligne: 'f' })
    expect(
      unnamed.text.includes(
        'Écrit à la main le 01/12/2026 : la traduction automatique ne le remplace plus. Videz le champ pour la rendre à la machine.',
      ),
    ).toBe(true)
    expect(unnamed.text.includes('Écrit par')).toBe(false)
    // In English too: the date, and the help without one.
    read.locale = 'en'
    expect(
      (await page({ ligne: 'f' })).text.includes(
        'Written by hand on 01/12/2026: the machine translation no longer replaces it.',
      ),
    ).toBe(true)
    expect(
      (await page({ ligne: 'd' })).text.includes(
        'Written by hand: the machine translation no longer replaces it.',
      ),
    ).toBe(true)
    read.locale = 'fr'
    // Who wrote it, and how to give it back to the machine (D3 v157, 5).
    const hers = await page({ ligne: 'e' })
    expect(
      hers.text.includes(
        'Écrit par Sarah B. le 01/12/2026 : la traduction automatique ne le remplace plus. Videz le champ pour la rendre à la machine.',
      ),
    ).toBe(true)
    expect(hers.markup.includes('iv-aitag')).toBe(false)
    // The table: the English under the French, nothing when there is none yet.
    expect(machine.markup.split('<span class="bo-sub" lang="en">').length).toBe(5)
    // Adding a line: the machine will translate its French.
    expect((await page({ ajouter: '1' })).text.includes(help)).toBe(true)
  })
})
