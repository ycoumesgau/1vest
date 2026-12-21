/**
 * PAR-31 by a client's company (D2 v211 `PAR-31-etats`, #1245): the banner that names the client,
 * then the company that subscribes, its signatory and its beneficial owners; step 1's
 * subscribers; step 3 sent to the company's signatory.
 */
export const partnerJourneyCompanyFr = {
  'partner.journey.company.via': 'Via sa société',
  'partner.journey.company.siren': 'SIREN {{siren}} (fictif)',
  'partner.journey.company.signer': 'Signataire',
  'partner.journey.company.owner': 'Bénéficiaire effectif',
  'partner.journey.company.owner.many': 'Bénéficiaires effectifs',
  'partner.journey.company.owner.none': 'À déclarer dans le dossier de la société',
  'partner.journey.company.kind.operating_company': 'société opérationnelle',
  'partner.journey.company.kind.family_holding': 'holding patrimoniale',
  'partner.journey.company.kind.listed': 'société cotée',
  'partner.journey.company.kind.regulated': 'entité régulée',
  'partner.journey.company.kind.investment_fund': 'fonds d’investissement',
  'partner.journey.company.kind.association': 'association',
  'partner.journey.company.kind.other': 'société',
  'partner.journey.company.signer.meta': 'signataire {{who}}',
  'partner.journey.company.signer.none': 'signataire à désigner dans le dossier de la société',
  'partner.journey.company.restricted':
    'opérations restreintes tant que la revue du dossier n’est pas faite',
  'partner.journey.company.refused': 'dossier refusé par 1vest',
  'partner.journey.company.refused.on': 'dossier refusé par 1vest le {{date}}',
  'partner.journey.company.note':
    '{{name}} signe pour {{company}} : c’est lui qui lira les documents et signera ; le bulletin et les rappels lui sont adressés.',
  'partner.journey.company.note.f':
    '{{name}} signe pour {{company}} : c’est elle qui lira les documents et signera ; le bulletin et les rappels lui sont adressés.',
  'partner.journey.company.saved_order.meta':
    '{{client}}, via {{company}} · {{line}} · total à régler {{total}}',
  'partner.journey.company.todo.file': 'Confirmer et signer le dossier de la société',
  'partner.journey.company.todo.file.sent': 'Envoyé le {{date}} · en attente de {{name}}',
  'partner.journey.company.todo.review':
    'Valider le dossier de la société et les pouvoirs du signataire',
  'partner.journey.company.todo.declarations': 'Accepter les déclarations, pour la société',
  'partner.journey.company.todo.sign': 'Signer le bulletin, en tant que {{office}}',
  'partner.journey.company.todo.sign.signatory': 'Signer le bulletin, pour la société',
  'partner.journey.company.addressed':
    'Le bulletin est au nom de {{company}}. Il est adressé à {{name}}, qui reçoit aussi les rappels.',
  'partner.journey.company.card.held': 'envoi au signataire après validation du dossier par 1vest',
  'partner.journey.company.held':
    'Vous pourrez l’envoyer à {{name}} une fois le dossier de {{company}} validé par 1vest. La souscription reste enregistrée en attendant.',
  'partner.journey.company.send': 'Envoyer à {{name}}',
  'partner.journey.company.step.send': 'Envoi à {{name}}',
}

export const partnerJourneyCompanyEn: Record<keyof typeof partnerJourneyCompanyFr, string> = {
  'partner.journey.company.via': 'Through their company',
  'partner.journey.company.siren': 'SIREN {{siren}} (fictitious)',
  'partner.journey.company.signer': 'Signatory',
  'partner.journey.company.owner': 'Beneficial owner',
  'partner.journey.company.owner.many': 'Beneficial owners',
  'partner.journey.company.owner.none': 'To be declared in the company’s file',
  'partner.journey.company.kind.operating_company': 'operating company',
  'partner.journey.company.kind.family_holding': 'family holding company',
  'partner.journey.company.kind.listed': 'listed company',
  'partner.journey.company.kind.regulated': 'regulated entity',
  'partner.journey.company.kind.investment_fund': 'investment fund',
  'partner.journey.company.kind.association': 'association',
  'partner.journey.company.kind.other': 'company',
  'partner.journey.company.signer.meta': 'signatory {{who}}',
  'partner.journey.company.signer.none': 'signatory to be named in the company’s file',
  'partner.journey.company.restricted': 'operations restricted until the file’s review is done',
  'partner.journey.company.refused': 'file refused by 1vest',
  'partner.journey.company.refused.on': 'file refused by 1vest on {{date}}',
  'partner.journey.company.note':
    '{{name}} signs for {{company}}: he reads the documents and signs; the form and the reminders are sent to him.',
  'partner.journey.company.note.f':
    '{{name}} signs for {{company}}: she reads the documents and signs; the form and the reminders are sent to her.',
  'partner.journey.company.saved_order.meta':
    '{{client}}, through {{company}} · {{line}} · total to pay {{total}}',
  'partner.journey.company.todo.file': 'Confirm and sign the company’s file',
  'partner.journey.company.todo.file.sent': 'Sent on {{date}} · waiting for {{name}}',
  'partner.journey.company.todo.review': 'Approve the company’s file and the signatory’s powers',
  'partner.journey.company.todo.declarations': 'Accept the declarations, for the company',
  'partner.journey.company.todo.sign': 'Sign the form, as {{office}}',
  'partner.journey.company.todo.sign.signatory': 'Sign the form, for the company',
  'partner.journey.company.addressed':
    'The form is in the name of {{company}}. It is sent to {{name}}, who also receives the reminders.',
  'partner.journey.company.card.held': 'sent to the signatory once 1vest has validated the file',
  'partner.journey.company.held':
    'You can send it to {{name}} once 1vest has validated the file of {{company}}. The subscription stays saved meanwhile.',
  'partner.journey.company.send': 'Send to {{name}}',
  'partner.journey.company.step.send': 'Sending to {{name}}',
}
