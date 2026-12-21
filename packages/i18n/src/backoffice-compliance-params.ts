/**
 * BO-94 «\u00a0Paramètres\u00a0», family «\u00a0Conformité\u00a0» (D3 v172 `BO-94-parametres`, #574): the risk grid,
 * the durations of review and of screening, the lists.
 */
export const complianceParamsFr = {
  'bo.params.family.compliance': 'Conformité',
  'bo.params.co.grid': 'Grille des facteurs de risque',
  'bo.params.co.grid.sub': 'Grille de démonstration, à valider par la conformité de 1vest.',
  'bo.params.co.factor': 'Facteur',
  'bo.params.co.effect': 'Effet',
  'bo.params.co.actions': 'Actions',
  'bo.params.co.factor.entity_chain':
    'Entité à trois niveaux ou plus, lien étranger dans la chaîne, ou trust',
  'bo.params.co.factor.regulated': 'Entité régulée ou société cotée',
  'bo.params.co.effect.simplified': 'Simplifiée, quand la loi le permet',
  'bo.params.co.durations': 'Durées de revue et de criblage',
  'bo.params.co.durations.enhanced': 'Vigilance renforcée',
  'bo.params.co.durations.standard': 'Vigilance standard',
  'bo.params.co.durations.simplified': 'Vigilance simplifiée',
  'bo.params.co.year.one': 'an',
  'bo.params.co.year': 'ans',
  'bo.params.co.rescreen': 'Nouveau criblage d’un dossier validé',
  'bo.params.co.days': 'jours',
  'bo.params.co.day.one': 'jour',
  'bo.params.co.rescreen.help':
    'À chaque passage programmé, les dossiers validés qui n’ont pas été criblés depuis ce délai le sont à nouveau. De 1 à 365 jours.',
  'bo.params.co.lists': 'Listes',
  'bo.params.co.countries': 'Pays à risque',
  'bo.params.co.sectors': 'Secteurs à risque',
  'bo.params.co.list.edit': 'Voir et modifier',
  'bo.error.invalid.durations':
    'Une durée n’a pas été lue\u00a0: vérifiez chaque champ, puis enregistrez de nouveau.',
  'bo.done.durations.saved': 'Durées enregistrées',
  'bo.params.audit.lead': 'Chaque changement est tracé dans le',
  'bo.params.audit.link': 'journal d’audit',
  'bo.params.audit.end': ', avec son auteur.',
  'bo.params.co.modify': 'Modifier',
  'bo.params.co.changed': 'Modifié le {{date}} par {{name}}. Était «\u00a0{{was}}\u00a0».',
  'bo.params.co.you': '{{name}} (vous)',
  'bo.params.co.factor.title': 'Modifier un facteur',
  'bo.params.co.factor.now': 'Effet aujourd’hui',
  'bo.params.co.effect.enhanced.help': 'Le niveau proposé est «\u00a0Renforcée\u00a0».',
  'bo.params.co.effect.enhanced_escalation.help':
    'Le niveau proposé est «\u00a0Renforcée\u00a0», et le dossier est à escalader au responsable conformité.',
  'bo.params.co.effect.one_up.help':
    'Le niveau proposé monte d’un niveau à partir de «\u00a0Standard\u00a0», une fois par facteur relevé de ce type.',
  'bo.params.co.effect.simplified.help':
    'Proposée seulement quand tous les facteurs relevés disent «\u00a0Simplifiée\u00a0».',
  'bo.params.co.factor.note.lead':
    'S’applique aux revues qui suivent\u00a0: un dossier déjà validé garde son niveau jusqu’à sa prochaine revue.',
  'bo.params.co.factor.note.country':
    'La liste des pays se modifie à part, dans «\u00a0Pays à risque\u00a0».',
  'bo.params.co.factor.note.sector':
    'La liste des secteurs se modifie à part, dans «\u00a0Secteurs à risque\u00a0».',
  'bo.params.co.traced.lead': 'Le changement est tracé dans le',
  'bo.params.co.traced.end': ', avec votre nom.',
  'bo.done.factor.saved': 'Facteur enregistré',
  'bo.done.factor.saved.sub': 'S’applique aux revues qui suivent.',
  'bo.params.co.error.years.range':
    'Saisissez un nombre d’années entre 1 et 5\u00a0: le règlement (UE) 2024/1624 veut une revue au moins tous les cinq ans.',
  'bo.params.co.error.years.one':
    'Saisissez 1\u00a0an\u00a0: le règlement (UE) 2024/1624 veut une revue renforcée au moins chaque année.',
  'bo.params.co.error.years.whole': 'Saisissez un nombre entier d’années.',
  'bo.params.co.error.days.range': 'Saisissez un nombre de jours entre 1 et 365.',
  'bo.params.co.error.days.whole': 'Saisissez un nombre entier de jours.',
  'bo.params.co.error.after.enhanced':
    'La revue renforcée ne peut pas venir plus tard que la revue standard ({{years}} au plus).',
  'bo.params.co.error.after.standard':
    'La revue standard ne peut pas venir plus tard que la revue simplifiée ({{years}} au plus).',
  'bo.params.co.changes.one': '1 changement à enregistrer',
  'bo.params.co.changes': '{{n}} changements à enregistrer',
  'bo.done.durations.saved.sub':
    'Elles fixent la date de la prochaine revue des décisions à venir. Les dates déjà fixées ne changent pas.',
  'bo.params.co.countries.eu': 'Liste de l’Union européenne, {{n}} pays.',
  'bo.params.co.countries.n': '{{n}} pays.',
  'bo.params.co.countries.none': 'Aucun pays.',
  'bo.params.co.sectors.n': '{{n}} secteurs cochés.',
  'bo.params.co.sectors.one': '1 secteur coché.',
  'bo.params.co.sectors.none': 'Aucun secteur coché.',
  'bo.params.co.list.sub': 'Liste lue par la grille des facteurs de risque',
  'bo.params.co.countries.lead':
    'Par défaut, les pays tiers à haut risque de l’Union européenne\u00a0: règlement délégué (UE) 2016/1675, annexe consolidée au 29/01/2026, sections I à IV, lue sur EUR-Lex le 06/12/2026. La conformité de 1vest fixe sa propre liste.',
  'bo.params.co.countries.add': 'Ajouter un pays',
  'bo.params.co.countries.placeholder': 'Nom ou code du pays',
  'bo.params.co.countries.caption': '{{n}} pays',
  'bo.params.co.countries.caption.sub':
    'Section I\u00a0: plan d’action convenu avec le GAFI. II\u00a0: Iran. III\u00a0: Corée du Nord. IV\u00a0: Russie.',
  'bo.params.co.country': 'Pays',
  'bo.params.co.country.all': 'Pays, code et section',
  'bo.params.co.country.sub': '{{code}}, section {{section}}',
  'bo.params.co.code': 'Code',
  'bo.params.co.section': 'Section',
  'bo.params.co.remove': 'Retirer',
  'bo.params.co.remove.sr': 'Retirer {{name}}',
  'bo.params.co.countries.eu.back': 'Revenir à la liste de l’Union européenne',
  'bo.params.co.countries.note':
    'Le facteur «\u00a0Pays de résidence ou nationalité sur la liste à risque\u00a0» lit cette liste aux revues qui suivent.',
  'bo.params.co.countries.added': 'Pays ajouté\u00a0: {{name}}',
  'bo.params.co.countries.added.sub':
    'Il compte dans la liste après «\u00a0Enregistrer\u00a0». {{n}} pays.',
  'bo.params.co.countries.already': 'Ce pays est déjà dans la liste\u00a0: {{name}}.',
  'bo.params.co.countries.empty': 'Aucun pays',
  'bo.params.co.countries.empty.text':
    'Le facteur «\u00a0Pays de résidence ou nationalité sur la liste à risque\u00a0» ne sera jamais relevé.',
  'bo.params.co.countries.option': '{{name}} ({{code}})',
  'bo.done.countries.saved': 'Pays à risque enregistrés',
  'bo.done.countries.saved.sub': 'Le facteur les lit aux revues qui suivent.',
  'bo.params.co.sectors.lead':
    'Les secteurs que le client choisit dans son dossier\u00a0: les 21 sections de la nomenclature d’activités française (NAF), puis cinq secteurs à part. Cochez ceux qui relèvent le facteur «\u00a0Secteur sur la liste des secteurs à risque\u00a0». Liste de démonstration.',
  'bo.params.co.sectors.apart': 'Secteurs à part',
  'bo.params.co.sectors.naf': 'Sections de la NAF',
  'bo.params.co.sectors.note': 'Aucun secteur coché\u00a0: le facteur n’est jamais relevé.',
  'bo.done.sectors.saved': 'Secteurs à risque enregistrés',
  'bo.done.sectors.saved.sub': 'Le facteur les lit aux revues qui suivent.',
  'bo.params.co.years.one': '1 an',
  'bo.params.co.years': '{{n}} ans',
} as const

export const complianceParamsEn: Record<keyof typeof complianceParamsFr, string> = {
  'bo.params.family.compliance': 'Compliance',
  'bo.params.co.grid': 'Risk factor grid',
  'bo.params.co.grid.sub': 'Demonstration grid, to be validated by 1vest’s compliance.',
  'bo.params.co.factor': 'Factor',
  'bo.params.co.effect': 'Effect',
  'bo.params.co.actions': 'Actions',
  'bo.params.co.factor.entity_chain':
    'Entity with three levels or more, a foreign link in the chain, or a trust',
  'bo.params.co.factor.regulated': 'Regulated entity or listed company',
  'bo.params.co.effect.simplified': 'Simplified, where the law allows it',
  'bo.params.co.durations': 'Review and screening periods',
  'bo.params.co.durations.enhanced': 'Enhanced due diligence',
  'bo.params.co.durations.standard': 'Standard due diligence',
  'bo.params.co.durations.simplified': 'Simplified due diligence',
  'bo.params.co.year.one': 'year',
  'bo.params.co.year': 'years',
  'bo.params.co.rescreen': 'New screening of an approved file',
  'bo.params.co.days': 'days',
  'bo.params.co.day.one': 'day',
  'bo.params.co.rescreen.help':
    'At each scheduled pass, approved files not screened for this long are screened again. From 1 to 365 days.',
  'bo.params.co.lists': 'Lists',
  'bo.params.co.countries': 'Countries at risk',
  'bo.params.co.sectors': 'Sectors at risk',
  'bo.params.co.list.edit': 'View and edit',
  'bo.error.invalid.durations': 'A period could not be read: check each field, then save again.',
  'bo.done.durations.saved': 'Periods saved',
  'bo.params.audit.lead': 'Every change is recorded in the',
  'bo.params.audit.link': 'audit log',
  'bo.params.audit.end': ', with its author.',
  'bo.params.co.modify': 'Edit',
  'bo.params.co.changed': 'Changed on {{date}} by {{name}}. Was “{{was}}”.',
  'bo.params.co.you': '{{name}} (you)',
  'bo.params.co.factor.title': 'Edit a factor',
  'bo.params.co.factor.now': 'Effect today',
  'bo.params.co.effect.enhanced.help': 'The level proposed is “Enhanced”.',
  'bo.params.co.effect.enhanced_escalation.help':
    'The level proposed is “Enhanced”, and the file is to be escalated to the head of compliance.',
  'bo.params.co.effect.one_up.help':
    'The level proposed goes one level up from “Standard”, once for each factor of this kind raised.',
  'bo.params.co.effect.simplified.help':
    'Proposed only when every factor raised says “Simplified”.',
  'bo.params.co.factor.note.lead':
    'Applies to the reviews that follow: a file already approved keeps its level until its next review.',
  'bo.params.co.factor.note.country':
    'The list of countries is edited apart, in “Countries at risk”.',
  'bo.params.co.factor.note.sector': 'The list of sectors is edited apart, in “Sectors at risk”.',
  'bo.params.co.traced.lead': 'The change is recorded in the',
  'bo.params.co.traced.end': ', with your name.',
  'bo.done.factor.saved': 'Factor saved',
  'bo.done.factor.saved.sub': 'Applies to the reviews that follow.',
  'bo.params.co.error.years.range':
    'Enter a number of years from 1 to 5: Regulation (EU) 2024/1624 asks for a review at least every five years.',
  'bo.params.co.error.years.one':
    'Enter 1 year: Regulation (EU) 2024/1624 asks for an enhanced review at least every year.',
  'bo.params.co.error.years.whole': 'Enter a whole number of years.',
  'bo.params.co.error.days.range': 'Enter a number of days from 1 to 365.',
  'bo.params.co.error.days.whole': 'Enter a whole number of days.',
  'bo.params.co.error.after.enhanced':
    'The enhanced review cannot come later than the standard one ({{years}} at most).',
  'bo.params.co.error.after.standard':
    'The standard review cannot come later than the simplified one ({{years}} at most).',
  'bo.params.co.changes.one': '1 change to save',
  'bo.params.co.changes': '{{n}} changes to save',
  'bo.done.durations.saved.sub':
    'They set the date of the next review of the decisions to come. Dates already set do not change.',
  'bo.params.co.countries.eu': 'The European Union’s list, {{n}} countries.',
  'bo.params.co.countries.n': '{{n}} countries.',
  'bo.params.co.countries.none': 'No country.',
  'bo.params.co.sectors.n': '{{n}} sectors ticked.',
  'bo.params.co.sectors.one': '1 sector ticked.',
  'bo.params.co.sectors.none': 'No sector ticked.',
  'bo.params.co.list.sub': 'List read by the risk factor grid',
  'bo.params.co.countries.lead':
    'By default, the European Union’s high-risk third countries: Delegated Regulation (EU) 2016/1675, annex consolidated on 29/01/2026, sections I to IV, read on EUR-Lex on 06/12/2026. 1vest’s compliance sets its own list.',
  'bo.params.co.countries.add': 'Add a country',
  'bo.params.co.countries.placeholder': 'Name or code of the country',
  'bo.params.co.countries.caption': '{{n}} countries',
  'bo.params.co.countries.caption.sub':
    'Section I: action plan agreed with the FATF. II: Iran. III: North Korea. IV: Russia.',
  'bo.params.co.country': 'Country',
  'bo.params.co.country.all': 'Country, code and section',
  'bo.params.co.country.sub': '{{code}}, section {{section}}',
  'bo.params.co.code': 'Code',
  'bo.params.co.section': 'Section',
  'bo.params.co.remove': 'Remove',
  'bo.params.co.remove.sr': 'Remove {{name}}',
  'bo.params.co.countries.eu.back': 'Go back to the European Union’s list',
  'bo.params.co.countries.note':
    'The factor “Country of residence or nationality on the high-risk list” reads this list at the reviews that follow.',
  'bo.params.co.countries.added': 'Country added: {{name}}',
  'bo.params.co.countries.added.sub': 'It counts in the list after “Save”. {{n}} countries.',
  'bo.params.co.countries.already': 'This country is already on the list: {{name}}.',
  'bo.params.co.countries.empty': 'No country',
  'bo.params.co.countries.empty.text':
    'The factor “Country of residence or nationality on the high-risk list” will never be raised.',
  'bo.params.co.countries.option': '{{name}} ({{code}})',
  'bo.done.countries.saved': 'Countries at risk saved',
  'bo.done.countries.saved.sub': 'The factor reads them at the reviews that follow.',
  'bo.params.co.sectors.lead':
    'The sectors the client chooses in their file: the 21 sections of the French classification of activities (NAF), then five sectors apart. Tick those that raise the factor “Sector on the list of sectors at risk”. Demonstration list.',
  'bo.params.co.sectors.apart': 'Sectors apart',
  'bo.params.co.sectors.naf': 'Sections of the NAF',
  'bo.params.co.sectors.note': 'No sector ticked: the factor is never raised.',
  'bo.done.sectors.saved': 'Sectors at risk saved',
  'bo.done.sectors.saved.sub': 'The factor reads them at the reviews that follow.',
  'bo.params.co.years.one': '1 year',
  'bo.params.co.years': '{{n}} years',
}
