/**
 * A fund's holdings (BO-63, #437 step 2) and the investor's look-through view (INV-22). The
 * French is D3 v145's `BO-63-participations`, v151's `BO-63-ajouter`, and D1 v236's
 * `Transparence`; what no frame draws yet follows the recommendations of #485 and #490.
 */
export const holdingsFr = {
  'bo.holdings.title': 'Participations du fonds',
  'bo.holdings.add': 'Ajouter une participation',
  'bo.holdings.caption': 'Participations de {{fund}}',
  'bo.holdings.caption.elided': 'Participations d’{{fund}}',
  'bo.holdings.caption.note':
    'Cliquez « Corriger » pour ouvrir la ligne dans un volet. Au {{date}}. Source : {{source}}. Ces lignes nourrissent la vue par transparence des espaces investisseur et partenaire. Rien n’y est ajouté qui ne soit publié.',
  'bo.holdings.caption.empty':
    'Aucune ligne n’est publiée pour ce fonds. Ces lignes nourrissent la vue par transparence des espaces investisseur et partenaire. Rien n’y est ajouté qui ne soit publié.',
  'bo.holdings.col.name': 'Société',
  'bo.holdings.col.sector': 'Secteur',
  'bo.holdings.col.country': 'Pays',
  'bo.holdings.col.weight': 'Poids',
  'bo.holdings.col.activity': 'Activité, en français et en anglais',
  'bo.holdings.col.source': 'Source',
  'bo.holdings.col.actions': 'Actions',
  'bo.holdings.unpublished': 'Non publié',
  'bo.holdings.nothing': 'Rien de publié',
  'bo.holdings.page': 'p. {{page}}',
  'bo.holdings.pages.two': 'p. {{first}} et {{last}}',
  'bo.holdings.pages.range': 'p. {{first}}-{{last}}',
  'bo.holdings.correct': 'Corriger',
  'bo.holdings.foot.all': 'Les {{n}} lignes',
  'bo.holdings.foot.first': '{{n}} premières lignes',
  'bo.holdings.foot.one': '1 ligne',
  'bo.holdings.foot.firstOne': 'La première ligne',
  'bo.holdings.foot.rest': 'Les autres poids ne sont pas publiés ligne à ligne.',
  'bo.holdings.panel.title': 'Corriger {{name}}',
  'bo.holdings.panel.sub.never': 'Importée le {{date}} depuis le {{source}}, jamais corrigée',
  'bo.holdings.panel.sub.corrected':
    'Importée le {{date}} depuis le {{source}}, corrigée le {{at}} par {{by}}',
  'bo.holdings.panel.sub.correctedBy':
    'Importée le {{date}} depuis le {{source}}, corrigée le {{at}}',
  'bo.holdings.panel.source': 'document publié',
  'bo.holdings.panel.position': 'Ligne {{n}} sur {{total}}',
  'bo.holdings.panel.previous': 'Ligne précédente',
  'bo.holdings.panel.next': 'Ligne suivante',
  'bo.holdings.panel.keys': 'changer de ligne',
  'bo.holdings.panel.save': 'Enregistrer',
  'bo.holdings.panel.cancel': 'Annuler',
  'bo.holdings.panel.note':
    'Une correction est tracée dans le journal d’audit avec son auteur. Une ligne modifiée s’enregistre ou s’annule avant de passer à la suivante.',
  'bo.holdings.add.title': 'Ajouter une participation',
  'bo.holdings.add.sub': 'Saisie à la main, d’après un document publié',
  'bo.holdings.add.submit': 'Ajouter la participation',
  'bo.holdings.field.name': 'Société ou opération',
  'bo.holdings.field.weight': 'Poids dans le portefeuille',
  'bo.holdings.field.sector': 'Secteur',
  'bo.holdings.field.country': 'Pays',
  'bo.holdings.field.activityFr': 'Activité, en français',
  'bo.holdings.field.activityFr.help':
    'Quelques mots, repris du document publié. 120 caractères au plus. Vide si rien n’est publié.',
  'bo.holdings.field.activityEn': 'Activité, en anglais',
  'bo.holdings.field.asOf': 'Date des données',
  'bo.holdings.field.document': 'Document source',
  'bo.holdings.field.document.choose': 'Choisir un document du fonds',
  'bo.holdings.field.source': 'Document source et page',
  'bo.holdings.field.source.help':
    'Un document publié parmi ceux du fonds, et la page, ou les pages, où se lit la ligne.',
  'bo.holdings.field.country.choose': 'Choisir',
  'bo.holdings.field.basis': 'Le poids est une part de',
  'bo.holdings.field.basis.help':
    'Demandé seulement quand le fonds n’a encore aucune ligne à cette date : le document publié dit de quoi le poids est une part. Les lignes suivantes de la même date reprennent cette base.',
  'bo.holdings.basis.nav': 'L’actif net',
  'bo.holdings.basis.portfolio_value': 'La valeur du portefeuille',
  'bo.holdings.basis.portfolio_cost': 'Le coût du portefeuille',
  'bo.error.invalid.basis.mismatch':
    'Les lignes de cette date ont déjà une base : le poids en est une part.',
  'bo.error.invalid.basis.invalid': 'Choisissez de quoi le poids est une part.',
  'bo.error.invalid.asOf.before_report':
    'Cette date précède le dernier rapport du fonds : la ligne n’y paraîtrait pas.',
  'bo.error.invalid.asOf.future': 'La date des données ne peut pas être postérieure à aujourd’hui.',
  'bo.error.invalid.asOf.other_basis':
    'Les poids de cette date sont une part d’autre chose : la ligne ne peut pas y aller.',
  'bo.error.invalid.sourcePageLast.invalid': 'Les pages se suivent : « 3 », « 3 et 4 » ou « 3-4 ».',
  'bo.holdings.caption.source': '{{kind}} au {{date}}',
  'bo.holdings.add.note':
    'Société, date des données et document source sont obligatoires ; les autres champs restent vides si rien n’est publié. L’ajout est tracé dans le journal d’audit avec son auteur.',
  'bo.holdings.field.page': 'Page',
  'bo.done.holding.corrected': 'La ligne est corrigée.',
  'bo.done.holding.added': 'La participation est ajoutée.',
  'bo.holdings.deleted.title': 'Ligne supprimée',
  'bo.holdings.deleted.last':
    'Le fonds n’a plus de ligne au {{date}} : la liste montre de nouveau le {{previous}}.',
  'bo.holdings.deleted.none': 'Le fonds n’a plus de participation.',
  'bo.holdings.delete.nothing':
    'Les porteurs et les conseillers ne voient plus de participations pour ce fonds, comme avant la première ligne.',
  'bo.holdings.refused.delete': 'La ligne n’a pas été supprimée',
  'bo.holdings.refused.basis': 'La base n’a pas été changée',
  'bo.error.conflict.wrong_status.imported':
    'Cette date vient d’un rapport importé : ses lignes se corrigent, ou se remplacent en important de nouveau le rapport, et sa base est celle du document.',
  'bo.holdings.panel.sub.added': 'Ajoutée à la main le {{at}} par {{by}}, d’après le {{source}}',
  'bo.holdings.panel.sub.addedBy': 'Ajoutée à la main le {{at}}, d’après le {{source}}',
  'bo.holdings.panel.sub.addedCorrected': '{{sub}}, corrigée le {{at}} par {{by}}',
  'bo.holdings.panel.sub.addedCorrectedBy': '{{sub}}, corrigée le {{at}}',
  'bo.holdings.panel.note.added':
    'Une ligne ajoutée à la main se supprime ; une ligne importée se corrige, ou se remplace en important de nouveau le rapport.',
  'bo.holdings.field.basis.hand':
    'Base de toutes les lignes du {{date}}, toutes ajoutées à la main. La changer la change pour chacune. Une date importée d’un rapport garde la base du document : le champ n’y est pas.',
  'bo.holdings.delete': 'Supprimer la ligne',
  'bo.holdings.delete.title': 'Supprimer la ligne ?',
  'bo.holdings.delete.keeps':
    '« {{name}} » disparaît des participations au {{date}}. Les {{n}} autres lignes de cette date restent, avec leur poids et leur base.',
  'bo.holdings.delete.keeps.one':
    '« {{name}} » disparaît des participations au {{date}}. L’autre ligne de cette date reste, avec son poids et sa base.',
  'bo.holdings.delete.final':
    'La suppression ne s’annule pas : pour remettre la ligne, ajoutez-la de nouveau. Elle reste dans le journal d’audit.',
  'bo.holdings.delete.only':
    '« {{name}} » est la seule ligne au {{date}}. La date disparaît avec elle, et sa base, « {{basis}} ».',
  'bo.holdings.delete.only.unweighted':
    '« {{name}} » est la seule ligne au {{date}}. La date disparaît avec elle.',
  'bo.holdings.delete.alone':
    '« {{name}} » est la seule ligne au {{date}}, et le fonds n’a aucune autre date. La date disparaît avec elle, et sa base, « {{basis}} ».',
  'bo.holdings.delete.alone.unweighted':
    '« {{name}} » est la seule ligne au {{date}}, et le fonds n’a aucune autre date. La date disparaît avec elle.',
  'bo.holdings.delete.holders': 'Porteurs',
  'bo.holdings.delete.holders.back':
    'Leur vue par transparence revient aux participations au {{date}}, les dernières publiées.',
  'bo.holdings.delete.advisers': 'Conseillers',
  'bo.holdings.delete.advisers.back': 'Leur vue du fonds revient aussi au {{date}}.',
  'bo.holdings.delete.final.date':
    'La suppression ne s’annule pas : pour remettre la ligne, ajoutez-la de nouveau, à la bonne date. Elle reste dans le journal d’audit.',
  'bo.error.invalid.activity.invalid':
    'L’activité s’écrit en français (120 caractères au plus) et en anglais (200 au plus), ou reste vide.',
  'bo.error.invalid.activity.code_name':
    'Une transaction publiée sous son nom de code n’a pas d’activité.',
  'bo.error.invalid.name.required': 'Le nom de la société est obligatoire.',
  'bo.error.invalid.asOf.not_a_report':
    'La date des données est celle d’un rapport du fonds déjà repris ici.',
  'bo.error.invalid.sourcePage.invalid': 'La page est un nombre entre 1 et 2 000.',
  'bo.error.invalid.asOf.required': 'La date des données est obligatoire.',
  'bo.error.invalid.sourceDocumentId.required': 'Le document source est obligatoire.',
  'bo.error.invalid.sourceDocumentId.not_of_fund': 'Ce document n’est pas un document de ce fonds.',
  'bo.error.invalid.weightBp.basis_unknown':
    'Choisissez de quoi le poids est une part : aucune ligne de cette date ne le dit encore.',
  'bo.error.invalid.weightBp.invalid': 'Le poids est un pourcentage entre 0 et 100.',
  'bo.error.invalid.name.invalid': 'Le nom de la société est obligatoire.',
  'bo.error.invalid.asOf.invalid': 'La date des données est obligatoire.',
  'bo.error.invalid.sourceDocumentId.invalid': 'Le document source est obligatoire.',

  'inv.lookthrough.title': 'Vue par transparence',
  'inv.lookthrough.back': 'Portefeuille',
  'inv.lookthrough.open': 'Voir par transparence',
  'inv.lookthrough.lead':
    'Les sociétés et les transactions que vous détenez à travers vos fonds, d’après les derniers rapports publiés par chaque fonds.',
  'inv.lookthrough.estimate.title': 'Votre exposition est une estimation',
  'inv.lookthrough.estimate.body':
    'Elle est calculée en multipliant le poids de la ligne dans le fonds par la valeur de votre position. Ce n’est pas un montant que vous détenez directement dans la société.',
  'inv.lookthrough.top.title': 'Vos principales expositions',
  'inv.lookthrough.top.sub':
    'Estimation, en euros. Lignes dont le poids est publié dans les rapports.',
  'inv.lookthrough.top.dates': 'Poids au {{weights}}, valeurs de vos positions {{values}}',
  'inv.lookthrough.dates.range': 'du {{from}} au {{to}}',
  'inv.lookthrough.dates.one': 'au {{date}}',
  'inv.lookthrough.cover.title': 'Ce que couvre cette vue',
  'inv.lookthrough.cover.named': 'Sociétés nommées · {{report}}',
  'inv.lookthrough.cover.sectors':
    'Aucune société nommée, répartition par secteur seulement · {{report}}',
  'inv.lookthrough.cover.nothing': 'Rien de publié sur ses lignes',
  'inv.lookthrough.cover.nothing.dated':
    'Rien de publié sur ses lignes · dernier rapport au {{date}}',
  'inv.lookthrough.cover.bare':
    'Un fonds dont le rapport ne nomme aucune ligne reste dans cette liste : il n’apporte aucune ligne à la vue.',
  'inv.lookthrough.cover.namedCount': '{{n}} sociétés nommées · {{report}}',
  'inv.lookthrough.cover.codes': 'Transactions, sous leur nom de code · {{report}}',
  'inv.lookthrough.cover.report': 'rapport au {{date}}',
  'inv.lookthrough.cover.note':
    'Les fonds secondaires publient leurs transactions sous un nom de code : la vue les reprend tels quels.',
  'inv.lookthrough.filter.fund': 'Fonds',
  'inv.lookthrough.filter.all': 'Tous vos fonds',
  'inv.lookthrough.search': 'Rechercher une société',
  'inv.lookthrough.search.placeholder': 'Nom de la société',
  'inv.lookthrough.list.title': 'Lignes détenues à travers vos fonds',
  'inv.lookthrough.list.sub':
    'Triées par exposition estimée. Les lignes sans estimation viennent après.',
  'inv.lookthrough.col.name': 'Société ou transaction',
  'inv.lookthrough.col.sector': 'Secteur, pays',
  'inv.lookthrough.col.fund': 'Fonds',
  'inv.lookthrough.col.weight': 'Poids dans le fonds',
  'inv.lookthrough.col.exposure': 'Votre exposition',
  'inv.lookthrough.col.source': 'Source',
  'inv.lookthrough.codeName': 'Nom de code',
  'inv.lookthrough.twoFunds': 'À travers {{n}} fonds',
  'inv.lookthrough.twoFunds.two': 'À travers deux fonds',
  'inv.lookthrough.twoFunds.three': 'À travers trois fonds',
  'inv.lookthrough.unknown': 'Non communiqué',
  'inv.lookthrough.estimate': 'Estimation',
  'inv.lookthrough.report': 'Rapport au {{date}}',
  'inv.lookthrough.reports': 'Rapports au {{date}}',
  'inv.lookthrough.noEstimate': 'Non estimée',
  'inv.lookthrough.weight.none': 'Non publié',
  'inv.lookthrough.noEstimate.cost':
    'Poids publié sur le coût investi, pas sur la valeur : exposition non estimée',
  'inv.lookthrough.noEstimate.none': 'Poids non publié : exposition non estimée',
  'inv.lookthrough.unestimated.one':
    '1 ligne sans estimation : son poids n’est pas publié, ou il l’est sur le coût investi et non sur la valeur du fonds. Elle reste dans la liste, sans montant, et n’entre pas dans « Vos principales expositions ».',
  'inv.lookthrough.unestimated.other':
    '{{n}} lignes sans estimation : leur poids n’est pas publié, ou il l’est sur le coût investi et non sur la valeur du fonds. Elles restent dans la liste, sans montant, et n’entrent pas dans « Vos principales expositions ».',
  'inv.lookthrough.empty.lines.title': 'Aucune ligne à montrer',
  'inv.lookthrough.empty.lines.body':
    'Les rapports de vos fonds ne nomment encore aucune société ni transaction. Cette vue se remplit dès qu’un rapport en publie.',
  'inv.lookthrough.empty.lines.action': 'Voir mon portefeuille',
  'inv.lookthrough.empty.none.title': 'Pas encore de parts',
  'inv.lookthrough.empty.none.body':
    'La vue par transparence apparaît avec votre première position.',
  'inv.lookthrough.search.empty.title': 'Aucune société trouvée',
  'inv.lookthrough.search.empty.body':
    'Aucune ligne ne correspond à « {{query}} » dans les rapports de vos fonds.',
  'inv.lookthrough.search.clear': 'Effacer la recherche',
} as const

export const holdingsEn: Record<keyof typeof holdingsFr, string> = {
  'bo.holdings.title': 'Fund holdings',
  'bo.holdings.add': 'Add a holding',
  'bo.holdings.caption': 'Holdings of {{fund}}',
  'bo.holdings.caption.elided': 'Holdings of {{fund}}',
  'bo.holdings.caption.note':
    'Click “Correct” to open the line in a panel. As at {{date}}. Source: {{source}}. These lines feed the look-through view of the investor and partner portals. Nothing is added that is not published.',
  'bo.holdings.caption.empty':
    'No line is published for this fund. These lines feed the look-through view of the investor and partner portals. Nothing is added that is not published.',
  'bo.holdings.col.name': 'Company',
  'bo.holdings.col.sector': 'Sector',
  'bo.holdings.col.country': 'Country',
  'bo.holdings.col.weight': 'Weight',
  'bo.holdings.col.activity': 'Activity, in French and English',
  'bo.holdings.col.source': 'Source',
  'bo.holdings.col.actions': 'Actions',
  'bo.holdings.unpublished': 'Not published',
  'bo.holdings.nothing': 'Nothing published',
  'bo.holdings.page': 'p. {{page}}',
  'bo.holdings.pages.two': 'p. {{first}} and {{last}}',
  'bo.holdings.pages.range': 'p. {{first}}-{{last}}',
  'bo.holdings.correct': 'Correct',
  'bo.holdings.foot.all': 'All {{n}} lines',
  'bo.holdings.foot.first': 'First {{n}} lines',
  'bo.holdings.foot.one': '1 line',
  'bo.holdings.foot.firstOne': 'The first line',
  'bo.holdings.foot.rest': 'The other weights are not published line by line.',
  'bo.holdings.panel.title': 'Correct {{name}}',
  'bo.holdings.panel.sub.never': 'Imported on {{date}} from the {{source}}, never corrected',
  'bo.holdings.panel.sub.corrected':
    'Imported on {{date}} from the {{source}}, corrected on {{at}} by {{by}}',
  'bo.holdings.panel.sub.correctedBy':
    'Imported on {{date}} from the {{source}}, corrected on {{at}}',
  'bo.holdings.panel.source': 'published document',
  'bo.holdings.panel.position': 'Line {{n}} of {{total}}',
  'bo.holdings.panel.previous': 'Previous line',
  'bo.holdings.panel.next': 'Next line',
  'bo.holdings.panel.keys': 'change line',
  'bo.holdings.panel.save': 'Save',
  'bo.holdings.panel.cancel': 'Cancel',
  'bo.holdings.panel.note':
    'A correction is recorded in the audit log with its author. A changed line is saved or cancelled before moving to the next one.',
  'bo.holdings.add.title': 'Add a holding',
  'bo.holdings.add.sub': 'Entered by hand, from a published document',
  'bo.holdings.add.submit': 'Add the holding',
  'bo.holdings.field.name': 'Company or transaction',
  'bo.holdings.field.weight': 'Weight in the portfolio',
  'bo.holdings.field.sector': 'Sector',
  'bo.holdings.field.country': 'Country',
  'bo.holdings.field.activityFr': 'Activity, in French',
  'bo.holdings.field.activityFr.help':
    'A few words, taken from the published document. 120 characters at most. Empty if nothing is published.',
  'bo.holdings.field.activityEn': 'Activity, in English',
  'bo.holdings.field.asOf': 'Data date',
  'bo.holdings.field.document': 'Source document',
  'bo.holdings.field.document.choose': 'Choose one of the fund’s documents',
  'bo.holdings.field.source': 'Source document and page',
  'bo.holdings.field.source.help':
    'A published document among the fund’s, and the page, or pages, where the line is read.',
  'bo.holdings.field.country.choose': 'Choose',
  'bo.holdings.field.basis': 'The weight is a share of',
  'bo.holdings.field.basis.help':
    'Asked only when the fund has no line at this date yet: the published document says what the weight is a share of. The next lines of the same date take this basis.',
  'bo.holdings.basis.nav': 'Net assets',
  'bo.holdings.basis.portfolio_value': 'The portfolio’s value',
  'bo.holdings.basis.portfolio_cost': 'The portfolio’s cost',
  'bo.error.invalid.basis.mismatch':
    'The lines of this date already have a basis: the weight is a share of it.',
  'bo.error.invalid.basis.invalid': 'Choose what the weight is a share of.',
  'bo.error.invalid.asOf.before_report':
    'This date is before the fund’s latest report: the line would not show there.',
  'bo.error.invalid.asOf.future': 'The data date cannot be after today.',
  'bo.error.invalid.asOf.other_basis':
    'The weights of this date are a share of something else: the line cannot go there.',
  'bo.error.invalid.sourcePageLast.invalid':
    'Pages follow each other: « 3 », « 3 and 4 » or « 3-4 ».',
  'bo.holdings.caption.source': '{{kind}} as at {{date}}',
  'bo.holdings.add.note':
    'Company, data date and source document are required; the other fields stay empty if nothing is published. The addition is recorded in the audit log with its author.',
  'bo.holdings.field.page': 'Page',
  'bo.done.holding.corrected': 'The line is corrected.',
  'bo.done.holding.added': 'The holding is added.',
  'bo.holdings.deleted.title': 'Line deleted',
  'bo.holdings.deleted.last':
    'The fund has no line at {{date}} any more: the list shows {{previous}} again.',
  'bo.holdings.deleted.none': 'The fund has no holding any more.',
  'bo.holdings.delete.nothing':
    'Holders and advisers no longer see holdings for this fund, as before its first line.',
  'bo.holdings.refused.delete': 'The line was not deleted',
  'bo.holdings.refused.basis': 'The basis was not changed',
  'bo.error.conflict.wrong_status.imported':
    'This date comes from an imported report: its lines are corrected, or replaced by importing the report again, and its basis is the document’s.',
  'bo.holdings.panel.sub.added': 'Added by hand on {{at}} by {{by}}, from the {{source}}',
  'bo.holdings.panel.sub.addedBy': 'Added by hand on {{at}}, from the {{source}}',
  'bo.holdings.panel.sub.addedCorrected': '{{sub}}, corrected on {{at}} by {{by}}',
  'bo.holdings.panel.sub.addedCorrectedBy': '{{sub}}, corrected on {{at}}',
  'bo.holdings.panel.note.added':
    'A line added by hand is deleted; an imported line is corrected, or replaced by importing the report again.',
  'bo.holdings.field.basis.hand':
    'Basis of every line of {{date}}, all added by hand. Changing it changes it for each. A date imported from a report keeps the document’s basis: the field is not there.',
  'bo.holdings.delete': 'Delete the line',
  'bo.holdings.delete.title': 'Delete the line?',
  'bo.holdings.delete.keeps':
    '« {{name}} » leaves the holdings at {{date}}. The {{n}} other lines of this date stay, with their weight and basis.',
  'bo.holdings.delete.keeps.one':
    '« {{name}} » leaves the holdings at {{date}}. The other line of this date stays, with its weight and basis.',
  'bo.holdings.delete.final':
    'Deleting cannot be undone: to put the line back, add it again. It stays in the audit log.',
  'bo.holdings.delete.only':
    '« {{name}} » is the only line at {{date}}. The date goes with it, and its basis, « {{basis}} ».',
  'bo.holdings.delete.only.unweighted':
    '« {{name}} » is the only line at {{date}}. The date goes with it.',
  'bo.holdings.delete.alone':
    '« {{name}} » is the only line at {{date}}, and the fund has no other date. The date goes with it, and its basis, « {{basis}} ».',
  'bo.holdings.delete.alone.unweighted':
    '« {{name}} » is the only line at {{date}}, and the fund has no other date. The date goes with it.',
  'bo.holdings.delete.holders': 'Holders',
  'bo.holdings.delete.holders.back':
    'Their look-through view goes back to the holdings at {{date}}, the latest published.',
  'bo.holdings.delete.advisers': 'Advisers',
  'bo.holdings.delete.advisers.back': 'Their view of the fund goes back to {{date}} too.',
  'bo.holdings.delete.final.date':
    'Deleting cannot be undone: to put the line back, add it again, at the right date. It stays in the audit log.',
  'bo.error.invalid.activity.invalid':
    'The activity is written in French (120 characters at most) and English (200 at most), or left empty.',
  'bo.error.invalid.activity.code_name':
    'A transaction published under its code name has no activity.',
  'bo.error.invalid.name.required': 'The company’s name is required.',
  'bo.error.invalid.asOf.not_a_report':
    'The data date is that of a report of the fund already here.',
  'bo.error.invalid.sourcePage.invalid': 'The page is a number from 1 to 2,000.',
  'bo.error.invalid.asOf.required': 'The data date is required.',
  'bo.error.invalid.sourceDocumentId.required': 'The source document is required.',
  'bo.error.invalid.sourceDocumentId.not_of_fund': 'This document is not one of this fund’s.',
  'bo.error.invalid.weightBp.basis_unknown':
    'Choose what the weight is a share of: no line of this date says it yet.',
  'bo.error.invalid.weightBp.invalid': 'The weight is a percentage between 0 and 100.',
  'bo.error.invalid.name.invalid': 'The company’s name is required.',
  'bo.error.invalid.asOf.invalid': 'The data date is required.',
  'bo.error.invalid.sourceDocumentId.invalid': 'The source document is required.',

  'inv.lookthrough.title': 'Look-through view',
  'inv.lookthrough.back': 'Portfolio',
  'inv.lookthrough.open': 'See the look-through view',
  'inv.lookthrough.lead':
    'The companies and transactions you hold through your funds, from the latest reports each fund published.',
  'inv.lookthrough.estimate.title': 'Your exposure is an estimate',
  'inv.lookthrough.estimate.body':
    'It is the line’s weight in the fund multiplied by the value of your holding. It is not an amount you hold directly in the company.',
  'inv.lookthrough.top.title': 'Your main exposures',
  'inv.lookthrough.top.sub': 'Estimate, in euros. Lines whose weight the reports publish.',
  'inv.lookthrough.top.dates': 'Weights as at {{weights}}, values of your holdings {{values}}',
  'inv.lookthrough.dates.range': 'from {{from}} to {{to}}',
  'inv.lookthrough.dates.one': 'as at {{date}}',
  'inv.lookthrough.cover.title': 'What this view covers',
  'inv.lookthrough.cover.named': 'Named companies · {{report}}',
  'inv.lookthrough.cover.sectors': 'No company named, a breakdown by sector only · {{report}}',
  'inv.lookthrough.cover.nothing': 'Nothing published on its holdings',
  'inv.lookthrough.cover.nothing.dated':
    'Nothing published on its holdings · latest report as at {{date}}',
  'inv.lookthrough.cover.bare':
    'A fund whose report names no holding stays in this list: it brings no line to the view.',
  'inv.lookthrough.cover.namedCount': '{{n}} named companies · {{report}}',
  'inv.lookthrough.cover.codes': 'Transactions, under their code name · {{report}}',
  'inv.lookthrough.cover.report': 'report as at {{date}}',
  'inv.lookthrough.cover.note':
    'Secondary funds publish their transactions under a code name: the view shows them as published.',
  'inv.lookthrough.filter.fund': 'Fund',
  'inv.lookthrough.filter.all': 'All your funds',
  'inv.lookthrough.search': 'Search for a company',
  'inv.lookthrough.search.placeholder': 'Company name',
  'inv.lookthrough.list.title': 'Lines held through your funds',
  'inv.lookthrough.list.sub': 'Sorted by estimated exposure. Lines with no estimate come after.',
  'inv.lookthrough.col.name': 'Company or transaction',
  'inv.lookthrough.col.sector': 'Sector, country',
  'inv.lookthrough.col.fund': 'Fund',
  'inv.lookthrough.col.weight': 'Weight in the fund',
  'inv.lookthrough.col.exposure': 'Your exposure',
  'inv.lookthrough.col.source': 'Source',
  'inv.lookthrough.codeName': 'Code name',
  'inv.lookthrough.twoFunds': 'Through {{n}} funds',
  'inv.lookthrough.twoFunds.two': 'Through two funds',
  'inv.lookthrough.twoFunds.three': 'Through three funds',
  'inv.lookthrough.unknown': 'Not disclosed',
  'inv.lookthrough.estimate': 'Estimate',
  'inv.lookthrough.report': 'Report as at {{date}}',
  'inv.lookthrough.reports': 'Reports as at {{date}}',
  'inv.lookthrough.noEstimate': 'Not estimated',
  'inv.lookthrough.weight.none': 'Not published',
  'inv.lookthrough.noEstimate.cost':
    'Weight published on the cost invested, not on value: exposure not estimated',
  'inv.lookthrough.noEstimate.none': 'Weight not published: exposure not estimated',
  'inv.lookthrough.unestimated.one':
    '1 line with no estimate: its weight is not published, or it is published on the cost invested and not on the fund’s value. It stays in the list, with no amount, and does not enter « Your main exposures ».',
  'inv.lookthrough.unestimated.other':
    '{{n}} lines with no estimate: their weight is not published, or it is published on the cost invested and not on the fund’s value. They stay in the list, with no amount, and do not enter « Your main exposures ».',
  'inv.lookthrough.empty.lines.title': 'No line to show',
  'inv.lookthrough.empty.lines.body':
    'Your funds’ reports name no company or transaction yet. This view fills in as soon as a report publishes some.',
  'inv.lookthrough.empty.lines.action': 'See my portfolio',
  'inv.lookthrough.empty.none.title': 'No units yet',
  'inv.lookthrough.empty.none.body': 'The look-through view appears with your first holding.',
  'inv.lookthrough.search.empty.title': 'No company found',
  'inv.lookthrough.search.empty.body': 'No line matches « {{query}} » in your funds’ reports.',
  'inv.lookthrough.search.clear': 'Clear the search',
}
