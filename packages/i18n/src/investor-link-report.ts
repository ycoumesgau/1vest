/**
 * INV-63 « Signaler une erreur sur ce lien » (D1 (suite) v50 `DetentionLiensEquipe` 11 d, 11 d',
 * #1217): a link read on a document is reported, never changed; it counts as it is until 1vest
 * answers. Offered once 1vest validated it; a declared one waits for D3's frames (#1239).
 */
export const investorLinkReportFr = {
  'inv.ed.lr.title': 'Signaler une erreur sur ce lien',
  'inv.ed.lr.body':
    '{{name}}, {{link}}. {{source}} Dites-nous ce qui est inexact : 1vest vérifie et, si besoin, vous demande un document.',
  'inv.ed.lr.source.declared': 'Lu sur {{source}}, et déclaré par {{who}}.',
  'inv.ed.lr.source.declared.bare': 'Lu sur un document, et déclaré par {{who}}.',
  'inv.ed.lr.source.validated': 'Lu sur {{source}}, et validé par 1vest le {{date}}.',
  'inv.ed.lr.source.anyway': 'Lu sur {{source}}, écarté par {{who}} puis validé par 1vest.',
  'inv.ed.lr.source.anyway.bare': 'Écarté par {{who}} puis validé par 1vest.',
  'inv.ed.lr.source.validated.bare': 'Lu sur un document, et validé par 1vest le {{date}}.',
  'inv.ed.lr.what': 'Qu’est-ce qui est inexact ?',
  'inv.ed.lr.what.who': 'La personne ou l’entité',
  'inv.ed.lr.what.nature': 'La nature du lien',
  'inv.ed.lr.what.percent': 'Le pourcentage',
  'inv.ed.lr.what.missing': 'Ce lien n’existe pas',
  'inv.ed.lr.text': 'Ce qui est exact',
  'inv.ed.lr.piece': 'Un justificatif',
  'inv.ed.lr.piece.optional': '(facultatif)',
  'inv.ed.lr.drop': 'Glissez ici un document',
  'inv.ed.lr.hint': 'Un fichier, PDF, JPEG ou PNG, 20 Mo au plus',
  'inv.ed.lr.piece.failed': 'Le justificatif n’a pas été déposé. Réessayez.',
  'inv.ed.lr.cancel': 'Annuler',
  'inv.ed.lr.send': 'Envoyer le signalement',
  'inv.ed.lr.missing.what': 'Choisissez ce qui est inexact.',
  'inv.ed.lr.missing.text': 'Dites ce qui est exact.',
  'inv.ed.lr.failed': 'Le signalement n’est pas parti. Réessayez.',
  'inv.ed.lr.closed':
    'Ce lien ne se signale plus ici : il a changé, ou le dossier n’est plus entre vos mains. Fermez pour voir la page à jour.',
  'inv.ed.mark.linkReported':
    'Signalée par {{who}} le {{date}} ; le lien compte tel quel jusqu’à la réponse de 1vest',
  'inv.ed.mark.linkReported.with':
    'Signalée par {{who}} le {{date}}, avec {{doc}} ; le lien compte tel quel jusqu’à la réponse de 1vest',
} as const

export const investorLinkReportEn: Record<keyof typeof investorLinkReportFr, string> = {
  'inv.ed.lr.title': 'Report an error on this link',
  'inv.ed.lr.body':
    '{{name}}, {{link}}. {{source}} Tell us what is wrong: 1vest checks and, if need be, asks you for a document.',
  'inv.ed.lr.source.declared': 'Read in {{source}}, and declared by {{who}}.',
  'inv.ed.lr.source.declared.bare': 'Read in a document, and declared by {{who}}.',
  'inv.ed.lr.source.validated': 'Read in {{source}}, and validated by 1vest on {{date}}.',
  'inv.ed.lr.source.anyway': 'Read in {{source}}, discarded by {{who}} then validated by 1vest.',
  'inv.ed.lr.source.anyway.bare': 'Discarded by {{who}} then validated by 1vest.',
  'inv.ed.lr.source.validated.bare': 'Read in a document, and validated by 1vest on {{date}}.',
  'inv.ed.lr.what': 'What is wrong?',
  'inv.ed.lr.what.who': 'The person or the entity',
  'inv.ed.lr.what.nature': 'The nature of the link',
  'inv.ed.lr.what.percent': 'The percentage',
  'inv.ed.lr.what.missing': 'This link does not exist',
  'inv.ed.lr.text': 'What is right',
  'inv.ed.lr.piece': 'A supporting document',
  'inv.ed.lr.piece.optional': '(optional)',
  'inv.ed.lr.drop': 'Drop a document here',
  'inv.ed.lr.hint': 'One file, PDF, JPEG or PNG, 20 MB at most',
  'inv.ed.lr.piece.failed': 'The document was not uploaded. Try again.',
  'inv.ed.lr.cancel': 'Cancel',
  'inv.ed.lr.send': 'Send the report',
  'inv.ed.lr.missing.what': 'Choose what is wrong.',
  'inv.ed.lr.missing.text': 'Say what is right.',
  'inv.ed.lr.failed': 'The report was not sent. Try again.',
  'inv.ed.lr.closed':
    'This link can no longer be reported here: it changed, or the file is no longer in your hands. Close to see the page as it is.',
  'inv.ed.mark.linkReported':
    'Reported by {{who}} on {{date}}; the link counts as it is until 1vest answers',
  'inv.ed.mark.linkReported.with':
    'Reported by {{who}} on {{date}}, with {{doc}}; the link counts as it is until 1vest answers',
}
