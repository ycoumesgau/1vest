/**
 * BO-63's import of a report and the machine translation of a holding's activity (#437, step
 * 2c): D3 v151 `BO-63-import`, `BO-63-import-etats`, and v152's « Activité, en anglais »; the
 * empty list of D3 v155 (2). What no frame draws is asked on #534.
 */
export const holdingsImportFr = {
  'bo.holdings.import': 'Importer un fichier',
  'bo.holdings.import.steps': 'Étapes de l’import',
  'bo.holdings.import.step.choose': 'Choisir le document',
  'bo.holdings.import.step.read': 'Lire',
  'bo.holdings.import.step.check': 'Vérifier et garder',
  'bo.holdings.import.docs': 'Document du fonds',
  'bo.holdings.import.docs.help':
    'Les rapports publiés dans les documents de {{fund}}. Un nouveau rapport se publie d’abord dans « Documents ».',
  'bo.holdings.import.docs.help.elided':
    'Les rapports publiés dans les documents d’{{fund}}. Un nouveau rapport se publie d’abord dans « Documents ».',
  'bo.holdings.import.doc.title': '{{kind}} au {{date}}',
  'bo.holdings.import.doc.desc': 'PDF. Publié dans les documents du fonds',
  'bo.holdings.import.doc.kept':
    'Déjà importé le {{date}} : ses lignes seront remplacées après votre vérification',
  'bo.holdings.import.doc.older':
    'Plus ancien que les lignes actuelles, au {{date}} : ne s’importe pas',
  'bo.holdings.import.publish': 'Publier un nouveau rapport dans « Documents »',
  'bo.holdings.import.read': 'Lire le document',
  'bo.holdings.import.reading.title': 'Lecture du document',
  'bo.holdings.import.reading.text':
    'La lecture automatique cherche le tableau du portefeuille dans le document. Cela prend moins d’une minute.',
  'bo.holdings.import.reading.progress': 'Lecture en cours',
  'bo.holdings.import.reading.leave':
    'Vous pouvez quitter la page : les lignes lues vous attendent ici, rien n’est gardé sans vous.',
  'bo.holdings.import.empty.title': 'Aucune participation lue dans ce document',
  'bo.holdings.import.empty.text':
    'Il ne contient pas de tableau du portefeuille, ou il n’a pas pu être lu. Les lignes actuelles ne changent pas. Choisissez un autre document, ou ajoutez les lignes à la main.',
  'bo.holdings.import.empty.other': 'Choisir un autre document',
  'bo.holdings.import.back': 'Revenir aux participations',
  'bo.holdings.import.replaces': 'Ces lignes remplacent les {{n}} lignes au {{date}}',
  'bo.holdings.import.replaces.one': 'Ces lignes remplacent la ligne au {{date}}',
  'bo.holdings.import.replaces.same':
    'Importées le {{date}} depuis le même document. Aucune n’a été corrigée à la main : rien de votre travail ne se perd.',
  'bo.holdings.import.caption': '{{n}} lignes lues dans le document',
  'bo.holdings.import.caption.one': '1 ligne lue dans le document',
  'bo.holdings.import.caption.note':
    '{{doc}}, {{pages}}. Les lignes à vérifier d’abord. Une valeur absente du document reste vide : rien n’est complété.',
  'bo.holdings.import.caption.noPages':
    '{{doc}}. Les lignes à vérifier d’abord. Une valeur absente du document reste vide : rien n’est complété.',
  'bo.holdings.import.page': 'page {{page}}',
  'bo.holdings.import.pages.two': 'pages {{first}} et {{last}}',
  'bo.holdings.import.pages.range': 'pages {{first}} à {{last}}',
  'bo.holdings.import.col.activity': 'Activité, en français',
  'bo.holdings.import.col.page': 'Page',
  'bo.holdings.import.col.reading': 'Lecture automatique',
  'bo.holdings.import.nothing': 'Rien de lu',
  'bo.holdings.import.clear': 'Lecture nette',
  'bo.holdings.import.unsure': 'Lecture incertaine, à vérifier',
  'bo.holdings.import.doubt.weight_chart':
    'Poids lu dans un graphique : vérifiez-le page {{page}}.',
  'bo.holdings.import.unread.title': 'Ce qui n’a pas été lu',
  'bo.holdings.import.unread.fields':
    '{{fields}} de {{n}} sociétés : le document ne les publie pas. Elles restent « Non publié ».',
  'bo.holdings.import.unread.fields.one':
    '{{fields}} d’une société : le document ne les publie pas. Elle reste « Non publié ».',
  'bo.holdings.import.unread.weights':
    'Les poids des autres lignes du portefeuille : le document ne publie que les {{n}} premières.',
  'bo.holdings.import.unread.weights.one':
    'Les poids des autres lignes du portefeuille : le document ne publie que la première.',
  'bo.holdings.import.field.sector': 'secteur',
  'bo.holdings.import.field.country': 'pays',
  'bo.holdings.import.field.weight': 'poids',
  'bo.holdings.import.field.activity': 'activité',
  'bo.holdings.import.and': ' et ',
  'bo.holdings.import.abandon': 'Abandonner l’import',
  'bo.holdings.import.keep': 'Garder les {{n}} lignes',
  'bo.holdings.import.keep.one': 'Garder la ligne',
  'bo.holdings.import.note':
    'Les lignes gardées remplacent celles du {{date}} dans la vue par transparence des espaces investisseur et partenaire. L’activité en anglais est traduite ensuite, ligne par ligne. L’import est tracé dans le journal d’audit. Chaque ligne reste corrigeable avec « Corriger ».',
  'bo.holdings.import.note.new':
    'L’activité en anglais est traduite ensuite, ligne par ligne. L’import est tracé dans le journal d’audit. Chaque ligne reste corrigeable avec « Corriger ».',
  'bo.holdings.kept.title': '{{n}} lignes gardées',
  'bo.holdings.kept.title.one': '1 ligne gardée',
  'bo.holdings.kept.text':
    'Les participations au {{date}} sont à jour. La traduction anglaise de l’activité suit.',
  'bo.holdings.empty.title': 'Aucune participation pour ce fonds',
  'bo.holdings.empty.text':
    'Importez le rapport publié qui les liste, ou ajoutez une participation à la main, d’après un document publié.',
  'bo.holdings.en.machine':
    'Traduction automatique du français, refaite tant que vous ne la réécrivez pas.',
  'bo.holdings.en.running': 'Traduction automatique en cours, depuis le français.',
  'bo.holdings.en.failed':
    'La traduction automatique n’a pas abouti. Écrivez l’anglais, ou réessayez.',
  'bo.holdings.en.retry': 'Réessayer la traduction',
  'bo.holdings.en.without':
    'La ligne s’enregistre sans l’anglais ; la vue par transparence en anglais montre alors le français.',
  'bo.error.invalid.documentId.before_report':
    'Ce rapport est plus ancien que les lignes actuelles : il ne s’importe pas.',
  'bo.error.invalid.documentId.not_of_fund': 'Ce document n’est pas un rapport de ce fonds.',
  'bo.error.invalid.documentId.not_pdf': 'Seul un rapport en PDF se lit.',
  'bo.error.invalid.documentId.required': 'Choisissez un document.',
  'bo.error.invalid.asOf.unknown':
    'Le document ne dit pas à quelle date sont ses lignes : ajoutez-les à la main.',
  'bo.error.invalid.basis.unknown':
    'Le document ne dit pas de quoi ses poids sont une part : ajoutez les lignes à la main.',
  'bo.error.conflict.wrong_status.reading': 'Une lecture de ce fonds est déjà en cours.',
  'bo.error.conflict.wrong_status.ended': 'Cet import est déjà gardé ou abandonné.',
  'bo.error.conflict.wrong_status.unread': 'Aucune ligne n’a été lue à garder.',
  'bo.error.conflict.wrong_status.by_hand':
    'L’anglais est écrit à la main : il n’est pas retraduit.',
  'bo.error.conflict.wrong_status.translated': 'L’anglais est déjà traduit.',
  'bo.error.conflict.wrong_status.no_activity': 'La ligne n’a pas d’activité à traduire.',
  'bo.holdings.import.byhand.title':
    'Ces lignes remplacent les {{n}} lignes au {{date}}, dont {{k}} retouchées à la main',
  'bo.holdings.import.byhand.title.k1':
    'Ces lignes remplacent les {{n}} lignes au {{date}}, dont 1 retouchée à la main',
  'bo.holdings.import.byhand.title.one':
    'Ces lignes remplacent la ligne au {{date}}, retouchée à la main',
  'bo.holdings.import.byhand.corrected.one': '{{names}} a été corrigée à la main',
  'bo.holdings.import.byhand.corrected': '{{names}} ont été corrigées à la main',
  'bo.holdings.import.byhand.added.one': 'une ligne a été ajoutée à la main',
  'bo.holdings.import.byhand.added': '{{n}} lignes ont été ajoutées à la main',
  'bo.holdings.import.byhand.both': '{{corrected}}, et {{added}}.',
  'bo.holdings.import.byhand.alone': '{{what}}.',
  'bo.holdings.import.byhand.what.correction.one': 'cette correction',
  'bo.holdings.import.byhand.what.correction': 'ces corrections',
  'bo.holdings.import.byhand.what.addition.one': 'cet ajout',
  'bo.holdings.import.byhand.what.addition': 'ces ajouts',
  'bo.holdings.import.byhand.lost.one':
    'En gardant l’import, {{what}} se perd : les lignes lues prennent leur place. Comparez avant de garder, et corrigez de nouveau après si besoin. Le journal d’audit garde les anciennes valeurs.',
  'bo.holdings.import.byhand.lost':
    'En gardant l’import, {{what}} se perdent : les lignes lues prennent leur place. Comparez avant de garder, et corrigez de nouveau après si besoin. Le journal d’audit garde les anciennes valeurs.',
  'bo.holdings.import.newdate.title':
    'Ces {{n}} lignes s’ajoutent, à une nouvelle date : le {{date}}',
  'bo.holdings.import.newdate.title.one': 'Cette ligne s’ajoute, à une nouvelle date : le {{date}}',
  'bo.holdings.import.newdate.text':
    'Les participations actuelles sont au {{current}} : elles restent, rien n’est remplacé. La vue par transparence des porteurs passe au {{date}} dès que vous gardez les lignes.',
  'bo.holdings.import.newdate.text.one':
    'Les participations actuelles sont au {{current}} : elles restent, rien n’est remplacé. La vue par transparence des porteurs passe au {{date}} dès que vous gardez la ligne.',
  'bo.holdings.import.doc.never': 'Jamais importé : ses lignes s’ajouteront, à la date du {{date}}',
  'bo.holdings.import.none.title': 'Aucun rapport publié pour ce fonds',
  'bo.holdings.import.none.text':
    'Un rapport se publie d’abord dans « Documents », puis s’importe ici. Vous pouvez aussi ajouter les participations à la main, d’après un document publié.',
  'bo.holdings.import.none.publish': 'Publier un rapport dans « Documents »',
  'bo.holdings.import.cap.title': 'Plus de lecture automatique aujourd’hui',
  'bo.holdings.import.cap.text':
    'Votre compte a fait les {{n}} lectures automatiques permises par jour dans cette démonstration. Elles reprennent demain. En attendant, ajoutez les participations à la main.',
  'bo.holdings.import.cap.text.one':
    'Votre compte a fait la lecture automatique permise par jour dans cette démonstration. Elle reprend demain. En attendant, ajoutez les participations à la main.',
  'bo.holdings.import.basis.label': 'Les poids lus sont une part de',
  'bo.holdings.import.basis.read':
    'Lu page {{page}} du document : « {{text}} ». Changez-le seulement si la lecture s’est trompée.',
  'bo.holdings.import.basis.none':
    'La lecture automatique a trouvé des poids, mais pas de quoi ils sont une part. Cherchez-le dans le document, souvent en tête ou au pied du tableau du portefeuille, puis choisissez.',
  'bo.holdings.import.basis.choose':
    'Choisissez de quoi les poids sont une part pour garder les lignes.',
  'bo.holdings.import.basis.choose.one':
    'Choisissez de quoi le poids est une part pour garder la ligne.',
  'bo.holdings.en.byhand':
    'Écrit par {{by}} le {{date}} : la traduction automatique ne le remplace plus. Videz le champ pour la rendre à la machine.',
  'bo.holdings.en.byhand.date':
    'Écrit à la main le {{date}} : la traduction automatique ne le remplace plus. Videz le champ pour la rendre à la machine.',
  'bo.holdings.en.byhand.unknown':
    'Écrit à la main : la traduction automatique ne le remplace plus. Videz le champ pour la rendre à la machine.',
  'bo.holdings.import.byhand.many':
    '{{names}} et {{n}} autres ont été corrigées ou ajoutées à la main. En gardant l’import, ce travail se perd : les lignes lues prennent leur place. Comparez avant de garder, et corrigez de nouveau après si besoin. Le journal d’audit garde les anciennes valeurs, ligne par ligne.',
  'bo.holdings.import.byhand.many.one':
    '{{names}} et une autre ont été corrigées ou ajoutées à la main. En gardant l’import, ce travail se perd : les lignes lues prennent leur place. Comparez avant de garder, et corrigez de nouveau après si besoin. Le journal d’audit garde les anciennes valeurs, ligne par ligne.',
  'bo.error.daily_cap.readings': 'Plus de lecture automatique aujourd’hui.',
  'bo.holdings.import.basis.refused':
    'Choisissez de quoi les poids sont une part : sans elle, les lignes ne se gardent pas.',
  'bo.holdings.field.basis.add':
    'Aucune ligne du {{date}} n’a encore de poids : dites de quoi celui-ci est une part, d’après le document publié. Les lignes suivantes de la date qui ont un poids reprennent cette base.',
  'bo.holdings.field.basis.correct':
    'Aucune ligne du {{date}} n’a encore de poids : dites de quoi celui-ci est une part, d’après le document publié. Les lignes de la date qui recevront un poids reprendront cette base.',
  'bo.holdings.field.basis.cleared':
    'Les poids du {{date}} ont été effacés. Le rapport importé dit « {{basis}} » : choisi d’avance. Changez-le seulement si le document dit autre chose.',
}

export const holdingsImportEn = {
  'bo.holdings.import': 'Import a file',
  'bo.holdings.import.steps': 'Steps of the import',
  'bo.holdings.import.step.choose': 'Choose the document',
  'bo.holdings.import.step.read': 'Read',
  'bo.holdings.import.step.check': 'Check and keep',
  'bo.holdings.import.docs': 'Fund document',
  'bo.holdings.import.docs.help':
    'The reports published in {{fund}}’s documents. A new report is first published in “Documents”.',
  'bo.holdings.import.docs.help.elided':
    'The reports published in {{fund}}’s documents. A new report is first published in “Documents”.',
  'bo.holdings.import.doc.title': '{{kind}} at {{date}}',
  'bo.holdings.import.doc.desc': 'PDF. Published in the fund’s documents',
  'bo.holdings.import.doc.kept':
    'Already imported on {{date}}: its lines will be replaced after your check',
  'bo.holdings.import.doc.older': 'Older than the current lines, at {{date}}: not imported',
  'bo.holdings.import.publish': 'Publish a new report in “Documents”',
  'bo.holdings.import.read': 'Read the document',
  'bo.holdings.import.reading.title': 'Reading the document',
  'bo.holdings.import.reading.text':
    'The automatic reading looks for the portfolio table in the document. It takes less than a minute.',
  'bo.holdings.import.reading.progress': 'Reading in progress',
  'bo.holdings.import.reading.leave':
    'You can leave the page: the lines read wait for you here, nothing is kept without you.',
  'bo.holdings.import.empty.title': 'No holding read in this document',
  'bo.holdings.import.empty.text':
    'It holds no portfolio table, or it could not be read. The current lines do not change. Choose another document, or add the lines by hand.',
  'bo.holdings.import.empty.other': 'Choose another document',
  'bo.holdings.import.back': 'Back to the holdings',
  'bo.holdings.import.replaces': 'These lines replace the {{n}} lines at {{date}}',
  'bo.holdings.import.replaces.one': 'These lines replace the line at {{date}}',
  'bo.holdings.import.replaces.same':
    'Imported on {{date}} from the same document. None was corrected by hand: none of your work is lost.',
  'bo.holdings.import.caption': '{{n}} lines read in the document',
  'bo.holdings.import.caption.one': '1 line read in the document',
  'bo.holdings.import.caption.note':
    '{{doc}}, {{pages}}. The lines to check first. A value the document does not give stays empty: nothing is filled in.',
  'bo.holdings.import.caption.noPages':
    '{{doc}}. The lines to check first. A value the document does not give stays empty: nothing is filled in.',
  'bo.holdings.import.page': 'page {{page}}',
  'bo.holdings.import.pages.two': 'pages {{first}} and {{last}}',
  'bo.holdings.import.pages.range': 'pages {{first}} to {{last}}',
  'bo.holdings.import.col.activity': 'Activity, in French',
  'bo.holdings.import.col.page': 'Page',
  'bo.holdings.import.col.reading': 'Automatic reading',
  'bo.holdings.import.nothing': 'Nothing read',
  'bo.holdings.import.clear': 'Clear reading',
  'bo.holdings.import.unsure': 'Uncertain reading, to check',
  'bo.holdings.import.doubt.weight_chart': 'Weight read from a chart: check it on page {{page}}.',
  'bo.holdings.import.unread.title': 'What was not read',
  'bo.holdings.import.unread.fields':
    '{{fields}} of {{n}} companies: the document does not publish them. They stay “Not published”.',
  'bo.holdings.import.unread.fields.one':
    '{{fields}} of one company: the document does not publish them. It stays “Not published”.',
  'bo.holdings.import.unread.weights':
    'The weights of the portfolio’s other lines: the document publishes only the first {{n}}.',
  'bo.holdings.import.unread.weights.one':
    'The weights of the portfolio’s other lines: the document publishes only the first.',
  'bo.holdings.import.field.sector': 'sector',
  'bo.holdings.import.field.country': 'country',
  'bo.holdings.import.field.weight': 'weight',
  'bo.holdings.import.field.activity': 'activity',
  'bo.holdings.import.and': ' and ',
  'bo.holdings.import.abandon': 'Abandon the import',
  'bo.holdings.import.keep': 'Keep the {{n}} lines',
  'bo.holdings.import.keep.one': 'Keep the line',
  'bo.holdings.import.note':
    'The lines kept replace those at {{date}} in the look-through view of the investor and partner spaces. The English activity is translated next, line by line. The import is recorded in the audit log. Each line can still be corrected with “Correct”.',
  'bo.holdings.import.note.new':
    'The English activity is translated next, line by line. The import is recorded in the audit log. Each line can still be corrected with “Correct”.',
  'bo.holdings.kept.title': '{{n}} lines kept',
  'bo.holdings.kept.title.one': '1 line kept',
  'bo.holdings.kept.text':
    'The holdings at {{date}} are up to date. The English translation of the activity follows.',
  'bo.holdings.empty.title': 'No holding for this fund',
  'bo.holdings.empty.text':
    'Import the published report that lists them, or add a holding by hand, from a published document.',
  'bo.holdings.en.machine': 'Machine translation from the French, redone until you rewrite it.',
  'bo.holdings.en.running': 'Machine translation in progress, from the French.',
  'bo.holdings.en.failed':
    'The machine translation did not succeed. Write the English, or try again.',
  'bo.holdings.en.retry': 'Try the translation again',
  'bo.holdings.en.without':
    'The line is saved without the English; the English look-through view then shows the French.',
  'bo.error.invalid.documentId.before_report':
    'This report is older than the current lines: it is not imported.',
  'bo.error.invalid.documentId.not_of_fund': 'This document is not a report of this fund.',
  'bo.error.invalid.documentId.not_pdf': 'Only a PDF report is read.',
  'bo.error.invalid.documentId.required': 'Choose a document.',
  'bo.error.invalid.asOf.unknown':
    'The document does not say what date its lines are at: add them by hand.',
  'bo.error.invalid.basis.unknown':
    'The document does not say what its weights are a share of: add the lines by hand.',
  'bo.error.conflict.wrong_status.reading': 'A reading of this fund is already in progress.',
  'bo.error.conflict.wrong_status.ended': 'This import is already kept or abandoned.',
  'bo.error.conflict.wrong_status.unread': 'No line was read to keep.',
  'bo.error.conflict.wrong_status.by_hand':
    'The English was written by hand: it is not translated again.',
  'bo.error.conflict.wrong_status.translated': 'The English is already translated.',
  'bo.error.conflict.wrong_status.no_activity': 'The line has no activity to translate.',
  'bo.holdings.import.byhand.title':
    'These lines replace the {{n}} lines at {{date}}, {{k}} of them changed by hand',
  'bo.holdings.import.byhand.title.k1':
    'These lines replace the {{n}} lines at {{date}}, 1 of them changed by hand',
  'bo.holdings.import.byhand.title.one':
    'These lines replace the line at {{date}}, changed by hand',
  'bo.holdings.import.byhand.corrected.one': '{{names}} was corrected by hand',
  'bo.holdings.import.byhand.corrected': '{{names}} were corrected by hand',
  'bo.holdings.import.byhand.added.one': 'one line was added by hand',
  'bo.holdings.import.byhand.added': '{{n}} lines were added by hand',
  'bo.holdings.import.byhand.both': '{{corrected}}, and {{added}}.',
  'bo.holdings.import.byhand.alone': '{{what}}.',
  'bo.holdings.import.byhand.what.correction.one': 'this correction',
  'bo.holdings.import.byhand.what.correction': 'these corrections',
  'bo.holdings.import.byhand.what.addition.one': 'this addition',
  'bo.holdings.import.byhand.what.addition': 'these additions',
  'bo.holdings.import.byhand.lost.one':
    'By keeping the import, {{what}} is lost: the lines read take its place. Compare before keeping, and correct again afterwards if needed. The audit log keeps the old values.',
  'bo.holdings.import.byhand.lost':
    'By keeping the import, {{what}} are lost: the lines read take their place. Compare before keeping, and correct again afterwards if needed. The audit log keeps the old values.',
  'bo.holdings.import.newdate.title': 'These {{n}} lines are added, at a new date: {{date}}',
  'bo.holdings.import.newdate.title.one': 'This line is added, at a new date: {{date}}',
  'bo.holdings.import.newdate.text':
    'The current holdings are at {{current}}: they stay, nothing is replaced. The holders’ look-through moves to {{date}} as soon as you keep the lines.',
  'bo.holdings.import.newdate.text.one':
    'The current holdings are at {{current}}: they stay, nothing is replaced. The holders’ look-through moves to {{date}} as soon as you keep the line.',
  'bo.holdings.import.doc.never': 'Never imported: its lines will be added, at {{date}}',
  'bo.holdings.import.none.title': 'No report published for this fund',
  'bo.holdings.import.none.text':
    'A report is first published in “Documents”, then imported here. You can also add the holdings by hand, from a published document.',
  'bo.holdings.import.none.publish': 'Publish a report in “Documents”',
  'bo.holdings.import.cap.title': 'No more automatic reading today',
  'bo.holdings.import.cap.text':
    'Your account has made the {{n}} automatic readings allowed per day in this demonstration. They resume tomorrow. Meanwhile, add the holdings by hand.',
  'bo.holdings.import.cap.text.one':
    'Your account has made the automatic reading allowed per day in this demonstration. It resumes tomorrow. Meanwhile, add the holdings by hand.',
  'bo.holdings.import.basis.label': 'The weights read are a share of',
  'bo.holdings.import.basis.read':
    'Read on page {{page}} of the document: “{{text}}”. Change it only if the reading was wrong.',
  'bo.holdings.import.basis.none':
    'The automatic reading found weights, but not what they are a share of. Look for it in the document, often at the top or foot of the portfolio table, then choose.',
  'bo.holdings.import.basis.choose': 'Choose what the weights are a share of to keep the lines.',
  'bo.holdings.import.basis.choose.one': 'Choose what the weight is a share of to keep the line.',
  'bo.holdings.en.byhand':
    'Written by {{by}} on {{date}}: the machine translation no longer replaces it. Empty the field to give it back to the machine.',
  'bo.holdings.en.byhand.date':
    'Written by hand on {{date}}: the machine translation no longer replaces it. Empty the field to give it back to the machine.',
  'bo.holdings.en.byhand.unknown':
    'Written by hand: the machine translation no longer replaces it. Empty the field to give it back to the machine.',
  'bo.holdings.import.byhand.many':
    '{{names}} and {{n}} others were corrected or added by hand. By keeping the import, this work is lost: the lines read take its place. Compare before keeping, and correct again afterwards if needed. The audit log keeps the old values, line by line.',
  'bo.holdings.import.byhand.many.one':
    '{{names}} and one other were corrected or added by hand. By keeping the import, this work is lost: the lines read take its place. Compare before keeping, and correct again afterwards if needed. The audit log keeps the old values, line by line.',
  'bo.error.daily_cap.readings': 'No more automatic reading today.',
  'bo.holdings.import.basis.refused':
    'Choose what the weights are a share of: without it, the lines are not kept.',
  'bo.holdings.field.basis.add':
    'No line of {{date}} has a weight yet: say what this one is a share of, from the published document. The next lines of the date that have a weight take this basis.',
  'bo.holdings.field.basis.correct':
    'No line of {{date}} has a weight yet: say what this one is a share of, from the published document. The lines of the date that get a weight will take this basis.',
  'bo.holdings.field.basis.cleared':
    'The weights of {{date}} were cleared. The imported report says “{{basis}}”: chosen in advance. Change it only if the document says otherwise.',
}
