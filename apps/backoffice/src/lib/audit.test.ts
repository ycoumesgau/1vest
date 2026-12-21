import { describe, expect, it } from 'vitest'
import {
  type AuditLine,
  actionText,
  actorLines,
  bounds,
  changeText,
  noReasonText,
  PERIODS,
  periodDays,
  periodOf,
  reasonText,
  subjectLines,
  whyText,
} from './audit'
import { formatsOf } from './formats'

const fr = formatsOf('fr')
const en = formatsOf('en')

const line = (over: Partial<AuditLine> = {}): AuditLine => ({
  id: 'l1',
  occurredAt: '2026-11-11T15:40:00Z',
  action: 'subscription.taken_over',
  kind: 'change',
  source: 'in_app',
  actor: {
    type: 'user',
    id: 'u1',
    name: 'Sarah B.',
    audience: 'backoffice',
    civility: null,
    firm: null,
    roles: ['middle_office'],
  },
  onBehalfOf: null,
  subject: {
    type: 'subscription',
    id: 's1',
    reference: 'SOUS-2026-00041',
    name: 'Mathilde Aubrac',
  },
  changes: [{ field: 'status', from: 'under_review', to: 'awaiting_investor' }],
  reason: null,
  why: null,
  evidence: null,
  ...over,
})

/** BO-91 (D3 `BO-91-journal`): a line of the log as the canvas words it. */
describe('a line of the audit log', () => {
  it('says the subscription’s status as the canvas does', () => {
    expect(fr.say(`status.backoffice.under_review`)).toBe('À contrôler')
    expect(changeText(line(), fr.say, 'fr')).toBe('Statut : à contrôler, puis en attente du client')
    expect(actionText(line(), fr.say)).toBe('Reprise de la main')
  })

  it('says a payment’s state with « État », and a block by its name', () => {
    const paid = line({
      action: 'payment.received',
      kind: 'payment',
      subject: { type: 'payment', id: 'p1', reference: 'SOUS-2026-00036', name: null },
      changes: [{ field: 'status', from: 'expected', to: 'received' }],
    })
    // D3 v168: a payment's state, its new value alone (« État : reçu »).
    expect(changeText(paid, fr.say, 'fr')).toBe('État\u00a0: reçu')
    expect(actionText(paid, fr.say)).toBe('Virement reçu')
    const block = line({
      action: 'file.block_saved',
      kind: 'on_behalf',
      subject: { type: 'investor_file', id: 'f1', reference: null, name: 'Camille Vasseur' },
      changes: [{ field: 'kind', from: null, to: 'contact' }],
    })
    expect(changeText(block, fr.say, 'fr')).toBe('Bloc « Coordonnées »')
    expect(actionText(block, fr.say)).toBe('Saisie pour le compte de')
    expect(actionText({ ...block, kind: 'change' }, fr.say)).toBe('Saisie d’un bloc')
  })

  it('says a staff account’s new roles and second approval (BO-90 « Modifier », #675)', () => {
    const roles = line({
      action: 'access.staff_roles_changed',
      kind: 'access',
      subject: { type: 'user', id: 'u2', reference: null, name: 'Sarah Benali' },
      changes: [
        { field: 'roles', from: 'middle_office', to: 'middle_office sales' },
        { field: 'secondApproval', from: 'no', to: 'yes' },
      ],
    })
    expect(changeText(roles, fr.say, 'fr')).toBe(
      'Rôles\u00a0: middle office et commercial. Seconde approbation des rémunérations\u00a0: oui',
    )
    expect(actionText(roles, fr.say)).toBe('Modification d’un accès par 1vest')
    expect(
      changeText(
        { ...roles, changes: [{ field: 'roles', from: null, to: 'sales owner' }] },
        en.say,
        'en',
      ),
    ).toBe('')
  })

  it('leaves out a value it has no words for, and joins the others', () => {
    expect(
      changeText(
        line({
          changes: [
            { field: 'status', from: 'nowhere', to: 'elsewhere' },
            { field: 'paymentMethod', from: 'transfer', to: 'direct_debit' },
          ],
        }),
        fr.say,
        'fr',
      ),
    ).toBe('Moyen de paiement : virement, puis prélèvement')
    expect(changeText(line({ changes: [] }), fr.say, 'fr')).toBe('')
    expect(
      changeText(
        line({
          action: 'team.changed_by_house',
          changes: [{ field: 'role', from: null, to: 'team_admin' }],
        }),
        en.say,
        'en',
      ),
    ).toBe('Role: team administrator')
  })

  it('says a file’s approval, a first approval and a raised vigilance as D3 v168 does', () => {
    const file = { type: 'investor_file', id: 'f1', reference: null, name: 'Lucien Bardoux' }
    const approved = line({
      action: 'file.approved',
      kind: 'decision',
      subject: file,
      changes: [{ field: 'status', from: 'in_review', to: 'approved' }],
    })
    expect(actionText(approved, fr.say)).toBe('Approbation du dossier')
    expect(changeText(approved, fr.say, 'fr')).toBe(
      'Validation «\u00a0Dossier investisseur\u00a0»\u00a0: validé',
    )
    const first = line({
      action: 'file.first_approval',
      kind: 'decision',
      subject: file,
      changes: [],
    })
    expect(
      changeText(
        {
          ...approved,
          action: 'file.update_due',
          changes: [{ field: 'status', from: 'approved', to: 'update_due' }],
        },
        fr.say,
        'fr',
      ),
    ).toBe('Statut\u00a0: mise à jour attendue')
    expect(actionText(first, fr.say)).toBe('Première approbation')
    expect(changeText(first, fr.say, 'fr')).toBe('Second regard demandé à la conformité')
    expect(noReasonText(first, fr.say)).toBe('Aucun motif demandé')
    const raised = line({
      action: 'file.vigilance_raised',
      kind: 'decision',
      subject: file,
      changes: [{ field: 'vigilance', from: 'standard', to: 'enhanced' }],
    })
    expect(actionText(raised, fr.say)).toBe('Vigilance relevée')
    expect(changeText(raised, fr.say, 'fr')).toBe('Niveau de vigilance\u00a0: renforcée')
    expect(noReasonText(raised, fr.say)).toBe(
      'Aucun motif demandé\u00a0: le niveau retenu est le niveau proposé',
    )
    // A role's new value alone, even when the line records the one before.
    expect(
      changeText(
        line({
          action: 'team.changed_by_house',
          subject: { type: 'invitation', id: 'i1', reference: null, name: 'Paul Estève' },
          changes: [{ field: 'role', from: 'viewer', to: 'team_admin' }],
        }),
        fr.say,
        'fr',
      ),
    ).toMatch(/^Rôle\u00a0: administrateur/)
  })

  it('names a payment by its reference alone, and no name when the holder acted', () => {
    const paid = { type: 'payment', id: 'p1', reference: 'SOUS-2026-00036', name: 'Jeanne L.' }
    expect(subjectLines(paid, fr.say).name).toBe(null)
    const order = {
      type: 'subscription',
      id: 's1',
      reference: 'SOUS-2026-00041',
      name: 'Mathilde Aubrac',
    }
    const holder = {
      type: 'user' as const,
      id: 'u2',
      name: 'Mathilde Aubrac',
      audience: 'investor' as const,
      civility: null,
      firm: null,
      roles: [],
    }
    expect(subjectLines(order, fr.say, holder).name).toBe(null)
    expect(subjectLines(order, fr.say, line().actor).name).toBe('Mathilde Aubrac')
    // The frame's « Dossier investisseur / Camille Vasseur », confirmed by Camille Vasseur.
    const file = { type: 'investor_file', id: 'f1', reference: null, name: 'Mathilde Aubrac' }
    expect(subjectLines(file, fr.say, holder).name).toBe('Mathilde Aubrac')
  })

  it('names who acted under their name', () => {
    expect(actorLines(line().actor, fr.say)).toEqual({ name: 'Sarah B.', sub: 'Middle office' })
    const colleague = { ...line().actor, name: 'Isabelle Kerjean', roles: ['compliance'] }
    expect(actorLines(colleague, fr.say).name).toBe('Isabelle K.')
    expect(
      actorLines(
        {
          type: 'user',
          id: 'u2',
          name: 'Julien Abadie',
          audience: 'partner',
          civility: 'M.',
          firm: 'Hélianthe Patrimoine',
          roles: [],
        },
        fr.say,
      ),
    ).toEqual({ name: 'Julien Abadie', sub: 'Conseiller, Hélianthe Patrimoine' })
    expect(actorLines({ type: 'service', service: 'payment_bank' }, fr.say)).toEqual({
      name: 'Connecteur bancaire',
      sub: 'Simulé',
    })
    expect(actorLines({ type: 'service', service: 'salesforce' }, fr.say)).toEqual({
      name: 'Salesforce',
      sub: 'Connecteur',
    })
    // A builder's change to the CMS (#152): another service by its own name (D3 v170, state 10).
    expect(actorLines({ type: 'service', service: 'cms' }, fr.say)).toEqual({
      name: 'CMS',
      sub: 'Automatique',
    })
    // D3 v170, state 10: another service by its own name, « Automatique »; the platform itself.
    expect(actorLines({ type: 'service', service: 'docusign' }, fr.say)).toEqual({
      name: 'docusign',
      sub: 'Automatique',
    })
    expect(actorLines({ type: 'system' }, fr.say)).toEqual({
      name: 'Application',
      sub: 'Automatique',
    })
  })

  it('says why a payment is to check, by its code', () => {
    const mismatch = line({
      action: 'payment.mismatch',
      kind: 'payment',
      subject: { type: 'payment', id: 'p1', reference: 'SOUS-2026-00036', name: null },
      why: 'payer',
    })
    expect(whyText(mismatch, fr.say)).toBe('Payeur différent du porteur')
    expect(whyText({ ...mismatch, why: 'elsewhere' }, fr.say)).toBe('')
    expect(whyText(line(), fr.say)).toBe('')
  })

  it('says a piece’s refusal by the reason chosen, in the panel’s words', () => {
    const refused = (why: string) =>
      line({
        action: 'requirement.rejected',
        kind: 'decision',
        subject: { type: 'requirement', id: 'r1', reference: null, name: null },
        why,
      })
    expect(whyText(refused('illegible'), fr.say)).toBe('Illisible')
    expect(whyText(refused('wrong_person'), fr.say)).toBe('Ne correspond pas à la personne')
    expect(whyText(refused('declaration_mismatch'), en.say)).toBe('Does not match the declaration')
    expect(whyText(refused('unknown_code'), fr.say)).toBe('')
  })

  it('says a chosen reason before a typed one, quotes the typed one, and mutes none', () => {
    const refused = line({
      action: 'requirement.rejected',
      kind: 'decision',
      subject: { type: 'requirement', id: 'r1', reference: null, name: null },
      why: 'illegible',
      reason: 'La copie est floue.',
    })
    expect(reasonText(refused, fr.say)).toEqual({ text: 'Illisible', muted: false })
    expect(reasonText({ ...refused, why: null }, fr.say)).toEqual({
      text: '«\u00a0La copie est floue.\u00a0»',
      muted: false,
    })
    expect(reasonText({ ...refused, why: null, reason: null }, fr.say)).toEqual({
      text: 'Aucun motif demandé',
      muted: true,
    })
  })

  it('names an unknown action « Autre action », and an unknown subject « Autre »', () => {
    expect(actionText(line({ action: 'nothing.known' }), fr.say)).toBe('Autre action')
    expect(
      subjectLines({ type: 'nothing', id: 'x', reference: null, name: null }, fr.say).type,
    ).toBe('Autre')
  })
})

describe('the period of the log', () => {
  const now = new Date('2026-11-12T08:40:00Z')

  it('runs from seven days before today, as « Du 05/11/2026 au 12/11/2026 »', () => {
    const days = periodDays(now)
    expect([days.first, days.last]).toEqual(['2026-11-05', '2026-11-12'])
    expect(days.since.toISOString()).toBe('2026-11-04T23:00:00.000Z')
    // Only the drawn periods: an old link's « aujourdhui » or « 30-jours » is the default.
    expect([...PERIODS]).toEqual(['7-jours', 'autre'])
    expect(periodOf('30-jours')).toBe('7-jours')
    expect(bounds(periodOf('aujourdhui'), '', '', now).since?.toISOString()).toBe(
      '2026-11-04T23:00:00.000Z',
    )
  })

  it('reads a typed period as BO-92 does', () => {
    const typed = bounds('autre', '01/11/2026', '03/11/2026', now)
    expect(typed.since?.toISOString()).toBe('2026-10-31T23:00:00.000Z')
    expect(typed.until?.toISOString()).toBe('2026-11-03T23:00:00.000Z')
    expect(bounds('autre', '03/11/2026', '01/11/2026', now).range?.errors.to).toBe('order')
  })
})
