// « Aider le client » on a company's file under review (#1245, D2 v181 `PAR-26-suite` state 5, D2
// v184 `PAR-26-aide` 20 a and 20 b): texts as the frames write them. The reading's states the
// frames leave unwritten (in progress, a file unreadable, nothing read) follow the identity
// drawer's (18 a, 18 c, 18 d), the piece named as 20 a names it: « l'extrait ».
export const partnerAidCompanyFr = {
  'partner.aid.co.lead': 'La conformité de 1vest revoit ce dossier depuis le {{date}}.',
  'partner.aid.co.info':
    'Ce que vous préparez lui est transmis. Les nouvelles opérations restent restreintes jusqu’à sa décision ; distributions et rapports continuent.',
  'partner.aid.co.card.identity': 'Identité de la société',
  'partner.aid.co.card.ownership': 'Détention et contrôle',
  'partner.aid.co.card.people': 'Personnes',
  'partner.aid.co.card.tax': 'Auto-certification fiscale',
  'partner.aid.co.card.funds': 'Origine des fonds et compte',
  'partner.aid.co.line.extract': 'Extrait Kbis du {{date}}',
  'partner.aid.co.line.extract.due': 'Extrait Kbis du {{date}}, à remplacer',
  'partner.aid.co.line.extract.none': 'Aucun extrait Kbis au dossier',
  'partner.aid.co.line.extract.new': 'Nouvel extrait Kbis',
  'partner.aid.co.line.unchanged': 'Inchangés depuis le {{date}}',
  'partner.aid.co.line.people':
    'Représentant légal, signataire, bénéficiaires effectifs ; inchangées depuis le {{date}}',
  'partner.aid.co.line.tax': 'Réservée au représentant légal, qui la confirme en signant',
  'partner.aid.co.line.missing': 'Non renseignés',
  'partner.aid.co.due': 'À mettre à jour',
  'partner.aid.co.change.label': 'Extrait Kbis',
  'partner.aid.co.change.on': 'Du {{date}}',
  'partner.aid.co.change.none': 'Aucun',
  'partner.aid.co.doc.meeting': 'l’extrait remis en rendez-vous',
  'partner.aid.co.doc.email': 'l’extrait reçu par e-mail',
  'partner.aid.co.doc.post': 'l’extrait reçu par courrier',
  'partner.aid.co.doc.client_upload': 'l’extrait déposé par le client',
  'partner.aid.co.piece': 'Extrait Kbis',
  'partner.aid.co.drop': 'Déposez l’extrait Kbis de la société',
  'partner.aid.co.drop.hint':
    'Extrait de moins de trois mois ; PDF, JPEG, PNG ou HEIC, 20 Mo au plus',
  'partner.aid.co.reading': 'Lecture de l’extrait…',
  'partner.aid.co.unreadable':
    'Ce fichier n’a pas pu être lu. Il est peut-être protégé par un mot de passe, ou endommagé. Il a été supprimé.',
  'partner.aid.co.nothing':
    'Les informations n’ont pas pu être relevées sur l’extrait. La photo est peut-être floue, coupée ou prise avec un reflet. Saisissez-les en lisant la pièce, ou déposez une meilleure photo.',
  'partner.aid.co.unavailable':
    'La lecture automatique n’est pas disponible pour le moment. Saisissez les informations en lisant la pièce.',
  'partner.aid.co.readings':
    'La lecture automatique a atteint sa limite du jour. Saisissez les informations en lisant la pièce.',
  'partner.aid.co.date': 'Date de l’extrait',
  'partner.aid.co.legalName': 'Dénomination',
  'partner.aid.co.registrationNumber': 'SIREN',
  'partner.aid.co.president': 'Président',
  'partner.aid.co.fictitious': '{{siren}} (fictif)',
  'partner.aid.co.none': '—',
  'partner.aid.co.mark.read': 'Lu sur l’extrait',
  'partner.aid.co.mark.corrected': 'Corrigé par vous. Lu sur l’extrait : « {{value}} »',
  'partner.aid.co.help.missing': 'Non trouvé sur l’extrait ; saisissez-le',
  'partner.aid.co.check.both':
    'Concorde avec le registre national des entreprises et avec le dossier : même dénomination, même président.',
  'partner.aid.co.nature.note':
    'Changer la nature change les pièces que la conformité de 1vest demandera.',
  'partner.aid.co.error.future': 'Cette date est à venir. Saisissez la date indiquée sur la pièce.',
  'partner.aid.co.error.siren': 'Saisissez les 9 chiffres du SIREN.',
  'partner.aid.co.error.piece': 'Déposez l’extrait Kbis avant d’enregistrer.',
  'partner.aid.co.error.failed': 'L’extrait n’a pas pu être enregistré. Réessayez.',
  'partner.aid.co.unsaved':
    'Vous avez déposé un nouvel extrait Kbis pour {{company}}. Il n’est pas encore enregistré.',
  'partner.aid.co.unsaved.fields':
    'Vous avez modifié l’extrait Kbis de {{company}}. Ces modifications ne sont pas encore enregistrées.',
}

export const partnerAidCompanyEn: Record<keyof typeof partnerAidCompanyFr, string> = {
  'partner.aid.co.lead': '1vest’s compliance has been reviewing this file since {{date}}.',
  'partner.aid.co.info':
    'What you prepare is passed on to it. New transactions stay restricted until its decision; distributions and reports go on.',
  'partner.aid.co.card.identity': 'Company identity',
  'partner.aid.co.card.ownership': 'Ownership and control',
  'partner.aid.co.card.people': 'People',
  'partner.aid.co.card.tax': 'Tax self-certification',
  'partner.aid.co.card.funds': 'Source of funds and account',
  'partner.aid.co.line.extract': 'Kbis extract of {{date}}',
  'partner.aid.co.line.extract.due': 'Kbis extract of {{date}}, to be replaced',
  'partner.aid.co.line.extract.none': 'No Kbis extract on file',
  'partner.aid.co.line.extract.new': 'New Kbis extract',
  'partner.aid.co.line.unchanged': 'Unchanged since {{date}}',
  'partner.aid.co.line.people':
    'Legal representative, signatory, beneficial owners; unchanged since {{date}}',
  'partner.aid.co.line.tax': 'Reserved to the legal representative, who confirms it by signing',
  'partner.aid.co.line.missing': 'Not given',
  'partner.aid.co.due': 'To update',
  'partner.aid.co.change.label': 'Kbis extract',
  'partner.aid.co.change.on': 'Of {{date}}',
  'partner.aid.co.change.none': 'None',
  'partner.aid.co.doc.meeting': 'the extract handed over in a meeting',
  'partner.aid.co.doc.email': 'the extract received by e-mail',
  'partner.aid.co.doc.post': 'the extract received by post',
  'partner.aid.co.doc.client_upload': 'the extract uploaded by the client',
  'partner.aid.co.piece': 'Kbis extract',
  'partner.aid.co.drop': 'Drop the company’s Kbis extract',
  'partner.aid.co.drop.hint':
    'Extract less than three months old; PDF, JPEG, PNG or HEIC, 20 MB at most',
  'partner.aid.co.reading': 'Reading the extract…',
  'partner.aid.co.unreadable':
    'This file could not be read. It may be password-protected or damaged. It has been deleted.',
  'partner.aid.co.nothing':
    'The details could not be read on the extract. The photo may be blurred, cropped or taken with a glare. Type them in from the document, or drop a better photo.',
  'partner.aid.co.unavailable':
    'Automatic reading is not available at the moment. Type the details in from the document.',
  'partner.aid.co.readings':
    'Automatic reading has reached its limit for the day. Type the details in from the document.',
  'partner.aid.co.date': 'Date of the extract',
  'partner.aid.co.legalName': 'Company name',
  'partner.aid.co.registrationNumber': 'SIREN',
  'partner.aid.co.president': 'President',
  'partner.aid.co.fictitious': '{{siren}} (fictitious)',
  'partner.aid.co.none': '—',
  'partner.aid.co.mark.read': 'Read on the extract',
  'partner.aid.co.mark.corrected': 'Corrected by you. Read on the extract: “{{value}}”',
  'partner.aid.co.help.missing': 'Not found on the extract; type it in',
  'partner.aid.co.check.both':
    'Matches the national business register and the file: same name, same president.',
  'partner.aid.co.nature.note':
    'Changing the type changes the documents 1vest’s compliance will ask for.',
  'partner.aid.co.error.future': 'This date is still to come. Type the date shown on the document.',
  'partner.aid.co.error.siren': 'Type the 9 digits of the SIREN.',
  'partner.aid.co.error.piece': 'Drop the Kbis extract before saving.',
  'partner.aid.co.error.failed': 'The extract could not be saved. Try again.',
  'partner.aid.co.unsaved': 'You dropped a new Kbis extract for {{company}}. It is not saved yet.',
  'partner.aid.co.unsaved.fields':
    'You changed the Kbis extract of {{company}}. These changes are not saved yet.',
}
