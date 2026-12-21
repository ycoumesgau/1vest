// #1247 on the adviser's side (D2 v212 `PAR-societe-signalement`): what PAR-21, PAR-26 and the
// panel « Aider … » say of a report on a company's file.
import { describe, expect, it } from 'vitest'
import { companyReturn, reportReturn } from './company-file'
import {
  blockViews,
  clientLine,
  fileBadge,
  mineFirst,
  panelBanner,
  reportLine,
  resendState,
  resentWords,
} from './company-reports'
import type { CompanyReviewSectionView, CompanyReviewView } from './core'
import { eventRows } from './lines'

const ME = '11111111-1111-4111-8111-111111111111'
const CLIENT = '22222222-2222-4222-8222-222222222222'
const COMPANY = '33333333-3333-4333-8333-333333333333'

const section = (
  key: CompanyReviewSectionView['key'],
  more: Partial<CompanyReviewSectionView> = {},
): CompanyReviewSectionView => ({
  key,
  state: 'to_confirm',
  confirmedAt: null,
  report: null,
  corrected: null,
  answer: null,
  transmittedAt: null,
  onevest: null,
  changedAt: null,
  changedBy: null,
  pending: null,
  pendingAt: null,
  pendingBy: null,
  pendingText: null,
  before: null,
  ...more,
})

const report = (field: string, at = '2026-12-15T17:40:00Z') => ({
  field,
  text: 'Les fonds viennent aussi de la trésorerie de la société.',
  at,
  documentId: null,
})

const review = (more: Partial<CompanyReviewView> = {}): CompanyReviewView => ({
  holderId: COMPANY,
  fileId: '44444444-4444-4444-8444-444444444444',
  company: 'Rouvière Participations SAS',
  signer: { name: 'Étienne Rouvière', office: 'president', clientId: CLIENT },
  householdId: null,
  status: 'draft',
  sentAt: '2026-11-28T09:00:00Z',
  resentAt: null,
  resentWhat: null,
  mine: true,
  sections: [
    section('identity', { state: 'confirmed', confirmedAt: '2026-12-15T17:31:00Z' }),
    section('ownership'),
    section('people'),
    section('tax'),
    section('funds_and_account', { state: 'reported', report: report('origin') }),
  ],
  canResend: false,
  reported: 1,
  extract: null,
  ...more,
})

const back = `/clients/${CLIENT}?signalement=${COMPANY}`
const views = (r: CompanyReviewView) => blockViews(r, { rows: {}, back, me: ME, locale: 'fr' })

describe('« Ce qui est attendu » on PAR-21 (D2 v212 1, 3 b)', () => {
  it('heads with « Erreur signalée par … », the block and when, for the adviser who answers', () => {
    expect(reportLine(review(), 'fr')).toEqual({
      title: 'Erreur signalée par Étienne Rouvière',
      meta: expect.stringContaining('bloc « Origine des fonds et compte »'),
    })
    expect(reportLine(review({ mine: false }), 'fr')).toBeNull()
  })

  it('makes one line of several reports, « 2 blocs signalés »', () => {
    const r = review()
    r.sections[0] = section('identity', { state: 'reported', report: report('nature') })
    expect(reportLine(r, 'fr')?.meta).toContain('2 blocs signalés')
  })

  it('keeps the client’s line, what he confirmed and his office', () => {
    expect(clientLine(review(), 'fr')).toEqual({
      title: 'Confirmer et signer le dossier de Rouvière Participations SAS',
      meta: expect.stringMatching(/1 bloc confirmé sur 5 · signature au titre de la présidence$/),
    })
  })

  it('heads « Ce qui est attendu » on an update too, as `core` counts it (`update_due`)', () => {
    const r = review({ status: 'update_due' })
    expect(reportLine(r, 'fr')?.title).toBe('Erreur signalée par Étienne Rouvière')
    expect(fileBadge(r)?.key).toBe('partner.cr.badge.reported')
    expect(reportLine(review({ status: 'submitted' }), 'fr')).toBeNull()
  })

  it('passes the line back to the client once sent back', () => {
    const r = review({
      resentAt: '2026-12-16T08:12:00Z',
      resentWhat: { corrected: 1, answered: 0 },
      reported: 0,
      sections: [
        section('identity', { state: 'confirmed', confirmedAt: '2026-12-15T17:31:00Z' }),
        section('ownership'),
        section('people'),
        section('tax'),
        section('funds_and_account', {
          corrected: { at: '2026-12-16T08:10:00Z', by: { userId: ME, name: 'Julien Abadie' } },
        }),
      ],
    })
    expect(reportLine(r, 'fr')).toBeNull()
    expect(clientLine(r, 'fr')?.title).toBe(
      'Confirmer la correction du dossier de Rouvière Participations SAS',
    )
    expect(clientLine(r, 'fr')?.meta).toContain('1 bloc à confirmer de nouveau, 3 à confirmer')
    expect(clientLine(r, 'fr')?.meta.startsWith('Renvoyé le 16/12/2026')).toBe(true)
    expect(fileBadge(r)?.key).toBe('partner.cr.badge.to_confirm')
    // Answers only (D2 v220 4): « … après votre réponse ».
    r.resentWhat = { corrected: 0, answered: 1 }
    expect(clientLine(r, 'fr')?.title).toBe(
      'Confirmer le dossier de Rouvière Participations SAS après votre réponse',
    )
  })

  it('says nothing of a file not with its client, and badges a reported one', () => {
    expect(clientLine(review({ status: 'company_review' }), 'fr')).toBeNull()
    expect(fileBadge(review())?.key).toBe('partner.cr.badge.reported')
    expect(fileBadge(review({ sentAt: null }))).toBeNull()
  })
})

describe('the panel « Aider … » (D2 v212 2 to 5)', () => {
  it('puts the reported block first, quoted, with « Corriger » in update mode and the answer', () => {
    const [first, ...rest] = views(review())
    expect(first).toMatchObject({
      key: 'funds_and_account',
      badge: { tone: 'warning', label: 'Erreur signalée' },
      quote: { text: expect.stringContaining('trésorerie') },
      answer: { edit: null },
      confirmCorrect: null,
      kept: null,
      register: null,
    })
    expect(first?.correct).toBe(
      `/clients/${CLIENT}/societe/${COMPANY}/origine?retour=${encodeURIComponent(back)}`,
    )
    expect(rest.map((b) => b.badge.label)).toEqual([
      'Confirmé',
      'À confirmer par le client',
      'À confirmer par le client',
      'Réservé au client',
    ])
  })

  it('opens « Corriger » under the company from its household, else disables it (v219 3)', () => {
    const signer = { name: 'Étienne Rouvière', office: 'president', clientId: null }
    const [held] = views(review({ signer, householdId: 'hh-1' }))
    expect(held?.correct).toBe(
      `/clients/${COMPANY}/societe/${COMPANY}/origine?retour=${encodeURIComponent(back)}`,
    )
    expect(held?.correctBlocked).toBeNull()
    const [none] = views(review({ signer }))
    expect(none).toMatchObject({
      correct: null,
      correctBlocked: 'Rattachez la société à un foyer pour corriger son dossier',
      answer: { edit: null },
    })
    // His client record comes first; a section with no step of the adviser has no reason.
    const [both] = views(review({ householdId: 'hh-1' }))
    expect(both?.correct?.startsWith(`/clients/${CLIENT}/societe/`)).toBe(true)
    expect(both?.correctBlocked).toBeNull()
    const r = review({ signer })
    r.sections[0] = section('tax', { state: 'reported', report: report('residence') })
    expect(views(r).find((b) => b.key === 'tax')?.correctBlocked ?? null).toBeNull()
  })

  it('gives another adviser of the firm the same actions, as `core` does (`file.fill`)', () => {
    const [first] = views(review({ mine: false }))
    expect(first?.correct).not.toBeNull()
    expect(first?.answer).toEqual({ edit: null })
    const r = review({ mine: false })
    r.sections[0] = section('identity', { state: 'reported', report: report('seat') })
    expect(views(r).find((b) => b.key === 'identity')?.register).not.toBeNull()
  })

  it('keeps the answer until « Renvoyer »: quoted, to change, « Corriger » asked first (v219 1)', () => {
    const r = review()
    r.sections[4] = section('funds_and_account', {
      state: 'reported',
      report: report('origin'),
      pending: 'answered',
      pendingAt: '2026-12-16T08:10:00Z',
      pendingBy: { userId: ME, name: 'Julien Abadie' },
      pendingText: 'L’acte de vente fait foi.',
    })
    r.canResend = true
    const [b] = views(r)
    expect(b).toMatchObject({
      badge: { tone: 'info', label: 'Réponse à renvoyer' },
      sub: 'Répondu par vous le 16/12/2026, 09:10',
      quote: { text: expect.stringContaining('trésorerie') },
      kept: {
        source: 'Votre réponse, le 16/12/2026 à 09:10 · partira avec « Renvoyer »',
        text: 'L’acte de vente fait foi.',
        note: 'Valeurs inchangées. À confirmer de nouveau par Étienne Rouvière, avec votre réponse.',
      },
      // « Modifier la réponse » reopens the window with its text; no second « Répondre ».
      answer: { edit: 'L’acte de vente fait foi.' },
      confirmCorrect:
        'Votre réponse sera retirée : Étienne Rouvière verra la correction à la place.',
    })
    expect(b?.correct).not.toBeNull()
    // The values, unchanged, as he was shown them.
    const rows = { funds_and_account: [{ key: 'origin', label: 'x', value: 'y', mark: null }] }
    expect(blockViews(r, { rows, back, me: ME, locale: 'fr' })[0]?.rows.map((x) => x.key)).toEqual([
      'origin',
    ])
    expect(panelBanner(r, ME, 'fr')).toEqual({
      tone: 'info',
      text: 'Vous avez répondu sans corriger « Origine des fonds et compte ». Renvoyez le bloc à Étienne Rouvière : seul ce bloc sera à confirmer de nouveau.',
    })
    expect(resendState(r, 'fr')?.why).toBeNull()
    // A colleague's answer is named, and the note says « la réponse ».
    r.sections[4] = {
      ...(r.sections[4] as CompanyReviewSectionView),
      pendingBy: { userId: CLIENT, name: 'Nadia Ferrand' },
    }
    expect(views(r)[0]).toMatchObject({
      sub: 'Répondu par Nadia Ferrand le 16/12/2026, 09:10',
      kept: {
        source: expect.stringMatching(/^Réponse de Nadia Ferrand, le 16\/12\/2026 à 09:10/),
        note: 'Valeurs inchangées. À confirmer de nouveau par Étienne Rouvière, avec la réponse de Nadia Ferrand.',
      },
      // v220 1 b: the window names whose answer is withdrawn.
      confirmCorrect:
        'La réponse de Nadia Ferrand sera retirée : Étienne Rouvière verra votre correction à la place.',
    })
    expect(panelBanner(r, ME, 'fr')?.text).toBe(
      'Nadia Ferrand a répondu sans corriger « Origine des fonds et compte ». Renvoyez le bloc à Étienne Rouvière : seul ce bloc sera à confirmer de nouveau.',
    )
  })

  it('says the client’s report until each block is handled, then nothing once corrected (v219 6)', () => {
    const r = review()
    r.sections[2] = section('people', { state: 'reported', report: report('pep') })
    expect(panelBanner(r, ME, 'fr')).toEqual({
      tone: 'warning',
      text: 'Étienne Rouvière signale une erreur dans 2 blocs. Corrigez-les ou répondez sans corriger, puis renvoyez-les : seuls ces blocs seront à confirmer de nouveau.',
    })
    const one = review()
    one.sections[4] = {
      ...(one.sections[4] as CompanyReviewSectionView),
      pending: 'corrected',
      pendingAt: '2026-12-16T08:10:00Z',
      pendingBy: { userId: ME, name: 'Julien Abadie' },
    }
    // Always a banner (v220 3): his own correction said, « Renvoyer » open.
    expect(panelBanner(one, ME, 'fr')).toEqual({
      tone: 'info',
      text: 'Vous avez corrigé « Origine des fonds et compte ». Renvoyez le bloc à Étienne Rouvière : seul ce bloc sera à confirmer de nouveau.',
    })
  })

  it('says how many blocks are handled and left, « Vous » only for the reader’s own (v220 3)', () => {
    const handled = (
      key: CompanyReviewSectionView['key'],
      pending: 'corrected' | 'answered' | null,
      userId = ME,
    ) =>
      section(key, {
        state: 'reported',
        report: report('pep'),
        pending,
        pendingAt: pending ? '2026-12-16T08:10:00Z' : null,
        pendingBy: pending
          ? { userId, name: userId === ME ? 'Julien Abadie' : 'Nadia Ferrand' }
          : null,
      })
    const r = review()
    r.sections[2] = handled('people', 'answered')
    r.sections[4] = handled('funds_and_account', null)
    expect(panelBanner(r, ME, 'fr')).toEqual({
      tone: 'warning',
      text: 'Étienne Rouvière signale une erreur dans 2 blocs. 1 reste à corriger ou à répondre, puis renvoyez-les : seuls ces blocs seront à confirmer de nouveau.',
    })
    expect(resendState(r, 'fr')?.why).toBe(
      'Corrigez ou répondez à chaque bloc signalé pour le renvoyer.',
    )
    r.sections[4] = handled('funds_and_account', 'answered')
    expect(panelBanner(r, ME, 'fr')?.text).toBe(
      'Vous avez répondu sans corriger 2 blocs. Renvoyez-les à Étienne Rouvière : seuls ces blocs seront à confirmer de nouveau.',
    )
    r.sections[4] = handled('funds_and_account', 'corrected')
    expect(panelBanner(r, ME, 'fr')).toEqual({
      tone: 'info',
      text: '1 bloc corrigé, 1 bloc répondu sans correction. Renvoyez-les à Étienne Rouvière : seuls ces blocs seront à confirmer de nouveau.',
    })
    r.sections[2] = handled('people', 'corrected')
    expect(panelBanner(r, ME, 'fr')?.text).toBe(
      'Vous avez corrigé 2 blocs. Renvoyez-les à Étienne Rouvière : seuls ces blocs seront à confirmer de nouveau.',
    )
    // A colleague's single correction: the count, no « Vous », and no name (v220 3).
    const lone = review()
    lone.sections[4] = handled('funds_and_account', 'corrected', 'someone-else')
    expect(panelBanner(lone, ME, 'fr')?.text).toBe(
      '1 bloc corrigé. Renvoyez le bloc à Étienne Rouvière : seul ce bloc sera à confirmer de nouveau.',
    )
    // A colleague among those who acted: the count, no « Vous ».
    r.sections[2] = handled('people', 'corrected', 'someone-else')
    expect(panelBanner(r, ME, 'fr')?.text).toBe(
      '2 blocs corrigés. Renvoyez-les à Étienne Rouvière : seuls ces blocs seront à confirmer de nouveau.',
    )
  })

  it('lists the reader’s own reports first in « Tout le cabinet » (v220 2)', () => {
    const line = (id: string, mine: boolean) => ({ id, assignee: { mine } })
    expect(
      mineFirst([line('a', false), line('b', true), line('c', false), line('d', true)]).map(
        (l) => l.id,
      ),
    ).toEqual(['b', 'd', 'a', 'c'])
  })

  it('says what left on the toast, in the history’s words (v220 4)', () => {
    expect(resentWords(0, 1, 'fr')).toBe('1 réponse sans correction')
    expect(resentWords(1, 1, 'fr')).toBe('1 bloc corrigé, 1 réponse sans correction')
    expect(resentWords(2, 0, 'fr')).toBe('2 blocs corrigés')
  })

  it('names a colleague’s correction, « par vous » being only the corrector’s', () => {
    const r = review()
    r.sections[4] = section('funds_and_account', {
      state: 'reported',
      report: report('origin'),
      pending: 'corrected',
      pendingAt: '2026-12-16T08:10:00Z',
      pendingBy: { userId: 'someone-else', name: 'Nadia Ferrand' },
      before: {
        at: '2026-11-28T09:00:00Z',
        by: { userId: ME, name: 'Julien Abadie' },
        approved: false,
        changes: [{ kind: 'bank_details', field: 'bic', before: 'X', after: 'Y' }],
      },
    })
    const [first] = views(r)
    expect(first?.badge.label).toBe('Corrigé par Nadia Ferrand')
    expect(first?.sub).toBe('Corrigé par Nadia Ferrand le 16/12/2026')
    // No value the rows word changed: the block's values as they stand, no comparison.
    expect(first?.compare).toBeNull()
  })

  it('opens the identity step in update mode too, back to the panel (20 a)', () => {
    const r = review()
    r.sections[0] = section('identity', { state: 'reported', report: report('nature') })
    const id = views(r).find((b) => b.key === 'identity')
    expect(id?.correct).toBe(
      `/clients/${CLIENT}/societe/${COMPANY}/identite?retour=${encodeURIComponent(back)}`,
    )
  })

  it('has no « Corriger » on a value read on the register: an extract, or 1vest', () => {
    const r = review()
    r.sections[0] = section('identity', { state: 'reported', report: report('seat') })
    const id = views(r).find((b) => b.key === 'identity')
    expect(id).toMatchObject({ correct: null, answer: null })
    expect(id?.register).toEqual({
      extract: `/clients/${CLIENT}/societe/${COMPANY}/identite?retour=${encodeURIComponent(back)}`,
      lines: ['registered_office'],
      text: expect.stringContaining('trésorerie'),
      documentId: null,
    })
  })

  it('offers a newer extract on the identity only, never on « Personnes »', () => {
    const r = review()
    r.sections[2] = section('people', { state: 'reported', report: report('president') })
    const people = views(r).find((b) => b.key === 'people')
    expect(people?.register?.extract).toBe('')
  })

  it('compares before and after once corrected, and opens « Renvoyer »', () => {
    const r = review({
      canResend: true,
      sections: [
        section('identity', { state: 'confirmed', confirmedAt: '2026-12-15T17:31:00Z' }),
        section('ownership'),
        section('people'),
        section('tax'),
        section('funds_and_account', {
          state: 'reported',
          report: report('origin'),
          pending: 'corrected',
          pendingAt: '2026-12-16T08:10:00Z',
          pendingBy: { userId: ME, name: 'Julien Abadie' },
          before: {
            at: '2026-11-28T09:00:00Z',
            by: { userId: ME, name: 'Julien Abadie' },
            approved: false,
            changes: [
              {
                kind: 'wealth_and_source_of_funds',
                field: 'sourceOfFunds',
                before: ['asset_sale'],
                after: ['asset_sale', 'operating_cash'],
              },
            ],
          },
        }),
      ],
    })
    const [first] = views(r)
    expect(first?.badge.label).toBe('Corrigé par vous')
    expect(first?.answer).toBeNull()
    expect(first?.compare).toEqual({
      before: { source: 'Avant, saisi par vous le 28/11/2026', value: 'Cession d’actif' },
      after: {
        source: 'Corrigé par vous le 16/12/2026, après le signalement d’Étienne Rouvière',
        value: 'Cession d’actif et trésorerie d’exploitation',
        // Only what changed is underlined (« Cession d'actif <mark>et trésorerie</mark> »).
        marked: ['Cession d’actif ', 'et trésorerie d’exploitation', ''],
      },
      rest: expect.stringContaining('Étienne Rouvière'),
    })
    expect(resendState(r, 'fr')).toEqual({ label: 'Renvoyer à Étienne Rouvière', why: null })
  })

  it('keeps « Renvoyer » off with its reason until the block changed or was answered', () => {
    expect(resendState(review(), 'fr')).toEqual({
      label: 'Renvoyer à Étienne Rouvière',
      why: 'Corrigez ou répondez à chaque bloc signalé pour le renvoyer.',
    })
    expect(panelBanner(review(), ME, 'fr')).toEqual({
      tone: 'warning',
      text: 'Étienne Rouvière signale une erreur dans « Origine des fonds et compte ». Corrigez le bloc ou répondez sans corriger, puis renvoyez-le : seul ce bloc sera à confirmer de nouveau.',
    })
  })

  it('says a block under 1vest’s check, for both sides', () => {
    const r = review()
    r.sections[4] = section('funds_and_account', {
      state: 'checking',
      transmittedAt: '2026-12-15T18:05:00Z',
    })
    const b = views(r).find((x) => x.key === 'funds_and_account')
    expect(b?.badge.label).toBe('En vérification chez 1vest')
    expect(b?.checking).toContain('Étienne Rouvière')
  })
})

describe('« Corriger » comes back to the panel (`?retour=`)', () => {
  it('takes a client’s or a household’s page with its panel, nothing else', () => {
    expect(companyReturn(back)).toBe(back)
    expect(companyReturn(`/clients/foyers/${CLIENT}?signalement=${COMPANY}`)).toBe(
      `/clients/foyers/${CLIENT}?signalement=${COMPANY}`,
    )
    // PAR-26's section opens it over the list (D2 v219 2): a report's way back, so the step
    // writes the block itself, never the drawer's draft (`saveCompanyExtract`).
    expect(companyReturn(`/clients/mises-a-jour?signalement=${COMPANY}`)).toBe(
      `/clients/mises-a-jour?signalement=${COMPANY}`,
    )
    expect(reportReturn(`/clients/mises-a-jour?signalement=${COMPANY}`)).toBe(
      `/clients/mises-a-jour?signalement=${COMPANY}`,
    )
    expect(reportReturn(`/clients/mises-a-jour?aide=${COMPANY}`)).toBeNull()
    expect(reportReturn(`/clients/mises-a-jour/x?signalement=${COMPANY}`)).toBeNull()
    expect(companyReturn(`/clients/${CLIENT}`)).toBeNull()
    expect(companyReturn(`/clients/${CLIENT}/messages?signalement=${COMPANY}`)).toBeNull()
    expect(companyReturn(`/clients/${CLIENT}?signalement=x`)).toBeNull()
    expect(companyReturn(`//evil.example/clients/${CLIENT}?signalement=${COMPANY}`)).toBeNull()
  })
})

describe('the company’s history (D2 v219 4)', () => {
  const line = (action: string, at: string, after: Record<string, unknown>, actor: string) => ({
    id: `${action}-${at}`,
    action,
    occurredAt: at,
    after,
    actorName: actor,
    // The firm's adviser writes from the partner side; the client and 1vest from theirs.
    actorSide: actor === 'Julien Abadie' ? ('partner' as const) : null,
    subject: { type: 'investor_file' as const, id: 'f' },
  })
  it('names the report, the correction and the sending back', () => {
    const lines = [
      line(
        'file.block_saved',
        '2026-12-17T09:00:00Z',
        { kind: 'wealth_and_source_of_funds' },
        'Julien Abadie',
      ),
      line(
        'company_file.report_resent',
        '2026-12-16T08:12:00Z',
        { sections: ['funds_and_account', 'people'], answered: ['people'] },
        'Julien Abadie',
      ),
      line(
        'company_file.report_answered',
        '2026-12-16T08:11:00Z',
        { section: 'people', text: 'Exact.' },
        'Julien Abadie',
      ),
      line(
        'file.block_saved',
        '2026-12-16T08:10:00Z',
        { kind: 'wealth_and_source_of_funds' },
        'Julien Abadie',
      ),
      line(
        'company_file.section_reported',
        '2026-12-15T17:40:00Z',
        { section: 'funds_and_account' },
        'Étienne Rouvière',
      ),
      line(
        'company_file.section_confirmed',
        '2026-12-15T17:31:00Z',
        { section: 'identity' },
        'Étienne Rouvière',
      ),
      line(
        'file.block_saved',
        '2026-11-28T09:00:00Z',
        { kind: 'wealth_and_source_of_funds' },
        'Julien Abadie',
      ),
    ] as unknown as Parameters<typeof eventRows>[0]
    const rows = eventRows(lines, { id: COMPANY, name: 'Rouvière', company: true }, 'fr')
    expect(rows.map((r) => [r.label, r.detail ?? null])).toEqual([
      // After « Renvoyer », a write is no correction of the report any more.
      ['Dossier client modifié', null],
      ['Renvoyé à Étienne Rouvière', '1 bloc corrigé, 1 réponse sans correction'],
      ['« Personnes » : réponse sans correction', null],
      ['« Origine des fonds et compte » corrigé', 'Origine des fonds'],
      ['Erreur signalée par Étienne Rouvière', '« Origine des fonds et compte »'],
      ['« Identité de la société » confirmé', null],
      ['Dossier client modifié', null],
    ])
    // The report's label names its author: no « Par … » under it (v219 4).
    expect(rows.map((r) => r.byInLabel === true)).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
      false,
    ])
  })

  it('says the account corrected, and nothing once 1vest answered the report', () => {
    const reported = (section: string, at: string) =>
      line('company_file.section_reported', at, { section }, 'Étienne Rouvière')
    const lines = [
      line('file.block_saved', '2027-01-20T09:00:00Z', { kind: 'identity' }, 'Julien Abadie'),
      line('entity_file.registry_retained', '2026-12-18T09:00:00Z', { reportId: 'r1' }, '1vest'),
      line(
        'company_file.report_transmitted',
        '2026-12-16T09:00:00Z',
        { section: 'identity', reportId: 'r1' },
        'Julien Abadie',
      ),
      line(
        'company_file.section_reported',
        '2026-12-15T17:40:00Z',
        { section: 'identity', field: 'seat' },
        'Étienne Rouvière',
      ),
      // The company step's account (`PUT …/entity-file/funds/account`), not a block saved.
      line(
        'entity_file.funds_account_saved',
        '2026-12-15T12:00:00Z',
        { kind: 'bank_details', what: 'iban' },
        'Julien Abadie',
      ),
      reported('funds_and_account', '2026-12-15T11:00:00Z'),
    ] as unknown as Parameters<typeof eventRows>[0]
    const rows = eventRows(lines, { id: COMPANY, name: 'Rouvière', company: true }, 'fr')
    expect(rows.map((r) => [r.label, r.detail ?? null])).toEqual([
      ['Dossier client modifié', null],
      ['Vérification de 1vest : valeur maintenue', '« Identité de la société »'],
      ['Signalement transmis à 1vest', '« Identité de la société » · Siège'],
      ['Erreur signalée par Étienne Rouvière', '« Identité de la société »'],
      ['« Origine des fonds et compte » corrigé', 'Compte de la société'],
      ['Erreur signalée par Étienne Rouvière', '« Origine des fonds et compte »'],
    ])
  })

  it('tells an answer once: not one edited since, but one a correction withdrew (v220 1 b)', () => {
    const answered = (at: string, text: string) =>
      line(
        'company_file.report_answered',
        at,
        { section: 'funds_and_account', text },
        'Julien Abadie',
      )
    const reported = line(
      'company_file.section_reported',
      '2026-12-15T17:40:00Z',
      { section: 'funds_and_account' },
      'Étienne Rouvière',
    )
    const resent = line(
      'company_file.report_resent',
      '2026-12-16T10:00:00Z',
      { sections: ['funds_and_account'], answered: ['funds_and_account'] },
      'Julien Abadie',
    )
    const edited = [
      resent,
      answered('2026-12-16T09:10:00Z', 'b'),
      answered('2026-12-16T09:00:00Z', 'a'),
      reported,
    ]
    const labels = (ls: unknown[]) =>
      eventRows(
        ls as Parameters<typeof eventRows>[0],
        { id: COMPANY, name: 'Rouvière', company: true },
        'fr',
      ).map((r) => r.label)
    expect(labels(edited)).toEqual([
      'Renvoyé à Étienne Rouvière',
      '« Origine des fonds et compte » : réponse sans correction',
      'Erreur signalée par Étienne Rouvière',
    ])
    // Withdrawn by « Corriger » (v220 1 b): the answer stays told, then the correction.
    const corrected = [
      line(
        'file.block_saved',
        '2026-12-16T09:30:00Z',
        { kind: 'wealth_and_source_of_funds' },
        'Julien Abadie',
      ),
      answered('2026-12-16T09:00:00Z', 'a'),
      reported,
    ]
    expect(labels(corrected)).toEqual([
      '« Origine des fonds et compte » corrigé',
      '« Origine des fonds et compte » : réponse sans correction',
      'Erreur signalée par Étienne Rouvière',
    ])
    // The client's own write in the block withdraws nothing.
    const own = [
      line(
        'file.block_saved',
        '2026-12-16T09:30:00Z',
        { kind: 'wealth_and_source_of_funds' },
        'Étienne Rouvière',
      ),
      answered('2026-12-16T09:00:00Z', 'a'),
      reported,
    ]
    expect(labels(own)).toContain('« Origine des fonds et compte » : réponse sans correction')
    // An answer after « Renvoyer » is a new one: the one that left stays told.
    const again = [answered('2026-12-17T09:00:00Z', 'c'), ...edited]
    expect(labels(again).filter((l) => l.endsWith('réponse sans correction'))).toHaveLength(2)
  })

  it('keeps two corrections of one block in the same minute, each with its field', () => {
    const lines = [
      line('file.block_saved', '2026-12-16T08:10:30Z', { kind: 'bank_details' }, 'Julien Abadie'),
      line(
        'file.block_saved',
        '2026-12-16T08:10:00Z',
        { kind: 'wealth_and_source_of_funds' },
        'Julien Abadie',
      ),
      line(
        'company_file.section_reported',
        '2026-12-15T17:40:00Z',
        { section: 'funds_and_account' },
        'Étienne Rouvière',
      ),
    ] as unknown as Parameters<typeof eventRows>[0]
    const rows = eventRows(lines, { id: COMPANY, name: 'Rouvière', company: true }, 'fr')
    expect(rows.map((r) => r.detail ?? null)).toEqual([
      'Compte de la société',
      'Origine des fonds',
      '« Origine des fonds et compte »',
    ])
  })

  it('says a new extract, 1vest’s asking one, and a sending written before the count', () => {
    const lines = [
      line(
        'company_file.report_resent',
        '2026-12-19T09:00:00Z',
        { sections: ['identity'] },
        'Julien Abadie',
      ),
      line(
        'file.block_saved',
        '2026-12-18T10:00:00Z',
        { kind: 'identity', extract: true },
        'Julien Abadie',
      ),
      line(
        'entity_file.registry_piece_requested',
        '2026-12-18T09:00:00Z',
        { reportId: 'r1', requestId: 'q1' },
        '1vest',
      ),
      line(
        'company_file.report_transmitted',
        '2026-12-16T09:00:00Z',
        { section: 'identity', reportId: 'r1' },
        'Julien Abadie',
      ),
      line(
        'company_file.section_reported',
        '2026-12-15T17:40:00Z',
        { section: 'identity', field: 'seat' },
        'Étienne Rouvière',
      ),
    ] as unknown as Parameters<typeof eventRows>[0]
    const rows = eventRows(lines, { id: COMPANY, name: 'Rouvière', company: true }, 'fr')
    expect(rows.map((r) => [r.label, r.detail ?? null]).slice(0, 3)).toEqual([
      ['Renvoyé à Étienne Rouvière', null],
      ['Extrait du registre déposé', null],
      ['Vérification de 1vest : nouvel extrait demandé', '« Identité de la société »'],
    ])
  })

  it('closes a report on approval, on 1vest’s answer to it, and on « Renvoyer » of its section', () => {
    const saved = (at: string) =>
      line('file.block_saved', at, { kind: 'identity' }, 'Julien Abadie')
    const reported = line(
      'company_file.section_reported',
      '2026-12-15T17:40:00Z',
      { section: 'identity' },
      'Étienne Rouvière',
    )
    const label = (more: ReturnType<typeof line>[]) =>
      eventRows(
        [saved('2027-01-20T09:00:00Z'), ...more, reported] as unknown as Parameters<
          typeof eventRows
        >[0],
        { id: COMPANY, name: 'Rouvière', company: true },
        'fr',
      )[0]?.label
    expect(label([])).toBe('« Identité de la société » corrigé')
    expect(label([line('file.approved', '2026-12-20T09:00:00Z', {}, '1vest')])).toBe(
      'Dossier client modifié',
    )
    // 1vest's answer to another report (his own INV-62) leaves this one open.
    expect(
      label([
        line('entity_file.registry_retained', '2026-12-18T09:00:00Z', { reportId: 'r9' }, 'X'),
        line(
          'company_file.report_transmitted',
          '2026-12-16T09:00:00Z',
          { section: 'identity', reportId: 'r1' },
          'Julien Abadie',
        ),
      ]),
    ).toBe('« Identité de la société » corrigé')
    // « Renvoyer » of another section leaves it open too.
    expect(
      label([
        line(
          'company_file.report_resent',
          '2026-12-17T09:00:00Z',
          { sections: ['funds_and_account'] },
          'Julien Abadie',
        ),
      ]),
    ).toBe('« Identité de la société » corrigé')
  })
})
