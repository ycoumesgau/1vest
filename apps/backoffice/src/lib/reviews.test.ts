import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import {
  actionOf,
  campaignOf,
  campaignSplit,
  campaignToast,
  channelOf,
  type FileReviews,
  idsOf,
  inView,
  openHref,
  operationsOf,
  type ReviewFile,
  remindedRecently,
  rowsOf,
  stepOf,
} from './reviews'

// The words of a page, with the real catalogue and the real formats (Paris clock).
const fr = { ...formatsOf('fr'), me: null }

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const THOMAS = 'user-thomas'
const ME = 'user-isabelle'
const staff = new Map([[THOMAS, { name: 'Thomas Lebrun' }]])

const file = (over: Partial<ReviewFile> = {}): ReviewFile => ({
  fileId: ID(1),
  holderId: ID(101),
  holderName: 'Gaspard Lemarié',
  holderType: 'person',
  civility: 'M.',
  channel: 'direct',
  firm: null,
  status: 'update_due',
  nextReviewAt: '2026-09-30',
  dueOn: '2026-09-30',
  vigilanceLevel: 'standard',
  escalationState: 'adviser_notified',
  bucket: 'overdue',
  update: { since: '2026-09-30T07:00:00.000Z', change: null, answerBy: null, sentAt: null },
  openedEarly: false,
  endingBlock: null,
  nextReminderAt: null,
  reminders: { count: 1, lastAt: '2026-09-30T08:00:00.000Z', dates: ['2026-09-30T08:00:00.000Z'] },
  adviserToldAt: null,
  complianceReviewAt: null,
  restrictionProposedAt: null,
  restriction: null,
  restrictionLifted: null,
  positions: [],
  ...over,
})

describe('BO-45, the step of a file (D3 v172 state 1)', () => {
  it('says each step with what happened under it', () => {
    expect(stepOf(file({ restrictionProposedAt: '2026-11-06T02:00:00Z' }), fr)).toMatchObject({
      label: 'Restriction proposée',
      sub: 'Relance le 30/09/2026. Sans réponse',
    })
    expect(
      stepOf(
        file({
          status: 'restricted',
          restriction: { at: '2026-10-20T09:00:00Z', byUserId: THOMAS, reason: 'r' },
        }),
        fr,
        staff,
        ME,
      ),
    ).toMatchObject({
      label: 'Restriction décidée',
      sub: 'Le 20/10/2026, par Thomas L. Relance le 30/09/2026, sans réponse',
    })
    expect(
      stepOf(
        // The proposal that came before stays on the file: the lift, later, is the step.
        file({
          restrictionProposedAt: '2026-11-06T02:00:00Z',
          restrictionLifted: { at: '2026-11-12T09:00:00Z', byUserId: ME, reason: 'r' },
        }),
        fr,
        staff,
        ME,
      ),
    ).toMatchObject({
      label: 'Restriction levée',
      sub: 'Le 12/11/2026, par vous. Relance le 30/09/2026, sans réponse',
    })
    expect(stepOf(file({ adviserToldAt: '2026-10-29T08:00:00Z' }), fr)).toMatchObject({
      label: 'Conseiller prévenu',
      sub: 'Relance le 30/09/2026. Conseiller prévenu le 29/10/2026',
    })
    expect(
      stepOf(
        file({
          reminders: {
            count: 2,
            lastAt: '2026-11-12T08:00:00Z',
            dates: ['2026-11-02T08:00:00Z', '2026-11-12T08:00:00Z'],
          },
        }),
        fr,
      ),
    ).toMatchObject({ label: 'Relance envoyée', sub: 'Relances le 02/11/2026 et le 12/11/2026' })
    expect(
      stepOf(
        file({
          escalationState: 'compliance_review',
          // Counted from the review day, not from a declared change's answer day.
          nextReviewAt: '2026-08-14',
          dueOn: '2026-09-30',
          reminders: { count: 1, lastAt: '2026-08-14T08:00:00Z', dates: ['2026-08-14T08:00:00Z'] },
          adviserToldAt: '2026-08-28T08:00:00Z',
          complianceReviewAt: '2026-11-12T02:00:00Z',
        }),
        fr,
      ),
    ).toMatchObject({
      label: 'Revue par la conformité',
      sub: 'Relance le 14/08/2026, conseiller prévenu le 28/08/2026. 90 jours sans réponse le 12/11/2026',
    })
  })

  it('says an update the client opened from her file, for her piece or her situation (#920)', () => {
    const none = { count: 0, lastAt: null, dates: [] }
    const update = { since: '2026-12-08T07:00:00Z', change: null, answerBy: null, sentAt: null }
    expect(
      stepOf(
        file({
          reminders: none,
          update,
          endingBlock: { kind: 'wealth_and_source_of_funds', validUntil: null, byHolder: true },
        }),
        fr,
      ),
    ).toMatchObject({
      label: 'Mise à jour ouverte',
      sub: 'Ouverte le 08/12/2026 : situation financière à modifier, à la demande du client. Pas encore de relance',
    })
    expect(
      stepOf(
        file({
          reminders: none,
          update,
          endingBlock: { kind: 'identity', validUntil: '2027-03-01', byHolder: true },
        }),
        fr,
      ),
    ).toMatchObject({
      sub: 'Ouverte le 08/12/2026 : nouvelle pièce d’identité, à la demande du client. Pas encore de relance',
    })
    // Her tax residence and PEP status (#954).
    expect(
      stepOf(
        file({
          reminders: none,
          update,
          endingBlock: { kind: 'tax_residence', validUntil: null, byHolder: true },
        }),
        fr,
      ),
    ).toMatchObject({
      sub: 'Ouverte le 08/12/2026 : résidence fiscale et statut à modifier, à la demande du client. Pas encore de relance',
    })
  })

  it('says an update opened, early or by a block that ended, a change declared, one received', () => {
    const none = { count: 0, lastAt: null, dates: [] }
    expect(
      stepOf(
        file({
          reminders: none,
          update: { since: '2026-11-09T07:00:00Z', change: null, answerBy: null, sentAt: null },
          endingBlock: { kind: 'identity', validUntil: '2026-11-08' },
        }),
        fr,
      ),
    ).toMatchObject({
      label: 'Mise à jour ouverte',
      sub: 'Ouverte le 09/11/2026 : pièce d’identité expirée le 08/11/2026. Pas encore de relance',
    })
    expect(
      stepOf(
        file({
          openedEarly: true,
          update: { since: '2026-11-05T07:00:00Z', change: null, answerBy: null, sentAt: null },
          reminders: { count: 1, lastAt: '2026-11-11T09:05:00Z', dates: ['2026-11-11T09:05:00Z'] },
        }),
        fr,
      ),
    ).toMatchObject({
      label: 'Relance envoyée',
      sub: 'Mise à jour ouverte en avance le 05/11/2026. Relance le 11/11/2026',
    })
    expect(
      stepOf(
        file({
          reminders: none,
          update: {
            since: '2026-11-10T07:00:00Z',
            change: { kind: 'country', residenceCountry: 'LU', declaredOn: '2026-11-10' },
            answerBy: '2027-01-09',
            sentAt: null,
          },
        }),
        fr,
      ),
    ).toMatchObject({
      label: 'Changement déclaré',
      sub: 'Nouvelle résidence fiscale déclarée le 10/11/2026 : Luxembourg. Auto-certification attendue',
    })
    const received = file({
      status: 'in_review',
      civility: 'Mme',
      update: {
        since: '2026-11-01T07:00:00Z',
        change: null,
        answerBy: null,
        sentAt: '2026-11-11T10:00:00Z',
      },
    })
    expect(stepOf(received, fr)).toMatchObject({
      label: 'Mise à jour reçue',
      sub: 'Envoyée par la cliente le 11/11/2026. En revue dans la conformité',
    })
    expect(actionOf(received, true)).toBe('review')
    expect(openHref(received)).toBe(`/conformite/dossiers/${ID(1)}`)
    expect(stepOf(file({ status: 'approved', bucket: 'later' }), fr)).toMatchObject({
      label: 'Aucune',
      muted: true,
      sub: 'Dossier à jour',
    })
  })
})

describe('BO-45, the operations and the action of a row', () => {
  it('restricts, lifts and decides as D3 v172 draws it', () => {
    const restricted = file({
      status: 'restricted',
      restriction: { at: '2026-10-20T09:00:00Z', byUserId: THOMAS, reason: 'r' },
    })
    expect(operationsOf(restricted, fr)).toEqual({
      restricted: true,
      label: 'Restreintes',
      sub: 'Depuis le 20/10/2026',
    })
    expect(actionOf(restricted, true)).toBe('lift')
    const lifted = file({
      restrictionLifted: { at: '2026-11-12T09:00:00Z', byUserId: ME, reason: 'r' },
    })
    expect(operationsOf(lifted, fr)).toEqual({
      restricted: false,
      label: 'Ouvertes',
      sub: 'Restriction levée le 12/11/2026',
    })
    expect(actionOf(lifted, true)).toBe('decide')
    expect(actionOf(file({ restrictionProposedAt: '2026-11-06T02:00:00Z' }), true)).toBe('decide')
    // Neither proposed nor decided: « Ouvrir »; and the middle office never decides.
    expect(actionOf(file(), true)).toBe('open')
    expect(actionOf(restricted, false)).toBe('open')
    expect(openHref(file())).toBe(`/investisseurs/${ID(101)}`)
  })

  it('names the channel, in the feminine for a woman', () => {
    expect(channelOf(file(), fr.say)).toBe('Direct')
    expect(
      channelOf(
        file({ civility: 'Mme', firm: { id: ID(9), name: 'Cabinet Lormel Conseil' } }),
        fr.say,
      ),
    ).toBe('Conseillée, Cabinet Lormel Conseil')
  })
})

describe('BO-45, the tabs and the campaign', () => {
  const page: FileReviews = {
    asOf: '2026-11-12T08:40:00.000Z',
    upToDate: { count: 1, total: 3 },
    byReviewDate: { overdue: 1, within30Days: 1, within90Days: 0, later: 1 },
    byBlock: [],
    files: [
      file({ fileId: ID(1), holderName: 'Yanis Carpentier', dueOn: '2026-11-02' }),
      file({
        fileId: ID(2),
        holderName: 'Aurélien Brissac',
        bucket: 'within30Days',
        dueOn: '2026-12-20',
      }),
      file({ fileId: ID(3), holderName: 'Camille Vasseur', status: 'approved', bucket: 'later' }),
    ],
  }

  it('lists each tab in its order, « Tous » by name and by the name searched', () => {
    expect(rowsOf(page, 'retard').map((f) => f.fileId)).toEqual([ID(1)])
    expect(rowsOf(page, 'bientot').map((f) => f.fileId)).toEqual([ID(2)])
    expect(rowsOf(page, 'tous').map((f) => f.holderName)).toEqual([
      'Aurélien Brissac',
      'Camille Vasseur',
      'Yanis Carpentier',
    ])
    expect(rowsOf(page, 'tous', 'aurelien').map((f) => f.fileId)).toEqual([ID(2)])
  })

  it('leaves out of a campaign a person reminded less than 48 hours ago', () => {
    const now = new Date('2026-11-12T08:40:00.000Z')
    expect(remindedRecently(file({ nextReminderAt: '2026-11-13T09:05:00.000Z' }), now)).toBe(true)
    expect(remindedRecently(file({ nextReminderAt: '2026-11-12T08:00:00.000Z' }), now)).toBe(false)
    expect(remindedRecently(file(), now)).toBe(false)
  })

  it('reads its answer from the address, and says it in the toast', () => {
    expect(idsOf([ID(1), 'x', `${ID(2)},${ID(1)}`])).toEqual([ID(1), ID(2)])
    const answer = campaignOf({
      fait: 'reviews.campaign',
      envoyes: `${ID(1)},${ID(2)}`,
      ecartes: `${ID(3)}~reminded_recently,nope~x`,
    })
    expect(answer).toEqual({
      sent: [ID(1), ID(2)],
      skipped: [{ fileId: ID(3), reason: 'reminded_recently' }],
    })
    expect(campaignOf({ fait: 'file.restrict' })).toBeNull()
    const names = new Map(page.files.map((f) => [f.fileId, f.holderName ?? '']))
    expect(campaignToast(answer ?? { sent: [], skipped: [] }, names, fr.say)).toEqual({
      title: 'Campagne lancée : 2 demandes envoyées',
      text: 'À Yanis Carpentier et Aurélien Brissac. Laissés de côté : Camille Vasseur (relance de moins de 48 heures).',
    })
  })
})

describe('BO-45, the tabs (D3 v172 state 1)', () => {
  it('leaves an update received out of « Dans les 90 jours », as out of « En retard »', () => {
    const soon = { bucket: 'within30Days' as const, dueOn: '2026-12-20' }
    expect(inView(file({ ...soon, status: 'update_due' }), 'bientot')).toBe(true)
    expect(inView(file({ ...soon, status: 'approved' }), 'bientot')).toBe(true)
    expect(inView(file({ ...soon, status: 'in_review' }), 'bientot')).toBe(false)
    expect(inView(file({ ...soon, status: 'in_review' }), 'tous')).toBe(true)
  })
})

describe('BO-45, the campaign’s confirmation (D3 v172 state 5)', () => {
  it('sends to the files waiting, names the 48 hours’ and leaves the others aside', () => {
    const now = new Date('2026-12-02T09:00:00Z')
    const due = file({ fileId: 'a', status: 'update_due' })
    const approved = file({ fileId: 'b', status: 'approved' })
    const recent = file({ fileId: 'c', nextReminderAt: '2026-12-03T09:00:00Z' })
    const received = file({ fileId: 'd', status: 'in_review' })
    const asked = file({ fileId: 'e', status: 'info_requested' })
    const ids = (fs: { fileId: string }[]) => fs.map((f) => f.fileId)
    const split = campaignSplit([due, approved, recent, received, asked], now)
    expect([ids(split.sent), ids(split.recent), ids(split.aside)]).toEqual([
      ['a', 'b'],
      ['c'],
      ['d', 'e'],
    ])
  })
})
