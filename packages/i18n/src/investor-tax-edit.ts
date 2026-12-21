// INV-106 opened from « Résidence fiscale et statut » (#954, D1 suite v12 `MiseAJourFiscalite`):
// the block in place with the PEP questions, the move abroad, what a change of PEP status sets off.

export const investorTaxEditFr = {
  'inv.update.head.edit.tax': 'Vous modifiez votre résidence fiscale et votre statut.',
  'inv.update.tax.edit.prior': 'Vous modifiez ce bloc. Votre déclaration du {{date}} : {{what}}.',
  'inv.update.tax.edit.pep.none':
    'aucune fonction publique importante, ni pour vous ni pour un proche',
  'inv.update.tax.edit.pep.self': 'une fonction publique importante, toujours exercée',
  'inv.update.tax.edit.pep.self.ended':
    'une fonction publique importante, exercée jusqu’au {{date}}',
  'inv.update.tax.edit.pep.close': 'une fonction publique importante déclarée pour un proche',
  'inv.update.tax.edit.move':
    'Vous partez vivre dans un autre pays ? Déclarez votre nouvelle adresse : votre résidence fiscale est mise à jour avec elle.',
  'inv.update.tax.edit.review':
    'Ce changement est revu par l’équipe conformité de 1vest, comme la loi le demande pour une fonction publique importante. Un justificatif de l’origine de votre patrimoine peut vous être demandé : il apparaîtra dans « Ce qui est attendu de vous ». Vos placements, vos distributions et vos relevés continuent normalement.',
  'inv.update.tax.edit.left':
    'Vous avez quitté cette fonction il y a moins d’un an ? Répondez « Oui » et indiquez la date de fin : la fonction compte encore pendant un an après sa fin.',
  'inv.update.tax.edit.cert':
    'Cette déclaration vaut auto-certification de votre résidence fiscale et couvre vos réponses sur une fonction publique importante. Vous la signez avec un code, au moment de l’envoi.',
  'inv.update.next.you.edit.tax': 'Vous modifiez et signez votre déclaration',
  'inv.update.next.you.edit.tax.meta': 'Un code, au moment de l’envoi',
  'inv.update.next.team.edit.tax': 'Nos équipes revoient votre déclaration',
  'inv.update.next.team.edit.tax.pep': 'L’équipe conformité revoit votre déclaration',
} as const

export const investorTaxEditEn: Record<keyof typeof investorTaxEditFr, string> = {
  'inv.update.head.edit.tax': 'You are changing your tax residence and status.',
  'inv.update.tax.edit.prior':
    'You are changing this block. Your declaration of {{date}}: {{what}}.',
  'inv.update.tax.edit.pep.none': 'no prominent public function, for you or for someone close',
  'inv.update.tax.edit.pep.self': 'a prominent public function, still held',
  'inv.update.tax.edit.pep.self.ended': 'a prominent public function, held until {{date}}',
  'inv.update.tax.edit.pep.close': 'a prominent public function declared for someone close',
  'inv.update.tax.edit.move':
    'Moving to another country? Declare your new address: your tax residence is updated with it.',
  'inv.update.tax.edit.review':
    '1vest’s compliance team reviews this change, as the law requires for a prominent public function. A proof of the source of your wealth may be asked of you: it will appear in “What is expected of you”. Your investments, distributions and statements carry on as usual.',
  'inv.update.tax.edit.left':
    'Left this function less than a year ago? Answer “Yes” and give its end date: the function still counts for a year after it ends.',
  'inv.update.tax.edit.cert':
    'This declaration is the self-certification of your tax residence and covers your answers on a prominent public function. You sign it with a code when you send it.',
  'inv.update.next.you.edit.tax': 'You change and sign your declaration',
  'inv.update.next.you.edit.tax.meta': 'A code, when you send it',
  'inv.update.next.team.edit.tax': 'Our teams review your declaration',
  'inv.update.next.team.edit.tax.pep': '1vest’s compliance team reviews your declaration',
}
