import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import { HOLDER_GROUPS } from './holder-groups'
import {
  hitLines,
  hitSource,
  lastPassText,
  limitBanner,
  providerBox,
  type RunLine,
  resultText,
  type ScreeningView,
  type Subject,
  scheduleEdit,
  scheduleRule,
  subjectCard,
  subjectEntry,
  subjectSub,
  triggerLines,
} from './screening'

// The words of a page, with the real catalogue and the real formats (Paris clock).
const w = { ...formatsOf('fr'), me: null }

const run = (over: Partial<RunLine> = {}): RunLine => ({
  id: 'r1',
  ranAt: '2026-11-12T08:31:00.000Z',
  provider: 'opensanctions',
  trigger: 'manual',
  subject: {
    kind: 'person',
    name: 'Gaspard Lemarié',
    civility: 'M.',
    holderId: 'h1',
    fileId: 'f1',
    fileStatus: 'approved',
    reviewOverdue: true,
  },
  by: { id: 'u1', name: 'Isabelle Kerjean', isMe: true },
  subscription: null,
  confirmedByHolder: false,
  sinceDays: null,
  hitCount: 0,
  hits: [],
  ...over,
})

const view = (over: Partial<ScreeningView['schedule']> = {}, provider = {}): ScreeningView => ({
  schedule: {
    sinceDays: 30,
    nextPassAt: null,
    lastPass: {
      id: 'p1',
      startedAt: '2026-11-12T01:00:00.000Z',
      due: 2,
      screened: 2,
      hits: 0,
      left: 0,
      interrupted: null,
      running: false,
    },
    ...over,
  },
  provider: {
    name: 'opensanctions',
    simulated: true,
    state: 'simulated',
    lastExchangeAt: '2026-11-12T08:31:00.000Z',
    lastSuccessAt: '2026-11-12T08:31:00.000Z',
    lastFailure: null,
    timeoutSeconds: 30,
    ...provider,
  },
})

const entity: Subject = {
  holderId: 'h2',
  kind: 'organisation',
  name: 'Corbélie Participations SAS',
  civility: null,
  channel: 'advised',
  firmName: 'Cabinet Lormel Conseil',
  file: {
    id: 'f2',
    status: 'approved',
    approvedAt: '2026-11-06T10:00:00.000Z',
    vigilanceLevel: 'standard',
    nextReviewAt: '2029-11-06',
    reviewOverdue: false,
  },
  lastRun: { ranAt: '2026-11-03T10:00:00.000Z', trigger: 'file_submitted', hits: 0 },
  people: [
    { name: 'Hugues Montclar', roles: ['legal_representative', 'beneficial_owner'] },
    { name: 'Aurélie Montclar', roles: ['authorised_signatory', 'beneficial_owner'] },
  ],
}

describe('BO-44 « Exécutions », a line', () => {
  it('says who relaunched it, and « (vous) » for the reader', () => {
    expect(triggerLines(run(), w)).toEqual({ title: 'Relancé', sub: 'Par Isabelle K. (vous)' })
    expect(triggerLines(run({ by: { id: 'u2', name: 'Sarah Benali', isMe: false } }), w).sub).toBe(
      'Par Sarah B.',
    )
  })

  it('says the days a scheduled run waited for, in her gender', () => {
    const odile = run({
      trigger: 'scheduled',
      by: null,
      sinceDays: 30,
      subject: { ...run().subject, civility: 'Mme' },
    })
    expect(triggerLines(odile, w).sub).toBe('Non criblée depuis 30 jours')
    expect(triggerLines({ ...odile, subject: run().subject }, w).sub).toBe(
      'Non criblé depuis 30 jours',
    )
  })

  it('names the order a subscription was screened for, « signée » only once signed', () => {
    const line = run({
      trigger: 'subscription',
      by: null,
      subscription: {
        id: 's1',
        reference: 'SOUS-2026-00041',
        status: 'under_review',
        signed: true,
      },
    })
    expect(triggerLines(line, w)).toEqual({
      title: 'Nouvelle souscription',
      sub: 'SOUS-2026-00041, signée',
    })
    const kyb = {
      ...line,
      subscription: {
        ...(line.subscription as NonNullable<RunLine['subscription']>),
        signed: false,
      },
    }
    expect(triggerLines(kyb, w).sub).toBe('SOUS-2026-00041')
  })

  it('says « Confirmé par le client » only for a file its holder confirmed', () => {
    const line = run({ trigger: 'file_submitted', by: null, ranAt: '2026-11-08T10:00:00.000Z' })
    expect(triggerLines(line, w).sub).toBe('')
    expect(triggerLines({ ...line, confirmedByHolder: true }, w).sub).toBe(
      'Confirmé par le client le 08/11/2026',
    )
  })

  it('says the subject and its file, an overdue review first', () => {
    expect(subjectSub(run().subject, w.say)).toBe('Personne, revue en retard')
    expect(subjectSub({ ...run().subject, reviewOverdue: false }, w.say)).toBe(
      'Personne, dossier validé',
    )
  })

  it('opens the match still to review, else says how the first one ended', () => {
    expect(hitLines(run(), w)).toMatchObject({ title: 'Aucune', none: true })
    const hit = {
      id: 'x1',
      decision: 'pending' as const,
      reason: null,
      decidedAt: null,
      name: 'G. Lemarie',
      scoreBp: 9100,
      example: false,
    }
    expect(hitLines(run({ hitCount: 1, hits: [hit] }), w)).toMatchObject({
      title: '1 correspondance possible',
      sub: 'À traiter',
      // With its file, which BO-43 reads the match from: without it, not found.
      href: '/conformite/correspondances/x1?dossier=f1',
    })
    const cleared = {
      ...hit,
      decision: 'cleared' as const,
      reason: 'homonyme',
      decidedAt: '2026-11-11T09:00:00.000Z',
    }
    expect(hitLines(run({ hitCount: 1, hits: [cleared] }), w).sub).toBe(
      'Écartée le 11/11/2026, homonyme',
    )
    // S-B's namesake beside a live provider's answers carries the demonstration's mark.
    expect(hitLines(run({ hitCount: 1, hits: [hit] }), w).example).toBe(false)
    expect(hitLines(run({ hitCount: 1, hits: [{ ...hit, example: true }] }), w).example).toBe(true)
  })
})

describe('BO-44 « Criblage programmé » and « Fournisseur »', () => {
  it('says the last pass: done, with nothing due, or interrupted', () => {
    expect(lastPassText(view(), w)).toEqual({
      title: '12/11/2026 à 02:00',
      sub: '2 dossiers criblés, aucune correspondance.',
      see: true,
    })
    const nothing = view({
      lastPass: {
        ...(view().schedule.lastPass as NonNullable<ScreeningView['schedule']['lastPass']>),
        due: 0,
        screened: 0,
      },
    })
    expect(lastPassText(nothing, w).sub).toBe(
      'Aucun dossier à cribler : tous l’ont été depuis moins de 30 jours.',
    )
    const cut = view({
      lastPass: {
        ...(view().schedule.lastPass as NonNullable<ScreeningView['schedule']['lastPass']>),
        due: 3,
        screened: 1,
        left: 2,
        interrupted: 'unavailable',
      },
    })
    expect(lastPassText(cut, w).sub).toBe(
      'Interrompu : le fournisseur simulé ne répondait pas. 2 dossiers restent à cribler ; ils passeront au prochain passage.',
    )
    // D3 v184 state 11, where a pass runs each night: « ils passeront la nuit prochaine ».
    const night = { nextPassAt: '2026-11-13T02:15:00.000Z' }
    expect(lastPassText(view({ ...cut.schedule, ...night }), w).sub).toBe(
      'Interrompu : le fournisseur simulé ne répondait pas. 2 dossiers restent à cribler ; ils passeront la nuit prochaine.',
    )
    // The night's ceiling reached: a limit, the files left waiting for the next night.
    const capped = (left: number) =>
      view({
        ...night,
        lastPass: {
          ...(cut.schedule.lastPass as NonNullable<ScreeningView['schedule']['lastPass']>),
          left,
          interrupted: 'quota',
        },
      })
    expect(lastPassText(capped(1), w).sub).toBe(
      'Interrompu : plafond de requêtes de la démonstration atteint. 1 dossier reste à cribler ; il passera la nuit prochaine.',
    )
    expect(lastPassText(capped(4), w).sub).toBe(
      'Interrompu : plafond de requêtes de la démonstration atteint. 4 dossiers restent à cribler ; ils passeront la nuit prochaine.',
    )
    expect(lastPassText(view({ lastPass: null }), w).title).toBe('Aucun')
    const running = view({
      lastPass: {
        ...(view().schedule.lastPass as NonNullable<ScreeningView['schedule']['lastPass']>),
        due: 5,
        screened: 2,
        left: 3,
        running: true,
      },
    })
    // D3 v184 state 16.
    expect([lastPassText(running, w).title, lastPassText(running, w).sub]).toEqual([
      'Commencé le 12/11/2026 à 02:00',
      'En cours : 2 dossiers criblés sur 5.',
    ])
  })

  it('says the rule: each night at the cron’s hour with the next pass, or when the administration runs it', () => {
    // D3 v184 state 9: 02:15 UTC is 03:15 in Paris in winter.
    expect(scheduleRule(view({ nextPassAt: '2026-11-13T02:15:00.000Z' }), w)).toEqual({
      rule: 'Chaque nuit à 03:15, chaque dossier validé qui n’a pas été criblé depuis 30 jours',
      next: '13/11/2026 à 03:15',
    })
    expect(scheduleRule(view(), w)).toEqual({
      rule: 'Au passage lancé par l’administration, chaque dossier validé qui n’a pas été criblé depuis 30 jours',
      next: null,
    })
  })

  it('offers the settings to the administrator, and says who sets them to compliance (state 9)', () => {
    const as = (staffRoles: string[]) =>
      scheduleEdit({ ...w, me: { staffRoles } as unknown as NonNullable<typeof w.me> })
    expect(as(['admin'])).toEqual({ link: 'Modifier dans les paramètres', note: null })
    expect(as(['compliance'])).toEqual({
      link: null,
      note: 'Réglé par l’administration, dans les paramètres.',
    })
  })

  it('says a failing provider, its last error and its last good exchange (state 8)', () => {
    const failed = providerBox(
      view(
        {},
        {
          state: 'failed',
          lastFailure: { at: '2026-11-12T08:35:00.000Z', reason: 'timeout' },
        },
      ),
      w,
    )
    expect(failed.badge).toEqual({ tone: 'warning', text: 'En échec' })
    expect([failed.row, failed.value]).toEqual([
      'Dernière erreur',
      '12/11/2026, 09:35 : pas de réponse en 30 secondes',
    ])
    expect(failed.sub.startsWith('Dernier échange réussi : 12/11/2026, 09:31.')).toBe(true)
    // The live provider cuts a query at its own delay; its spent ceiling is said as such.
    const live = (reason: 'timeout' | 'quota') =>
      providerBox(
        view(
          {},
          {
            state: 'failed',
            simulated: false,
            timeoutSeconds: 8,
            lastFailure: { at: '2026-11-12T08:35:00.000Z', reason },
          },
        ),
        w,
      ).value
    expect(live('timeout')).toBe('12/11/2026, 09:35 : pas de réponse en 8 secondes')
    expect(live('quota')).toBe(
      '12/11/2026, 09:35 : plafond de requêtes atteint, aucune requête n’est partie',
    )
    // The simulated provider is never called OpenSanctions.
    const simulated = providerBox(view(), w)
    expect([simulated.badge.text, simulated.name]).toEqual(['Simulé', 'Fournisseur simulé'])
  })
})

describe('the live provider’s ceilings (D3 v187 `BO-44-direct-etats`)', () => {
  const limited = (
    limits: ScreeningView['provider']['limits'],
    state: ScreeningView['provider']['state'] = 'connected',
  ) => view({}, { simulated: false, state, limits })

  it('says the day’s ceiling as a limit with when it resumes, never as a failure (state 2)', () => {
    const box = providerBox(
      limited({ dailyReachedAt: '2026-11-12T15:12:00.000Z', mineReached: false }, 'limited'),
      w,
    )
    expect(box.badge).toEqual({ tone: 'info', text: 'Limite du jour atteinte' })
    expect(box.row).toBe('Dernier échange')
    // « Listes du 11/11/2026 » under the last exchange, once a run kept the lists' date (#808).
    expect(box.sub).toBe('')
    const dated = providerBox(
      view({}, { simulated: false, state: 'limited', listsAsOf: '2026-11-11T00:54:40.000Z' }),
      w,
    )
    expect(dated.sub).toBe('Listes du 11/11/2026')
    expect(box.limit).toEqual({
      row: 'Criblages en direct',
      value: 'Reprennent demain',
      sub: 'Plafond quotidien de la démonstration atteint à 16:12. Les dossiers non criblés restent « À refaire ».',
    })
    expect(providerBox(limited({ dailyReachedAt: null, mineReached: true }), w).limit).toBe(null)
  })

  it('holds « Relancer » with the limits’ banner once the account’s share or the day’s is spent (state 1)', () => {
    expect(limitBanner(limited({ dailyReachedAt: null, mineReached: false }), undefined, w)).toBe(
      null,
    )
    expect(limitBanner(view(), undefined, w)).toBe(null)
    const mine = limitBanner(limited({ dailyReachedAt: null, mineReached: true }), undefined, w)
    expect(mine?.title).toBe('Plafond quotidien des criblages en direct atteint')
    expect(mine?.text.startsWith('Votre compte a fait les criblages en direct')).toBe(true)
    const day = limitBanner(
      limited({ dailyReachedAt: '2026-11-12T15:12:00.000Z', mineReached: false }, 'limited'),
      undefined,
      w,
    )
    expect(day?.text.startsWith('Les criblages en direct permis par jour')).toBe(true)
    // A query refused at « Lancer », the page read just before: the same banner.
    expect(limitBanner(view(), 'quota', w)?.title).toBe(
      'Plafond quotidien des criblages en direct atteint',
    )
    // The total spent is not drawn (#806): the failure says it.
    const spent = view(
      {},
      {
        simulated: false,
        state: 'failed',
        lastFailure: { at: '2026-11-12T08:35:00.000Z', reason: 'quota' },
        limits: { dailyReachedAt: null, mineReached: false },
      },
    )
    expect(limitBanner(spent, 'quota', w)).toBe(null)
  })
})

describe('BO-43 « Listes et source » (D3 v188 `BO-43-source-etats`)', () => {
  const say = w.say

  it('names a provider’s lists in plain words, the code below, and links to the entry', () => {
    const source = hitSource(
      {
        provider: 'opensanctions',
        providerEntityId: 'NK-abc 1',
        details: { lists: ['us_ofac_sdn', 'eu_fsf'] },
      },
      say,
    )
    expect([source.title, source.label]).toEqual(['Listes et source', 'Listes'])
    expect(source.lists).toEqual([
      { code: 'us_ofac_sdn', name: 'OFAC, liste SDN (États-Unis)', sub: 'us_ofac_sdn' },
      { code: 'eu_fsf', name: 'Gel des avoirs de l’Union européenne', sub: 'eu_fsf' },
    ])
    expect([source.nature, source.provider]).toEqual([
      'Entrée d’une liste publique, rapprochée par le nom',
      'OpenSanctions, API de rapprochement',
    ])
    expect(source.href).toBe('https://www.opensanctions.org/entities/NK-abc%201/')
  })

  it('keeps a list it cannot name as its code, never a guessed name; one list, singular', () => {
    const source = hitSource(
      { provider: 'opensanctions', details: { lists: ['ext_new_list_2026'] } },
      say,
    )
    expect([source.title, source.label]).toEqual(['Liste et source', 'Liste'])
    expect(source.lists).toEqual([
      {
        code: 'ext_new_list_2026',
        name: 'ext_new_list_2026',
        sub: 'Liste pas encore nommée dans la démonstration : son code, tel que le fournisseur le donne',
      },
    ])
    expect(
      hitSource({ provider: 'opensanctions', details: { lists: ['fr_tresor_gels_avoir'] } }, say)
        .lists[0]?.name,
    ).toBe('Gel des avoirs (France)')
  })

  it('says S-B’s namesake invented and links nowhere, even from the live provider', () => {
    const source = hitSource(
      {
        provider: 'opensanctions',
        providerEntityId: 'demo-namesake',
        details: { example: true, lists: ['us_ofac_sdn'] },
      },
      say,
    )
    expect([source.example, source.live, source.href, source.lists]).toEqual([
      true,
      false,
      null,
      [],
    ])
    expect([source.list, source.nature, source.provider]).toEqual([
      'Liste de démonstration',
      'Entrée inventée pour le scénario de démonstration, pas lue chez le fournisseur',
      'La démonstration, sans appel au fournisseur',
    ])
  })

  it('says every entry of the demonstration’s provider invented, as S-B’s namesake', () => {
    const source = hitSource({ provider: 'simulated', details: null }, say)
    expect([source.example, source.live, source.href, source.provider]).toEqual([
      true,
      false,
      null,
      'La démonstration, sans appel au fournisseur',
    ])
  })
})

describe('« Relancer un criblage »', () => {
  it('lists a holder in its group, with its people, its file and its last screening', () => {
    expect(subjectEntry(entity, w)).toEqual({
      value: 'h2',
      label: 'Corbélie Participations SAS',
      meta: 'Entité et 2 personnes · dossier validé · dernier criblage le 03/11/2026',
      group: 'entities',
    })
    // D0 v117: the group says a person is one; the line starts with the channel.
    const person: Subject = { ...entity, kind: 'person', channel: 'direct', people: [] }
    expect([subjectEntry(person, w).group, subjectEntry(person, w).meta]).toEqual([
      'people',
      'Direct · dossier validé · dernier criblage le 03/11/2026',
    ])
    // The picker shows these groups only: an entry in another one would not be listed.
    const shown = HOLDER_GROUPS.map((g) => g.key as string)
    expect(
      [subjectEntry(person, w).group, subjectEntry(entity, w).group].every((g) =>
        shown.includes(g),
      ),
    ).toBe(true)
    expect(shown).toEqual(['people', 'entities'])
  })

  it('shows what will be screened: the entity and its people with their roles', () => {
    const card = subjectCard(entity, w)
    expect(card.file).toBe('Validé le 06/11/2026, au niveau standard')
    expect(card.channel).toBe('')
    expect(card.last).toBe('03/11/2026, dépôt du dossier : aucune correspondance')
    expect(card.scope).toBe(
      'L’entité et ses 2 personnes : Hugues Montclar, représentant légal, bénéficiaire effectif ; Aurélie Montclar, signataire, bénéficiaire effectif',
    )
  })

  it('reads the result: the matches with roles and score, and the people with none', () => {
    const at = '2026-11-12T08:33:00.000Z'
    const hit = (id: string, name: string, scoreBp: number) => ({
      id,
      decision: 'pending' as const,
      reason: null,
      decidedAt: null,
      name,
      scoreBp,
      example: false,
    })
    const lines = [
      run({
        ranAt: at,
        subject: { ...run().subject, kind: 'organisation', name: entity.name, civility: null },
        hitCount: 1,
        hits: [hit('e1', 'Montclar Inv.', 8400)],
      }),
      run({
        ranAt: at,
        subject: { ...run().subject, name: 'Hugues Montclar' },
        hitCount: 1,
        hits: [hit('p1', 'Hugues Montclar', 9100)],
      }),
      run({ ranAt: at, subject: { ...run().subject, name: 'Aurélie Montclar' } }),
    ]
    const result = resultText(entity, lines, true, w)
    expect(result.ok).toBe(false)
    expect(result.title).toBe('2 correspondances possibles')
    expect(result.text).toBe(
      'Corbélie Participations SAS et ses 2 personnes, criblées le 12/11/2026 à 09:33. Une tâche « Revoir une correspondance » est ouverte pour le dossier, non assignée : elle porte les 2 correspondances.',
    )
    // BO-43 with the file of each match (`?dossier=`), never the bare match (not found).
    expect(result.items.map((i) => i.href)).toEqual([
      '/conformite/correspondances/e1?dossier=f1',
      '/conformite/correspondances/p1?dossier=f1',
    ])
    expect(result.items.map((i) => i.meta)).toEqual([
      'L’entité · similarité du nom 84 %',
      'Représentant légal, bénéficiaire effectif · similarité du nom 91 %',
    ])
    expect([result.clear, result.fictitious]).toEqual([
      'Aucune pour Aurélie Montclar.',
      'Entrées fictives de la démonstration.',
    ])
    // A live provider's answers are not fictitious, but S-B's namesake beside them is.
    expect(resultText(entity, lines, false, w).fictitious).toBe('')
    // State 5 draws no date of the lists, even when the live provider gave one (D3 v184).
    const dated = lines.map((l) => ({ ...l, listsAsOf: '2026-11-11T00:54:40.000Z' }))
    expect(
      resultText(entity, dated, false, w).text.startsWith(
        'Corbélie Participations SAS et ses 2 personnes, criblées le 12/11/2026 à 09:33. Une tâche',
      ),
    ).toBe(true)
    // State 4 for an entity, as drawn for a person: the same date of the lists.
    const none = dated.map((l) => ({ ...l, hitCount: 0, hits: [] }))
    expect(
      resultText(entity, none, false, w).text.startsWith(
        'Corbélie Participations SAS et ses 2 personnes, criblées le 12/11/2026 à 09:33 contre les listes du 11/11/2026.',
      ),
    ).toBe(true)
    const namesake = lines.map((l, i) =>
      i === 1 ? { ...l, hits: l.hits.map((h) => ({ ...h, example: true })) } : l,
    )
    expect(resultText(entity, namesake, false, w).fictitious).toBe(
      '« Hugues Montclar » est une correspondance inventée pour la démonstration ; les autres viennent des listes d’OpenSanctions.',
    )
  })

  it('says a person screened with no match, in her gender', () => {
    const her: Subject = {
      ...entity,
      kind: 'person',
      name: 'Odile Thévenet',
      civility: 'Mme',
      people: [],
    }
    const result = resultText(
      her,
      [run({ subject: { ...run().subject, name: her.name } })],
      true,
      w,
    )
    expect([result.ok, result.title, result.text]).toEqual([
      true,
      'Aucune correspondance',
      'Odile Thévenet, criblée le 12/11/2026 à 09:31. La ligne s’ajoute en tête des exécutions.',
    ])
  })

  it('says a match already raised and still to review, rather than « Aucune correspondance »', () => {
    const before = run({
      id: 'r0',
      ranAt: '2026-11-03T10:00:00.000Z',
      hitCount: 1,
      hits: [
        {
          id: 'x0',
          decision: 'pending',
          reason: null,
          decidedAt: null,
          name: 'G. Lemarie',
          scoreBp: 9100,
          example: false,
        },
      ],
    })
    const him: Subject = {
      ...entity,
      kind: 'person',
      civility: 'M.',
      name: 'Gaspard Lemarié',
      people: [],
    }
    const result = resultText(him, [run()], true, w, [before])
    expect([result.ok, result.title, result.items.map((i) => i.id)]).toEqual([
      false,
      'Correspondance déjà relevée',
      ['x0'],
    ])
    // D3 v184 state 15.
    expect(result.text).toBe(
      'Aucune nouvelle correspondance pour Gaspard Lemarié, criblé le 12/11/2026 à 09:31. La correspondance relevée le 03/11/2026 reste à traiter.',
    )
    // A live run says the date of the lists (#808), here and in state 4.
    const live = [{ ...run(), listsAsOf: '2026-11-11T00:54:40.000Z' }]
    expect(resultText(him, live, false, w, [before]).text).toBe(
      'Aucune nouvelle correspondance pour Gaspard Lemarié, criblé le 12/11/2026 à 09:31 contre les listes du 11/11/2026. La correspondance relevée le 03/11/2026 reste à traiter.',
    )
    expect(resultText(him, live, false, w).text).toBe(
      'Gaspard Lemarié, criblé le 12/11/2026 à 09:31 contre les listes du 11/11/2026. La ligne s’ajoute en tête des exécutions.',
    )
    expect([result.again, result.list, result.items[0]?.meta]).toEqual([
      true,
      'Correspondance à traiter',
      'Relevée le 03/11/2026 · similarité du nom 91 %',
    ])
  })
})
