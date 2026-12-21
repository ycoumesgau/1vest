import { describe, expect, it } from 'vitest'
import { formatsOf } from './formats'
import type { MailLine } from './mails'
import { failedMails, mailCounts, weekStart } from './overview'

const fr = formatsOf('fr')

const mail = (over: Partial<MailLine> = {}): MailLine => ({
  id: 'm1',
  template: 'E5',
  subjectKey: null,
  recipientAddress: 'demo+fr@example.test',
  recipient: {
    name: 'Fabien Roussillon',
    audience: 'investor',
    civility: 'M.',
    firm: null,
    roles: [],
  },
  status: 'sent',
  lastError: null,
  retry: null,
  sentAt: '2026-11-12T08:00:00Z',
  createdAt: '2026-11-12T08:00:00Z',
  ...over,
})

describe('BO-90 « Vue d’ensemble »', () => {
  it('starts « Cette semaine » on Monday at midnight in Paris, whatever the day and the hour', () => {
    // Thursday 12 November 2026, 09:40 in Paris (UTC+1).
    expect(weekStart(new Date('2026-11-12T08:40:00Z')).toISOString()).toBe(
      '2026-11-08T23:00:00.000Z',
    )
    // Monday just after midnight in Paris, still Sunday in UTC.
    expect(weekStart(new Date('2026-11-08T23:30:00Z')).toISOString()).toBe(
      '2026-11-08T23:00:00.000Z',
    )
    // Sunday evening: the week began six days before.
    expect(weekStart(new Date('2026-11-15T20:00:00Z')).toISOString()).toBe(
      '2026-11-08T23:00:00.000Z',
    )
    // In summer time (UTC+2).
    expect(weekStart(new Date('2026-07-01T10:00:00Z')).toISOString()).toBe(
      '2026-06-28T22:00:00.000Z',
    )
  })

  it('counts the e-mails sent and not delivered since yesterday', () => {
    const lines = [
      mail(),
      mail({ id: 'm2' }),
      mail({ id: 'm3', status: 'failed', lastError: 'smtp_rejected' }),
      mail({ id: 'm4', status: 'pending' }),
      mail({ id: 'm5', status: 'held' }),
    ]
    expect(mailCounts(lines, fr.say, 'fr')).toBe('2 envoyés, 1 non distribué')
    expect(mailCounts([], fr.say, 'fr')).toBe('0 envoyé, 0 non distribué')
  })

  it('says the e-mails not delivered as D3 v168 does: two names at most, one reason or none', () => {
    const rejected = mail({ status: 'failed', lastError: 'smtp_rejected' })
    expect(failedMails(0, [rejected], fr.say, 'fr')).toBe(null)
    expect(failedMails(1, [mail(), rejected], fr.say, 'fr')).toEqual({
      lead: '1 e-mail non distribué, à Fabien Roussillon.',
      reason: 'Son adresse a été refusée.',
    })
    const capped = mail({ id: 'm2', status: 'failed', lastError: 'daily_cap' })
    expect(failedMails(1, [capped], fr.say, 'fr')?.reason).toBe(fr.say('bo.mails.reason.daily_cap'))
    const person = (name: string) => ({
      name,
      audience: 'partner' as const,
      civility: null,
      firm: null,
      roles: [],
    })
    const odile = mail({
      id: 'm3',
      status: 'failed',
      lastError: 'smtp_rejected',
      recipient: person('Odile Ferrand'),
    })
    // Every one refused: the plural sentence.
    expect(failedMails(3, [rejected, odile, { ...rejected, id: 'm4' }], fr.say, 'fr')).toEqual({
      lead: '3 e-mails non distribués, à Fabien Roussillon et Odile Ferrand.',
      reason: 'Leurs adresses ont été refusées.',
    })
    // A third person, and reasons that differ.
    const henri = mail({ id: 'm5', status: 'failed', recipient: person('Henri Valcourt') })
    expect(failedMails(4, [rejected, odile, capped, henri], fr.say, 'fr')).toEqual({
      lead: '4 e-mails non distribués, à Fabien Roussillon, Odile Ferrand et 1\u00a0autre personne.',
      reason: 'Les motifs sont dans le journal des e-mails.',
    })
    // More than the lines read: the reasons are not all known.
    expect(failedMails(2, [rejected], fr.say, 'fr')?.reason).toBe(
      'Les motifs sont dans le journal des e-mails.',
    )
    // People with no account count as others; two masked addresses at one domain are two people.
    const invite = (id: string, address: string) =>
      mail({
        id,
        status: 'failed',
        lastError: 'smtp_rejected',
        recipient: null,
        recipientAddress: address,
      })
    expect(
      failedMails(
        3,
        [rejected, invite('m6', '•••@gmail.com'), invite('m7', '•••@gmail.com')],
        fr.say,
        'fr',
      )?.lead,
    ).toBe('3 e-mails non distribués, à Fabien Roussillon et 2\u00a0autres personnes.')
    // An address shown whole, written to twice, is one person.
    expect(
      failedMails(
        3,
        [rejected, invite('m8', 'demo+x@example.test'), invite('m9', 'demo+x@example.test')],
        fr.say,
        'fr',
      )?.lead,
    ).toBe('3 e-mails non distribués, à Fabien Roussillon et 1\u00a0autre personne.')
    // No name read: the count alone.
    expect(failedMails(3, [], fr.say, 'fr')).toEqual({
      lead: '3 e-mails non distribués.',
      reason: '',
    })
  })
})
