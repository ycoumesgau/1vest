// The papers of the seed's assemblies and consultation on a simulated institutional fund (INV-29,
// INV-28; D1 v269 `AssembleesVotes`, `Consultation`): a convocation, minutes, a consultation's
// letter, a resolution's text. Rendered in French, as the fund's papers are; each one says on
// every page that it is an example of the demonstration (foundations 14).
export const assemblyPapersFr = {
  'paper.header': 'Exemple de démonstration\n{{fund}}',
  'paper.page': 'Page {{n}} sur {{total}}',
  'paper.tag': 'Exemple de démonstration',
  'paper.banner.title': 'Document de démonstration',
  'paper.banner.text':
    'Ce document est un exemple posé sur la démonstration. Il n’émane pas de 1vest et n’engage personne.',
  'paper.fund': 'Fonds',
  'paper.manager': 'Société de gestion',
  'paper.convocation.title': 'Convocation à l’assemblée annuelle des porteurs du {{date}}',
  'paper.convocation.heading': 'Convocation à l’assemblée annuelle des porteurs',
  'paper.convocation.date': 'Date de l’assemblée',
  'paper.convocation.place': 'Lieu',
  'paper.convocation.place_value': 'Au siège de la société de gestion, ou à distance',
  'paper.convocation.agenda': 'Ordre du jour',
  'paper.convocation.items':
    'Rapport de la société de gestion sur l’exercice {{year}}|Approbation des comptes de l’exercice {{year}}|Point sur les investissements et les appels de fonds|Questions des porteurs',
  'paper.convocation.proxy':
    'Chaque porteur peut se faire représenter par un mandataire de son choix. Les documents de l’assemblée sont dans votre espace investisseur, rubrique Documents.',
  'paper.minutes.title': 'Procès-verbal de l’assemblée annuelle des porteurs du {{date}}',
  'paper.minutes.heading': 'Procès-verbal de l’assemblée annuelle des porteurs',
  'paper.minutes.present': 'Présents ou représentés',
  'paper.minutes.present_value': '81,4 % des engagements du fonds (valeur d’exemple)',
  'paper.minutes.decisions': 'Décisions',
  'paper.minutes.items':
    'Approbation des comptes de l’exercice {{year}} : adoptée|Rapport de la société de gestion : présenté, sans observation',
  'paper.letter.title': 'Lettre de consultation des investisseurs',
  'paper.letter.heading': 'Consultation des investisseurs',
  'paper.letter.opens': 'Ouverte le',
  'paper.letter.closes': 'Clôture',
  'paper.letter.closes_value': '{{date}} à 18 h, heure de Paris',
  'paper.letter.resolutions': 'Résolutions soumises au vote',
  'paper.letter.how':
    'Un signataire de chaque entité vote pour elle, résolution par résolution, dans son espace investisseur, et confirme son vote par un code reçu par e-mail. Le vote pèse la part de l’entité dans les engagements du fonds.',
  'paper.letter.rule':
    'Une résolution est adoptée une fois qu’elle a recueilli plus de la moitié des engagements du fonds. Règle d’exemple : c’est celle du règlement du fonds qui s’applique.',
  'paper.resolution.title': 'Texte de la résolution {{n}}',
  'paper.resolution.heading': 'Résolution {{n}} sur {{of}}',
  'paper.resolution.1.title': 'Prolonger de douze mois la période d’investissement du fonds',
  'paper.resolution.1.text':
    'La période d’investissement prendrait fin le 30/06/2028 au lieu du 30/06/2027.',
  'paper.resolution.1.full':
    'Les porteurs décident de prolonger de douze mois la période d’investissement du fonds. La période d’investissement prendrait ainsi fin le 30/06/2028 au lieu du 30/06/2027. Les autres stipulations du règlement du fonds restent inchangées.',
  'paper.resolution.2.title':
    'Porter de 10 % à 15 % la part du fonds qui peut être prêtée à une même société',
  'paper.resolution.2.text':
    'La limite par société passerait de 10 % à 15 % des engagements du fonds.',
  'paper.resolution.2.full':
    'Les porteurs décident de porter de 10 % à 15 % des engagements du fonds le montant qui peut être prêté à une même société et aux sociétés qu’elle contrôle. Les autres règles de répartition des risques du fonds restent inchangées.',
  'paper.resolution.3.title': 'Nommer un septième membre au comité consultatif',
  'paper.resolution.3.text': 'Le comité consultatif compterait sept membres au lieu de six.',
  'paper.resolution.3.full':
    'Les porteurs décident de porter de six à sept le nombre des membres du comité consultatif. Le septième membre est choisi parmi les représentants des porteurs, pour la durée restante du fonds.',
} as const

export const assemblyPapersEn: Record<keyof typeof assemblyPapersFr, string> = {
  'paper.header': 'Demonstration example\n{{fund}}',
  'paper.page': 'Page {{n}} of {{total}}',
  'paper.tag': 'Demonstration example',
  'paper.banner.title': 'Demonstration document',
  'paper.banner.text':
    'This document is an example made for the demonstration. It does not come from 1vest and binds no one.',
  'paper.fund': 'Fund',
  'paper.manager': 'Management company',
  'paper.convocation.title': 'Notice of the annual meeting of unitholders of {{date}}',
  'paper.convocation.heading': 'Notice of the annual meeting of unitholders',
  'paper.convocation.date': 'Date of the meeting',
  'paper.convocation.place': 'Place',
  'paper.convocation.place_value': 'At the management company’s office, or remotely',
  'paper.convocation.agenda': 'Agenda',
  'paper.convocation.items':
    'Report of the management company on the {{year}} financial year|Approval of the {{year}} accounts|Update on investments and capital calls|Unitholders’ questions',
  'paper.convocation.proxy':
    'Each unitholder may be represented by a proxy of their choice. The meeting’s documents are in your investor space, under Documents.',
  'paper.minutes.title': 'Minutes of the annual meeting of unitholders of {{date}}',
  'paper.minutes.heading': 'Minutes of the annual meeting of unitholders',
  'paper.minutes.present': 'Present or represented',
  'paper.minutes.present_value': '81.4% of the fund’s commitments (example value)',
  'paper.minutes.decisions': 'Decisions',
  'paper.minutes.items':
    'Approval of the {{year}} accounts: adopted|Report of the management company: presented, without remark',
  'paper.letter.title': 'Letter of consultation of the investors',
  'paper.letter.heading': 'Consultation of the investors',
  'paper.letter.opens': 'Opened on',
  'paper.letter.closes': 'Closes',
  'paper.letter.closes_value': '{{date}} at 6 pm, Paris time',
  'paper.letter.resolutions': 'Resolutions put to the vote',
  'paper.letter.how':
    'A signatory of each entity votes for it, resolution by resolution, in their investor space, and confirms the vote with a code received by e-mail. The vote weighs the entity’s share of the fund’s commitments.',
  'paper.letter.rule':
    'A resolution is adopted once it has gathered more than half of the fund’s commitments. Example rule: the fund’s regulations apply.',
  'paper.resolution.title': 'Text of resolution {{n}}',
  'paper.resolution.heading': 'Resolution {{n}} of {{of}}',
  'paper.resolution.1.title': 'Extend the fund’s investment period by twelve months',
  'paper.resolution.1.text': 'The investment period would end on 30/06/2028 instead of 30/06/2027.',
  'paper.resolution.1.full':
    'The unitholders decide to extend the fund’s investment period by twelve months. The investment period would thus end on 30/06/2028 instead of 30/06/2027. The other provisions of the fund’s regulations remain unchanged.',
  'paper.resolution.2.title':
    'Raise from 10% to 15% the share of the fund that may be lent to one company',
  'paper.resolution.2.text':
    'The limit per company would rise from 10% to 15% of the fund’s commitments.',
  'paper.resolution.2.full':
    'The unitholders decide to raise from 10% to 15% of the fund’s commitments the amount that may be lent to one company and the companies it controls. The fund’s other risk-spreading rules remain unchanged.',
  'paper.resolution.3.title': 'Appoint a seventh member to the advisory committee',
  'paper.resolution.3.text': 'The advisory committee would have seven members instead of six.',
  'paper.resolution.3.full':
    'The unitholders decide to raise from six to seven the number of members of the advisory committee. The seventh member is chosen among the unitholders’ representatives, for the fund’s remaining term.',
}
