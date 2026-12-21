/**
 * BO-42 « 5. Catégorie d'investisseur », the answers the team sent on INV-62 (D3 v219
 * `BO-42-categorie-etats`, #1078 part 2): the thresholds, a « Oui » to « Entité régulée » no status
 * backs, the request to be treated as professional.
 */
export const boCategoryTeamFr = {
  'bo.cat.team.sent': 'Réponses de l’équipe',
  'bo.cat.team.sent.by': 'Envoyées par {{name}} le {{date}}, dans son espace',
  'bo.cat.team.sent.anonymous': 'Envoyées le {{date}}, dans son espace',
  'bo.cat.team.organisation': 'Statut déclaré par l’organisation',
  'bo.cat.team.organisation.value': '{{kind}}, non régulée',
  'bo.cat.team.organisation.none': 'Non régulée',
  'bo.cat.team.organisation.regulated': 'Entité régulée, sans statut réglementaire déclaré',
  'bo.cat.team.kind.operating': 'Société opérationnelle',
  'bo.cat.team.kind.holding': 'Société holding',
  'bo.cat.team.kind.listed': 'Société cotée ou filiale',
  'bo.cat.team.kind.investment_fund': 'Fonds d’investissement',
  'bo.cat.team.kind.association': 'Association ou fondation',
  'bo.cat.team.kind.other': 'Autre forme',
  'bo.cat.team.regulated.yes': 'Oui, selon l’équipe',
  'bo.cat.team.regulated.who': '{{regulator}}, numéro déclaré {{number}}',
  'bo.cat.team.check': 'À vérifier',
  'bo.cat.team.check.text':
    'Le statut déclaré par l’organisation ne le confirme pas. Vérifiez sur la liste de l’autorité, ou demandez l’agrément.',
  'bo.cat.team.check.ask': 'Demander un élément',
  'bo.cat.team.listed.where': '{{market}}, {{ticker}}',
  'bo.cat.team.proposed.check': 'À vérifier',
  'bo.cat.team.proposed.check.why':
    'Professionnel par nature si l’agrément est confirmé ; sinon, d’après la taille.',
  'bo.cat.team.proposed.size': 'Taille : {{n}} seuils sur 3 cochés par l’équipe',
  'bo.cat.team.proposed.small': 'Taille : {{n}} seuil sur 3.',
  'bo.cat.team.proposed.small.many': 'Taille : {{n}} seuils sur 3.',
  'bo.cat.team.proposed.request': 'La demande sur option est à juger sur ses pièces.',
  'bo.cat.team.request': 'Catégorie demandée',
  'bo.cat.team.request.by': 'Demandée par {{name}} le {{date}}',
  'bo.cat.team.request.anonymous': 'Demandée le {{date}}',
  'bo.cat.team.request.reason': 'Motif de l’équipe',
  'bo.cat.team.request.quoted': '« {{text}} »',
  'bo.cat.team.request.pieces': 'Pièces',
  'bo.cat.team.sizes': 'Seuils de taille cochés par l’équipe',
  'bo.cat.team.sizes.rule':
    'MIF II, annexe II, I.2 : deux seuils sur trois font un professionnel par nature. {{n}} sur 3 cochés.',
  'bo.cat.team.sizes.threshold': 'Seuil',
  'bo.cat.team.sizes.answer': 'Réponse de l’équipe',
  'bo.cat.team.size.balanceSheet': 'Total du bilan d’au moins 20 000 000 €',
  'bo.cat.team.size.turnover': 'Chiffre d’affaires net d’au moins 40 000 000 €',
  'bo.cat.team.size.equity': 'Capitaux propres d’au moins 2 000 000 €',
  'bo.cat.team.size.none': 'Sans réponse',
  // D3 v223 `BO-42-categorie-refus-etats` (#1133): the answer to the request on option.
  'bo.cat.team.refusal.note':
    'Retenir « Non professionnel » refuse la demande d’être traitée comme professionnel.',
  'bo.cat.team.refusal.label': 'Motif du refus',
  'bo.cat.team.decided.refused': 'Par {{who}}, le {{date}}. Demande sur option refusée.',
  'bo.cat.team.decided.refused.reason':
    'Par {{who}}, le {{date}}. Demande sur option refusée. Motif : « {{reason}} »',
  'bo.cat.team.decided.accepted': 'Par {{who}}, le {{date}}. Demande sur option acceptée.',
}

export const boCategoryTeamEn: Record<keyof typeof boCategoryTeamFr, string> = {
  'bo.cat.team.sent': 'The team’s answers',
  'bo.cat.team.sent.by': 'Sent by {{name}} on {{date}}, from their space',
  'bo.cat.team.sent.anonymous': 'Sent on {{date}}, from their space',
  'bo.cat.team.organisation': 'Status declared by the organisation',
  'bo.cat.team.organisation.value': '{{kind}}, not regulated',
  'bo.cat.team.organisation.none': 'Not regulated',
  'bo.cat.team.organisation.regulated': 'Regulated entity, no regulatory status declared',
  'bo.cat.team.kind.operating': 'Operating company',
  'bo.cat.team.kind.holding': 'Holding company',
  'bo.cat.team.kind.listed': 'Listed company or subsidiary',
  'bo.cat.team.kind.investment_fund': 'Investment fund',
  'bo.cat.team.kind.association': 'Association or foundation',
  'bo.cat.team.kind.other': 'Other form',
  'bo.cat.team.regulated.yes': 'Yes, according to the team',
  'bo.cat.team.regulated.who': '{{regulator}}, declared number {{number}}',
  'bo.cat.team.check': 'To check',
  'bo.cat.team.check.text':
    'The status declared by the organisation does not confirm it. Check the authority’s register, or ask for the authorisation.',
  'bo.cat.team.check.ask': 'Request an item',
  'bo.cat.team.listed.where': '{{market}}, {{ticker}}',
  'bo.cat.team.proposed.check': 'To check',
  'bo.cat.team.proposed.check.why':
    'Professional per se if the authorisation is confirmed; otherwise, from the size.',
  'bo.cat.team.proposed.size': 'Size: {{n}} thresholds of 3 ticked by the team',
  'bo.cat.team.proposed.small': 'Size: {{n}} threshold of 3.',
  'bo.cat.team.proposed.small.many': 'Size: {{n}} thresholds of 3.',
  'bo.cat.team.proposed.request': 'The request to opt in is to be judged on its documents.',
  'bo.cat.team.request': 'Category requested',
  'bo.cat.team.request.by': 'Requested by {{name}} on {{date}}',
  'bo.cat.team.request.anonymous': 'Requested on {{date}}',
  'bo.cat.team.request.reason': 'The team’s reason',
  'bo.cat.team.request.quoted': '“{{text}}”',
  'bo.cat.team.request.pieces': 'Documents',
  'bo.cat.team.sizes': 'Size thresholds ticked by the team',
  'bo.cat.team.sizes.rule':
    'MiFID II, annex II, I.2: two thresholds of three make a professional per se. {{n}} of 3 ticked.',
  'bo.cat.team.sizes.threshold': 'Threshold',
  'bo.cat.team.sizes.answer': 'The team’s answer',
  'bo.cat.team.size.balanceSheet': 'Balance sheet total of at least €20,000,000',
  'bo.cat.team.size.turnover': 'Net turnover of at least €40,000,000',
  'bo.cat.team.size.equity': 'Own funds of at least €2,000,000',
  'bo.cat.team.size.none': 'No answer',
  'bo.cat.team.refusal.note':
    'Retaining “Non-professional” refuses the request to be treated as professional.',
  'bo.cat.team.refusal.label': 'Reason for the refusal',
  'bo.cat.team.decided.refused': 'By {{who}}, on {{date}}. Request on option refused.',
  'bo.cat.team.decided.refused.reason':
    'By {{who}}, on {{date}}. Request on option refused. Reason: “{{reason}}”',
  'bo.cat.team.decided.accepted': 'By {{who}}, on {{date}}. Request on option accepted.',
}
