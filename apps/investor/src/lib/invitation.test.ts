import { keys, type MessageKey, placeholdersOf, t } from '@1vest/i18n'
import type { Landing } from '@1vest/portal/server'
import { fill } from '@1vest/ui'
import { describe, expect, it } from 'vitest'
import {
  adminCase,
  adminsSentence,
  adviserOfLanding,
  answeredKeys,
  fundLine,
  invitationView,
  lostInvitation,
  lpChoiceKeys,
  lpFieldErrors,
  managers,
  oneLine,
  refusedOf,
  typedDay,
} from './invitation'

const landing = (over: Partial<Landing> = {}): Landing => ({
  kind: 'client_by_adviser',
  state: 'open',
  email: 'e•••@exemple-demo.fr',
  name: 'Étienne Rouvière',
  message: null,
  invitedBy: 'Julien Abadie',
  byHouse: false,
  expiresAt: '2026-12-14T09:00:00Z',
  civility: 'M.',
  firm: { name: 'Hélianthe Patrimoine', city: 'Lyon' },
  ...over,
})

describe('INV-03, what a landing shows', () => {
  it('reads each state of an adviser’s invitation, and none for an unknown link', () => {
    expect(invitationView(landing())).toBe('open')
    expect(invitationView(landing({ state: 'taken' }))).toBe('taken')
    expect(invitationView(landing({ state: 'expired' }))).toBe('expired')
    expect(invitationView(landing({ state: 'revoked' }))).toBe('revoked')
    expect(invitationView(landing({ state: 'closed' }))).toBe('closed')
    expect(invitationView(landing({ state: 'replaced' as unknown as Landing['state'] }))).toBe(
      'ended',
    )
    expect(invitationView(null)).toBe('unknown')
    expect(invitationView(null, true)).toBe('stale')
    expect(invitationView(landing(), true)).toBe('open')
  })

  it('asks an LP who completes the file while its link is open, and says it no longer works after', () => {
    expect(invitationView(landing({ kind: 'lp_by_sales' }))).toBe('lp')
    // D1 v252 `InvitationEtats`: one page whoever took it, or the order closed.
    for (const state of ['taken', 'closed'] as const)
      expect(invitationView(landing({ kind: 'lp_by_sales', state }))).toBe('lp_spent')
    // D1 v271: expired or withdrawn by 1vest, one page of its own.
    for (const state of ['expired', 'revoked'] as const)
      expect(invitationView(landing({ kind: 'lp_by_sales', state }))).toBe('lp_ended')
  })

  it('leaves a colleague’s link to its own screens (INV-72)', () => {
    expect(invitationView(landing({ kind: 'colleague_by_team_admin' }))).toBe('other')
  })

  it('names the adviser, or the house when 1vest’s staff invites', () => {
    expect(adviserOfLanding(landing(), '1vest')).toBe('Julien Abadie')
    expect(adviserOfLanding(landing({ byHouse: true, invitedBy: null }), '1vest')).toBe('1vest')
  })
})

describe('INV-03, an invitation the portal lost or core did not read (D1 v197)', () => {
  it('asks to open it again, and keeps « aucune invitation » for core’s 404 and a bare visit', () => {
    expect(lostInvitation('', true, null)).toBe(true)
    expect(lostInvitation('t', false, 503)).toBe(true)
    expect(lostInvitation('t', false, 0)).toBe(true)
    expect(lostInvitation('t', false, 404)).toBe(false)
    expect(lostInvitation('t', false, 200)).toBe(false)
    expect(lostInvitation('', false, null)).toBe(false)
  })
})

const say = (key: MessageKey, values?: Record<string, string>) =>
  values ? fill(t(key, 'fr'), values) : t(key, 'fr')
const aurelie = { name: 'Aurélie Montclar', civility: 'Mme', you: false }
const hugues = { name: 'Hugues Montclar', civility: 'M.', you: true }
const bastien = { name: 'Bastien Montclar', civility: 'M.', you: false }

describe('who administers an LP team, on the start link (D1 v271 `InvitationAdministrateur`)', () => {
  it('tells none, the invited person, or another, and keeps v252 without the list', () => {
    expect([
      adminCase([]),
      adminCase([hugues]),
      adminCase([aurelie, hugues]),
      adminCase([aurelie]),
      adminCase(undefined),
    ]).toEqual(['none', 'you', 'you', 'other', 'you'])
  })

  it('names the others who manage the team, oldest right first, with no word agreed (v275)', () => {
    const paul = { name: 'Paul Estève', civility: 'M.', you: false }
    const lea = { name: 'Léa Roux', civility: 'Mme', you: false }
    expect(adminsSentence([aurelie], say)).toBe(
      'Aurélie\u00a0Montclar gère qui a accès à l’équipe.',
    )
    expect(adminsSentence([hugues], say)).toBe('')
    expect(adminsSentence([aurelie, hugues, bastien], say)).toBe(
      'Aurélie\u00a0Montclar et Bastien\u00a0Montclar gèrent qui a accès à l’équipe.',
    )
    expect(adminsSentence([aurelie, bastien, paul], say)).toBe(
      'Aurélie\u00a0Montclar, Bastien\u00a0Montclar et Paul\u00a0Estève gèrent qui a accès à l’équipe.',
    )
    expect(adminsSentence([aurelie, bastien, paul, lea], say)).toBe(
      'Aurélie\u00a0Montclar, Bastien\u00a0Montclar et 2 autres personnes gèrent qui a accès à l’équipe.',
    )
  })

  it('chooses the texts of « Qui complète le dossier ? » by who administers', () => {
    expect(lpChoiceKeys([])).toEqual({
      take: 'inv.lp.take.help.none',
      hand: 'inv.lp.hand.help.none',
      note: 'inv.lp.take.go.note',
    })
    expect(lpChoiceKeys([hugues])).toEqual({
      take: 'inv.lp.take.help.you',
      hand: 'inv.lp.hand.help',
      note: 'inv.lp.take.go.note',
    })
    expect(lpChoiceKeys([aurelie])).toEqual({
      take: 'inv.lp.take.help.other',
      hand: 'inv.lp.hand.help.other',
      note: 'inv.lp.take.go.note.other',
    })
    expect(lpChoiceKeys(undefined)).toEqual({
      take: 'inv.lp.take.help',
      hand: 'inv.lp.hand.help',
      note: 'inv.lp.take.go.note',
    })
  })
})

describe('the page after the answer, by who manages the team now (D1 v275)', () => {
  it('chooses its texts from the tunnel’s administrators', () => {
    expect([
      answeredKeys('hand_over', []),
      answeredKeys('hand_over', [aurelie]),
      answeredKeys('hand_over', [hugues]),
      answeredKeys('hand_over', undefined),
    ]).toEqual([
      { body: 'inv.lp.handed.body.none', note: 'inv.lp.handed.note' },
      { body: 'inv.lp.handed.body.other', note: 'inv.lp.handed.note' },
      { body: 'inv.lp.handed.body', note: 'inv.lp.handed.note' },
      // Outside the group (no list): nothing that says the reader administers.
      { body: 'inv.lp.handed.body.other', note: 'inv.lp.handed.note' },
    ])
    expect([
      answeredKeys('take', [aurelie, hugues]),
      answeredKeys('take', [aurelie]),
      answeredKeys('take', undefined),
      // No one manages it (a grant ended after the answer): no claim, nobody to name.
      answeredKeys('take', []),
    ]).toEqual([
      { body: 'inv.lp.taken.body', note: 'inv.lp.taken.note' },
      { body: 'inv.lp.taken.body.other', note: 'inv.lp.taken.note.other' },
      // Outside the group (no list): the administrator unnamed (#721 point 8).
      { body: 'inv.lp.taken.body.other', note: 'inv.lp.taken.note.unnamed' },
      { body: 'inv.lp.taken.body.other', note: 'inv.lp.taken.note.none' },
    ])
  })

  it('names the others who manage the team in the caption: one, two, three, then a count', () => {
    const paul = { name: 'Paul Estève', civility: 'M.', you: false }
    const lea = { name: 'Léa Roux', civility: 'Mme', you: false }
    const caption = (admins: (typeof aurelie)[]) =>
      say(answeredKeys('take', admins).note, managers(admins))
    expect(caption([aurelie])).toBe(
      'Pour revenir plus tard, connectez-vous avec votre adresse e-mail\u00a0: un code vous y est envoyé. Pour inviter d’autres personnes, demandez à Aurélie\u00a0Montclar, qui gère l’équipe.',
    )
    expect(caption([aurelie, bastien])).toBe(
      'Pour revenir plus tard, connectez-vous avec votre adresse e-mail\u00a0: un code vous y est envoyé. Pour inviter d’autres personnes, demandez à Aurélie\u00a0Montclar ou à Bastien\u00a0Montclar, qui gèrent l’équipe.',
    )
    expect(caption([aurelie, bastien, paul])).toBe(
      'Pour revenir plus tard, connectez-vous avec votre adresse e-mail\u00a0: un code vous y est envoyé. Pour inviter d’autres personnes, demandez à Aurélie\u00a0Montclar, à Bastien\u00a0Montclar ou à Paul\u00a0Estève, qui gèrent l’équipe.',
    )
    expect(caption([aurelie, bastien, paul, lea])).toBe(
      'Pour revenir plus tard, connectez-vous avec votre adresse e-mail\u00a0: un code vous y est envoyé. Pour inviter d’autres personnes, demandez à l’une des 4 personnes qui gèrent l’équipe, par exemple Aurélie\u00a0Montclar ou Bastien\u00a0Montclar.',
    )
    expect(say(answeredKeys('take', undefined).note, managers(undefined))).toBe(
      'Pour revenir plus tard, connectez-vous avec votre adresse e-mail\u00a0: un code vous y est envoyé. Pour inviter d’autres personnes, demandez à l’administrateur de votre équipe.',
    )
    // The reader who manages the team is never among the people to ask.
    expect(managers([hugues, aurelie])).toEqual({
      first: 'Aurélie\u00a0Montclar',
      second: '',
      third: '',
      count: '1',
    })
  })

  it('holds a name, and a fund’s last word, on one line, as the frames write them', () => {
    expect(
      say('inv.lp.handed.body.other', {
        name: oneLine('Paul Estève'),
        fund: fundLine('1vest Scale-up Fund IV'),
      }),
    ).toBe(
      'Paul\u00a0Estève prépare le dossier de souscription à 1vest Scale-up Fund\u00a0IV. Vous gardez un accès en lecture pour suivre l’avancement, sans rien avoir à faire avant les signatures.',
    )
  })
})

describe('the texts of who manages the team, as D1 v275 writes them', () => {
  it('« Qui complète le dossier ? » by who manages the team', () => {
    const texts = (admins: (typeof aurelie)[] | undefined) => {
      const k = lpChoiceKeys(admins)
      return [say(k.take, { admins: admins ? adminsSentence(admins, say) : '' }), say(k.hand)]
    }
    expect(texts([])).toEqual([
      'Vous préparez le dossier de l’entité, et vous gérez l’équipe : vous pourrez inviter d’autres personnes.',
      'À un collaborateur ou à un conseil externe. Cette personne prépare le dossier. Un collaborateur gère aussi l’équipe dès sa réponse, et vous gardez un accès en lecture. Avec un conseil externe, c’est vous qui gérez l’équipe.',
    ])
    expect(texts([hugues])).toEqual([
      'Vous préparez le dossier de l’entité. Vous gérez toujours l’équipe.',
      'À un collaborateur ou à un conseil externe. Cette personne prépare le dossier. Vous gérez toujours l’équipe : vous suivez l’avancement et vous décidez qui y a accès.',
    ])
    expect(texts([aurelie])).toEqual([
      'Vous préparez le dossier de l’entité. Aurélie Montclar gère qui a accès à l’équipe.',
      'À un collaborateur ou à un conseil externe. Cette personne prépare le dossier. Vous gardez un accès en lecture pour suivre l’avancement.',
    ])
  })

  it('after a hand-over by the reader who manages the team, and on the group', () => {
    expect(
      say(answeredKeys('hand_over', [hugues]).body, {
        name: oneLine('Paul Estève'),
        fund: fundLine('1vest Scale-up Fund IV'),
      }),
    ).toBe(
      'Paul Estève prépare le dossier de souscription à 1vest Scale-up Fund IV. Vous gérez toujours l’équipe : vous suivez l’avancement et vous décidez qui y a accès, sans rien avoir à faire avant les signatures.',
    )
    expect(say('inv.group.reader.admin')).toBe(
      'Vous voyez tout le groupe parce que vous gérez l’équipe. Une personne qui a un droit sur une seule entité ne voit que cette entité.',
    )
  })

  it('has the same placeholders in French and English', () => {
    const ours = keys.filter((k) => /^inv\.(lp|ended|group)\./.test(k))
    expect(
      ours.filter((k) => placeholdersOf(t(k, 'fr')).join() !== placeholdersOf(t(k, 'en')).join()),
    ).toEqual([])
  })
})

describe('INV-03, the refusals after the code, field by field (#723, D1 v270 `InvitationRefus`)', () => {
  const say = (key: MessageKey, values?: Record<string, string>) => fill(t(key, 'fr'), values ?? {})
  it('reads the fields carried back, and names the choice when none is readable', () => {
    expect(refusedOf('name:required,handover.endsOn:in_the_past')).toEqual({
      name: 'required',
      'handover.endsOn': 'in_the_past',
    })
    expect(refusedOf('')).toEqual({ choice: 'required' })
    expect(refusedOf('<x>:y')).toEqual({ choice: 'required' })
  })
  it('says each refusal with the answer given', () => {
    const given = {
      handover: { name: 'Lionel Faverolle', endsOn: '2026-11-30', message: 'x'.repeat(1028) },
    }
    const e = lpFieldErrors(
      {
        name: 'required',
        'handover.email': 'same_person',
        'handover.endsOn': 'in_the_past',
        'handover.message': 'too_long',
      },
      given,
      say,
    )
    expect(e.name).toBe('Indiquez votre nom.')
    expect(e.email?.startsWith('C’est votre propre adresse.')).toBe(true)
    expect(e.endsOn).toBe('Le 30/11/2026 est passé. Choisissez aujourd’hui ou un jour à venir.')
    expect(e.message).toBe(
      'Votre message dépasse 1 000 caractères. Raccourcissez-le de 28 caractères.',
    )
  })
  it('names the person when the last day is missing, and says the format when one was typed', () => {
    const missing = lpFieldErrors(
      { 'handover.endsOn': 'required' },
      { handover: { name: 'Lionel Faverolle', endsOn: null } },
      say,
    )
    expect(missing.endsOn).toBe('Indiquez le dernier jour de l’accès de Lionel Faverolle.')
    const typed = lpFieldErrors(
      { 'handover.endsOn': 'required' },
      { handover: { name: 'Lionel Faverolle', endsOn: '31/02/2027' } },
      say,
    )
    expect(typed.endsOn).toBe('Écrivez la date sous la forme JJ/MM/AAAA, par exemple 31/03/2027.')
    expect(lpFieldErrors({ 'handover.email': 'outside_demo_mailbox' }, null, say).email).toBe(
      'Cette adresse est hors de la boîte de démo : l’invitation n’est pas partie.',
    )
    expect(lpFieldErrors({ 'handover.message': 'carry' }, null, say).message).toBe(
      'Votre message dépasse ce que la page peut garder. Raccourcissez-le, puis envoyez à nouveau.',
    )
  })
  it('writes a day as typed back', () => {
    expect(typedDay('2027-03-31')).toBe('31/03/2027')
    expect(typedDay('31/02/2027')).toBe('31/02/2027')
    expect(typedDay(null)).toBe('')
  })
})
