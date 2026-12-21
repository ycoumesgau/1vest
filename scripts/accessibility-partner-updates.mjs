/**
 * PAR-26 « Mises à jour à obtenir » for the accessibility test (#574): what the stand-in of
 * `core` answers for `updates-due`, a line at each step of D2 v173 `PAR-26-suite` state 2, and
 * one whom nobody can remind (`PAR-26-etats` state 4), and four entered by the adviser and
 * never invited: with an e-mail, with a phone only, with neither, and a company's legal
 * representative (D2 v177 `PAR-26-suite` states 10 to 12 and 14). Invented people; the shapes are the
 * domain API's (`apps/partner/src/lib/core.ts`, `UpdateDue`).
 */
const id = (n) => `5e7a0c41-2b3d-4e5f-8a6b-7c8d9e0f1c${String(n).padStart(2, '0')}`
const line = (n, name, over = {}) => ({
  holderId: id(n),
  holderName: name,
  holderType: 'person',
  client: { personId: `p-${n}`, name },
  household: null,
  fileId: `f-${n}`,
  status: 'approved',
  escalationState: 'none',
  civility: 'M.',
  update: null,
  sentToHolder: null,
  invitation: null,
  notInvited: null,
  refused: null,
  what: 'review',
  dueOn: '2027-02-20',
  bucket: 'within90Days',
  change: null,
  reminders: { count: 0, lastAt: null, dates: [] },
  adviserToldAt: null,
  restriction: null,
  restrictionLifted: null,
  remind: {
    to: { personId: `p-${n}`, name },
    reachable: true,
    nextAt: null,
    undeliveredAt: null,
    call: null,
  },
  ...over,
})

const CLIENTS = [
  line(1, 'Hugues Delavigne', {
    holderName: 'Delavigne Holding SAS',
    holderType: 'organisation',
    status: 'restricted',
    escalationState: 'compliance_review',
    dueOn: '2026-10-02',
    bucket: 'overdue',
    reminders: { count: 3, lastAt: '2026-11-18T09:00:00.000Z', dates: [] },
    restriction: { at: '2026-10-05T09:00:00.000Z' },
  }),
  line(2, 'Bertrand Ollivier', {
    escalationState: 'adviser_notified',
    what: 'identity',
    // « Brouillon enregistré par vous le … » (D2 v184 `PAR-26-aide` 18 f).
    draft: { at: '2026-12-02T10:00:00.000Z', byMe: true },
    dueOn: '2026-12-08',
    bucket: 'within30Days',
    reminders: { count: 1, lastAt: '2026-11-24T09:00:00.000Z', dates: [] },
    adviserToldAt: '2026-12-01T09:00:00.000Z',
    remind: {
      to: { personId: 'p-2', name: 'Bertrand Ollivier' },
      reachable: true,
      nextAt: '2099-01-01T09:00:00.000Z',
      undeliveredAt: null,
      call: null,
    },
  }),
  line(3, 'Solène Marchetti', {
    status: 'in_review',
    civility: 'Mme',
    what: 'tax_residence',
    dueOn: '2026-12-19',
    bucket: 'within30Days',
    update: {
      since: '2026-11-19T09:00:00.000Z',
      answerBy: null,
      sentAt: '2026-12-01T09:00:00.000Z',
    },
  }),
  line(4, 'Aurélien Castel', {
    dueOn: '2027-01-14',
    sentToHolder: { at: '2026-12-02T09:00:00.000Z', byMe: true },
  }),
  line(5, 'Inès Vautrin', {
    civility: 'Mme',
    what: 'identity',
    dueOn: '2027-02-02',
    invitation: { sentAt: '2026-11-18T09:00:00.000Z' },
  }),
  line(6, 'Romain Feuillade', {
    refused: { at: '2026-12-03T09:00:00.000Z', reason: 'copie illisible' },
    remind: {
      to: { personId: 'p-6', name: 'Romain Feuillade' },
      reachable: false,
      nextAt: null,
      undeliveredAt: '2026-11-27T09:00:00.000Z',
      call: { phone: '+33 6 00 00 00 99', email: 'r.feuillade@exemple-demo.fr' },
    },
  }),
  line(7, 'Clémence Arnoult', {
    civility: 'Mme',
    dueOn: '2027-02-24',
    followedBy: { me: true, name: null },
    notInvited: {
      email: 'c.arnoult@exemple-demo.fr',
      lastName: 'Arnoult',
      firm: 'Ardéval Patrimoine',
      enteredBy: { me: true, name: null },
    },
    remind: {
      to: { personId: 'p-7', name: 'Clémence Arnoult' },
      reachable: false,
      nextAt: null,
      undeliveredAt: null,
      call: { phone: null, email: 'c.arnoult@exemple-demo.fr' },
    },
  }),
  line(8, 'Gaspard Lemercier', {
    dueOn: '2027-02-26',
    notInvited: {
      email: null,
      lastName: 'Lemercier',
      firm: 'Ardéval Patrimoine',
      enteredBy: { me: false, name: 'Adèle Fontanet' },
    },
    followedBy: { me: false, name: 'Adèle Fontanet' },
    remind: {
      to: { personId: 'p-8', name: 'Gaspard Lemercier' },
      reachable: false,
      nextAt: null,
      undeliveredAt: null,
      call: { phone: '+33 6 00 00 00 98', email: null },
    },
  }),
  line(9, 'Maëlle Courtenay', {
    civility: 'Mme',
    dueOn: '2027-02-27',
    notInvited: {
      email: null,
      lastName: 'Courtenay',
      firm: 'Ardéval Patrimoine',
      enteredBy: { me: true, name: null },
    },
    remind: {
      to: { personId: 'p-9', name: 'Maëlle Courtenay' },
      reachable: false,
      nextAt: null,
      undeliveredAt: null,
      call: { phone: null, email: null },
    },
  }),
  line(10, 'Bastien Ollier', {
    holderName: 'Ollier Développement SAS',
    holderType: 'organisation',
    dueOn: '2027-03-02',
    notInvited: {
      email: 'b.ollier@exemple-demo.fr',
      lastName: 'Ollier',
      firm: 'Ardéval Patrimoine',
      enteredBy: { me: true, name: null },
      for: { company: 'Ollier Développement SAS', role: 'legal_representative' },
    },
    remind: {
      to: { personId: 'p-10', name: 'Bastien Ollier' },
      reachable: false,
      nextAt: null,
      undeliveredAt: null,
      call: { phone: null, email: 'b.ollier@exemple-demo.fr' },
    },
  }),
]

/**
 * The household's company (`accessibility-partner.mjs`, Valombre Conseil), whose legal
 * representative was invited and never signed in: PAR-21-foyer's line in « Ce qui est attendu »
 * offers « Renvoyer l'invitation à Hector Valombre » (#574), read from this list as the
 * stand-in serves `updates-due` whatever its `holder`.
 */
const HOUSEHOLD_COMPANY = {
  ...line(0, 'Valombre Conseil', {
    holderType: 'organisation',
    client: { personId: 'person-audit-4', name: 'Hector Valombre' },
    status: 'update_due',
    escalationState: 'investor_reminded',
    update: { since: '2026-11-20', answerBy: null, sentAt: null },
    invitation: { sentAt: '2026-11-20T09:00:00.000Z' },
    what: 'identity',
    dueOn: '2026-11-30',
    bucket: 'overdue',
    reminders: { count: 1, lastAt: '2026-11-25T09:00:00.000Z', dates: ['2026-11-25T09:00:00.000Z'] },
    remind: {
      to: { personId: 'person-audit-4', name: 'Hector Valombre' },
      reachable: true,
      nextAt: '2026-11-27T09:00:00.000Z',
      undeliveredAt: null,
      call: null,
    },
  }),
  holderId: 'holder-audit-5',
  household: { id: 'household-audit', name: 'Foyer Valombre' },
}

export const UPDATES_DUE = {
  scope: 'firm',
  asOf: '2026-12-02T09:00:00.000Z',
  me: { civility: 'M.' },
  overdue: 2,
  within30Days: 2,
  within90Days: 7,
  clients: [...CLIENTS, HOUSEHOLD_COMPANY],
}

/**
 * The file « Aider le client » reads on Aurélien Castel's review (D2 v173 `PAR-26-suite` state
 * 3): a block unchanged, the address entered by another adviser of the firm beside « Avant »,
 * the client's own tax step.
 */
export const AID_FILE = {
  id: 'f-4',
  status: 'update_due',
  blocks: [
    {
      id: 'aid-identity',
      kind: 'identity',
      status: 'up_to_date',
      validUntil: '2031-06-11',
      data: {
        firstNames: 'Aurélien',
        lastName: 'Castel',
        idDocument: { type: 'id_card', effectiveExpiresOn: '2031-06-11' },
      },
      source: 'holder',
      createdAt: '2025-01-14T09:00:00.000Z',
    },
    {
      id: 'aid-contact',
      kind: 'contact',
      status: 'pending_validation',
      validUntil: null,
      data: {
        address: { line1: '14 rue des Tanneurs', postalCode: '67000', city: 'Strasbourg', country: 'FR' },
        proof: { source: 'email', receivedOn: '2026-12-01' },
      },
      source: 'adviser_on_behalf',
      enteredBy: 'audit-other-adviser',
      enteredByName: 'Nadia Ferrand',
      createdAt: '2026-12-02T09:00:00.000Z',
      previous: {
        address: { line1: '3 place Kléber', postalCode: '67000', city: 'Strasbourg', country: 'FR' },
      },
    },
    {
      id: 'aid-situation',
      kind: 'wealth_and_source_of_funds',
      status: 'up_to_date',
      validUntil: null,
      data: {},
      source: 'holder',
      createdAt: '2025-01-14T09:00:00.000Z',
    },
    {
      id: 'aid-tax',
      kind: 'tax_residence',
      status: 'up_to_date',
      validUntil: null,
      data: { residences: [{ country: 'FR' }] },
      source: 'holder',
      createdAt: '2025-01-14T09:00:00.000Z',
    },
    {
      id: 'aid-bank',
      kind: 'bank_details',
      status: 'up_to_date',
      validUntil: null,
      data: { iban: 'FR76 3000 6000 0112 3456 7890 189' },
      source: 'holder',
      createdAt: '2025-01-14T09:00:00.000Z',
    },
  ],
}

/**
 * « Aider le client » on Bertrand Ollivier's identity piece (D2 v184 `PAR-26-aide` 18 e), reopened
 * from his adviser's draft: both faces read, the expiry corrected, ready to send.
 */
export const AID_IDENTITY_FILE = {
  id: 'f-2',
  status: 'update_due',
  blocks: [
    {
      id: 'aid-id-identity',
      kind: 'identity',
      status: 'up_to_date',
      validUntil: '2026-12-08',
      data: {
        firstNames: 'Bertrand',
        lastName: 'Ollivier',
        idDocument: { type: 'identity_card', expiresOn: '2026-12-08' },
      },
      source: 'holder',
      createdAt: '2023-12-08T09:00:00.000Z',
    },
    {
      id: 'aid-id-contact',
      kind: 'contact',
      status: 'up_to_date',
      validUntil: null,
      data: {},
      source: 'holder',
      createdAt: '2023-12-08T09:00:00.000Z',
    },
    {
      id: 'aid-id-situation',
      kind: 'wealth_and_source_of_funds',
      status: 'up_to_date',
      validUntil: null,
      data: {},
      source: 'holder',
      createdAt: '2023-12-08T09:00:00.000Z',
    },
  ],
}
export const AID_IDENTITY_DRAFT = {
  data: {
    front: { documentId: id(91), name: 'cni-ollivier-recto.jpg', read: true },
    back: { documentId: id(92), name: 'cni-ollivier-verso.jpg', read: true },
    source: 'email',
    receivedOn: '02/12/2026',
    fields: {
      type: 'identity_card',
      number: 'DEMO0000L41',
      expiresOn: '19/11/2036',
      issuedOn: '20/11/2026',
    },
    read: {
      type: 'identity_card',
      number: 'DEMO0000L41',
      expiresOn: '2035-11-19',
      issuedOn: '2026-11-20',
      issuingCountry: 'FR',
      lastName: 'Ollivier',
      firstNames: 'Bertrand',
    },
  },
  savedAt: '2026-12-02T10:00:00.000Z',
}
