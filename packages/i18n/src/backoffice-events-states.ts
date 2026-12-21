// BO-82's states as D3 v153 draws them (#509, lot 7, #439): a call's share against what is
// already called, an amount given at the announcement, the pages after payment, after the
// assembly is held and after a cancellation; BO-80's refund line.

export const boEventStatesFr = {
  // Confirmation of a call (`BO-82-confirmation-appel`, `BO-82-echeance-etats` 1).
  'bo.ev.c.share.help': 'Décidée par le fonds, jamais calculée ici.',
  'bo.ev.c.share.called': '{{pct}} de l’engagement de chacun sont déjà appelés.',
  'bo.ev.c.share.over':
    'Avec {{typed}}, chaque porteur serait appelé à {{reach}} de son engagement. {{left}} au plus restent à appeler.',
  'bo.ev.c.share.fact': 'Part appelée',
  'bo.ev.c.share.after': '{{pct}} appelés après cet appel',
  'bo.ev.c.committed.before': 'Déjà appelés : {{pct}}',
  'bo.ev.col.calledBefore': 'Déjà appelé',
  'bo.ev.c.above.row': 'Au-delà de l’engagement',
  'bo.ev.c.above.title': '{{n}} porteurs seraient appelés au-delà de leur engagement',
  'bo.ev.c.above.title.one': '1 porteur serait appelé au-delà de son engagement',
  'bo.ev.c.above.body':
    '{{names}}. L’aperçu les montre ; la confirmation n’est pas possible tant que la part dépasse ce qui reste à appeler.',
  'bo.ev.c.above.body.one':
    '{{names}}. L’aperçu le montre ; la confirmation n’est pas possible tant que la part dépasse ce qui reste à appeler.',
  'bo.ev.c.above.go':
    'Un porteur serait appelé au-delà de son engagement : corrigez la part appelée.',
  // An amount given at the announcement (`BO-82-echeance-etats` 2).
  'bo.ev.c.amount.announced':
    'Repris de l’annonce du {{date}}. Changez-le si le fonds a décidé un autre montant : le montant confirmé fait foi.',
  'bo.ev.fact.amount.announced': 'Annoncé, à confirmer',
  'bo.ev.c.share.announced':
    'Reprise de l’annonce du {{date}}. Changez-la si le fonds a décidé une autre part : la part confirmée fait foi.',
  'bo.ev.c.step1.capital_call': '1. Saisir la part appelée et l’avis',
  // An assembly past its day (`BO-82-assemblee`, aligned in v153).
  'bo.ev.track.toHold.due': 'À marquer comme tenue',

  // Paid (`BO-82-appel-paye`, `BO-82-distribution-payee`).
  'bo.ev.fact.total.matched.all': 'Rapproché en entier',
  'bo.ev.fact.due.paid.sameDay': 'Payée ce jour-là',
  'bo.ev.fact.due.paid.on': 'Payée le {{date}}',
  'bo.ev.pay.received.late': 'Virement reçu le {{date}}, {{n}} jours après la date limite',
  'bo.ev.pay.received.late.one': 'Virement reçu le {{date}}, 1 jour après la date limite',
  'bo.ev.pay.count.matched': '{{n}} paiements rapprochés',
  'bo.ev.pay.count.matched.one': '1 paiement rapproché',
  'bo.ev.pay.count.sent': '{{n}} paiements envoyés',
  'bo.ev.pay.count.sent.one': '1 paiement envoyé',
  'bo.ev.track.received': 'Paiements reçus',
  'bo.ev.track.received.meta': '{{n}} rapprochés sur {{of}}',
  'bo.ev.track.received.meta.one': '1 rapproché sur 1',
  'bo.ev.track.paid.matched': 'Le {{date}}, au rapprochement du dernier paiement',
  'bo.ev.track.paid.sent': '{{n}} paiements envoyés, écrits dans chaque portefeuille',
  'bo.ev.track.paid.sent.one': '1 paiement envoyé, écrit dans le portefeuille',
  'bo.ev.read.calendar.capital_call.paid': '« Payé le {{date}} », avec le montant',
  'bo.ev.read.calendar.distribution.paid': '« Reçu le {{date}} », avec leur montant',
  'bo.ev.read.portfolio': 'Dans leur portefeuille',
  'bo.ev.read.portfolio.distribution': 'La distribution, parmi les opérations',

  // Held (`BO-82-assemblee-tenue`).
  'bo.ev.fact.held': 'Tenue',
  'bo.ev.fact.held.on': 'Le {{date}}',
  'bo.ev.fact.held.marked': 'Marquée le {{date}}',
  'bo.ev.fact.held.marked.me': 'Marquée le {{date}}, par vous',
  'bo.ev.fact.held.marked.by': 'Marquée le {{date}}, par {{name}}',
  'bo.ev.convoked.note.held':
    'Ceux qui détiennent le fonds. L’assemblée est « Tenue » dans le calendrier de chacun ; sa convocation reste dans ses documents.',
  'bo.ev.track.held.marked': 'Marquée le {{date}}',
  'bo.ev.track.held.marked.by': 'Marquée le {{date}}, par {{name}}',

  // Cancelled (`BO-82-annulee`).
  'bo.ev.fact.due.nothingPaid': 'Rien n’a été payé',
  'bo.ev.fact.due.notHeld': 'Pas tenue',
  'bo.ev.x.calendar.text.assembly':
    'L’assemblée reste visible, barrée, à l’état « Annulée », dans « Assemblées et votes » ; elle quitte leur calendrier.',
  'bo.ev.fact.due.wontHappen': 'N’aura pas lieu',
  'bo.ev.amount.neverConfirmed': 'Jamais confirmé',
  'bo.ev.fact.cancelled': 'Annulée',
  'bo.ev.cancelled.staffOnly': 'Lu au back-office seulement',
  'bo.ev.cancelled.written': 'Écrit le {{date}} à {{time}}.',
  'bo.ev.cancelled.written.by': 'Écrit par {{name}}, le {{date}} à {{time}}.',
  'bo.ev.read.calendar.cancelled': 'L’échéance du {{date}}, à l’état « Annulée », sans le motif',
  'bo.ev.read.calendar.cancelled.assembly':
    'L’assemblée du {{date}}, barrée, à l’état « Annulée », avec le motif ; elle quitte leur calendrier',
  'bo.ev.read.assemblies': 'Dans « Assemblées et votes »',
  'bo.ev.cancelled.readByHolders': 'Lu aussi par les porteurs',
  'bo.ev.read.message.cancelled.assembly':
    'Envoyé le {{date}} aux {{n}} entités, à leurs conseillers et à leurs cabinets, sans détail',
  'bo.ev.read.message.cancelled.assembly.one':
    'Envoyé le {{date}} à l’entité, à son conseiller et à son cabinet, sans détail',
  'bo.ev.read.message': 'Message',
  'bo.ev.read.message.cancelled':
    'Envoyé le {{date}} aux {{n}} porteurs, à leurs conseillers et à leurs cabinets, sans montant',
  'bo.ev.read.message.cancelled.one':
    'Envoyé le {{date}} au porteur, à son conseiller et à son cabinet, sans montant',
  'bo.ev.cancelled.final.distribution':
    'Une échéance annulée ne se rouvre pas et n’a plus d’action : pour payer cette distribution, annoncez-en une nouvelle.',
  'bo.ev.cancelled.final.capital_call':
    'Une échéance annulée ne se rouvre pas et n’a plus d’action : pour faire cet appel de fonds, annoncez-en un nouveau.',
  'bo.ev.cancelled.final.assembly':
    'Une échéance annulée ne se rouvre pas et n’a plus d’action : pour tenir cette assemblée, annoncez-en une nouvelle.',
  'bo.ev.track.cancelled.told': '{{n}} porteurs prévenus',
  'bo.ev.track.cancelled.told.one': '1 porteur prévenu',
}

export const boEventStatesEn: Record<keyof typeof boEventStatesFr, string> = {
  'bo.ev.c.share.help': 'Decided by the fund, never computed here.',
  'bo.ev.c.share.called': '{{pct}} of each one’s commitment is already called.',
  'bo.ev.c.share.over':
    'With {{typed}}, each holder would be called up to {{reach}} of their commitment. At most {{left}} remains to be called.',
  'bo.ev.c.share.fact': 'Share called',
  'bo.ev.c.share.after': '{{pct}} called after this call',
  'bo.ev.c.committed.before': 'Already called: {{pct}}',
  'bo.ev.col.calledBefore': 'Already called',
  'bo.ev.c.above.row': 'Beyond the commitment',
  'bo.ev.c.above.title': '{{n}} holders would be called beyond their commitment',
  'bo.ev.c.above.title.one': '1 holder would be called beyond their commitment',
  'bo.ev.c.above.body':
    '{{names}}. The preview shows them; the confirmation is not possible while the share exceeds what remains to be called.',
  'bo.ev.c.above.body.one':
    '{{names}}. The preview shows them; the confirmation is not possible while the share exceeds what remains to be called.',
  'bo.ev.c.above.go': 'A holder would be called beyond their commitment: correct the share called.',
  'bo.ev.c.amount.announced':
    'Taken from the announcement of {{date}}. Change it if the fund decided another amount: the confirmed amount prevails.',
  'bo.ev.fact.amount.announced': 'Announced, to be confirmed',
  'bo.ev.c.share.announced':
    'Taken from the announcement of {{date}}. Change it if the fund decided another share: the confirmed share prevails.',
  'bo.ev.c.step1.capital_call': '1. Enter the share called and the notice',
  'bo.ev.track.toHold.due': 'To mark as held',

  'bo.ev.fact.total.matched.all': 'Matched in full',
  'bo.ev.fact.due.paid.sameDay': 'Paid that day',
  'bo.ev.fact.due.paid.on': 'Paid on {{date}}',
  'bo.ev.pay.received.late': 'Transfer received on {{date}}, {{n}} days after the deadline',
  'bo.ev.pay.received.late.one': 'Transfer received on {{date}}, 1 day after the deadline',
  'bo.ev.pay.count.matched': '{{n}} payments matched',
  'bo.ev.pay.count.matched.one': '1 payment matched',
  'bo.ev.pay.count.sent': '{{n}} payments sent',
  'bo.ev.pay.count.sent.one': '1 payment sent',
  'bo.ev.track.received': 'Payments received',
  'bo.ev.track.received.meta': '{{n}} matched out of {{of}}',
  'bo.ev.track.received.meta.one': '1 matched out of 1',
  'bo.ev.track.paid.matched': 'On {{date}}, when the last payment was matched',
  'bo.ev.track.paid.sent': '{{n}} payments sent, written in each portfolio',
  'bo.ev.track.paid.sent.one': '1 payment sent, written in the portfolio',
  'bo.ev.read.calendar.capital_call.paid': '« Paid on {{date}} », with the amount',
  'bo.ev.read.calendar.distribution.paid': '« Received on {{date}} », with their amount',
  'bo.ev.read.portfolio': 'In their portfolio',
  'bo.ev.read.portfolio.distribution': 'The distribution, among the operations',

  'bo.ev.fact.held': 'Held',
  'bo.ev.fact.held.on': 'On {{date}}',
  'bo.ev.fact.held.marked': 'Marked on {{date}}',
  'bo.ev.fact.held.marked.me': 'Marked on {{date}}, by you',
  'bo.ev.fact.held.marked.by': 'Marked on {{date}}, by {{name}}',
  'bo.ev.convoked.note.held':
    'Those who hold the fund. The meeting is « Held » in each one’s calendar; its notice stays in their documents.',
  'bo.ev.track.held.marked': 'Marked on {{date}}',
  'bo.ev.track.held.marked.by': 'Marked on {{date}}, by {{name}}',

  'bo.ev.fact.due.nothingPaid': 'Nothing was paid',
  'bo.ev.fact.due.notHeld': 'Not held',
  'bo.ev.x.calendar.text.assembly':
    'The meeting stays visible, struck through, as “Cancelled”, in “Meetings and votes”; it leaves their calendar.',
  'bo.ev.fact.due.wontHappen': 'Will not take place',
  'bo.ev.amount.neverConfirmed': 'Never confirmed',
  'bo.ev.fact.cancelled': 'Cancelled',
  'bo.ev.cancelled.staffOnly': 'Read in the back office only',
  'bo.ev.cancelled.written': 'Written on {{date}} at {{time}}.',
  'bo.ev.cancelled.written.by': 'Written by {{name}}, on {{date}} at {{time}}.',
  'bo.ev.read.calendar.cancelled': 'The date of {{date}}, as « Cancelled », without the reason',
  'bo.ev.read.calendar.cancelled.assembly':
    'The meeting of {{date}}, struck through, as « Cancelled », with the reason; it leaves their calendar',
  'bo.ev.read.assemblies': 'In « Meetings and votes »',
  'bo.ev.cancelled.readByHolders': 'Read by the holders too',
  'bo.ev.read.message.cancelled.assembly':
    'Sent on {{date}} to the {{n}} entities, their advisers and their firms, with no detail',
  'bo.ev.read.message.cancelled.assembly.one':
    'Sent on {{date}} to the entity, its adviser and its firm, with no detail',
  'bo.ev.read.message': 'Message',
  'bo.ev.read.message.cancelled':
    'Sent on {{date}} to the {{n}} holders, their advisers and their firms, with no amount',
  'bo.ev.read.message.cancelled.one':
    'Sent on {{date}} to the holder, their adviser and their firm, with no amount',
  'bo.ev.cancelled.final.distribution':
    'A cancelled date does not reopen and has no action left: to pay this distribution, announce a new one.',
  'bo.ev.cancelled.final.capital_call':
    'A cancelled date does not reopen and has no action left: to make this capital call, announce a new one.',
  'bo.ev.cancelled.final.assembly':
    'A cancelled date does not reopen and has no action left: to hold this meeting, announce a new one.',
  'bo.ev.track.cancelled.told': '{{n}} holders told',
  'bo.ev.track.cancelled.told.one': '1 holder told',
}
