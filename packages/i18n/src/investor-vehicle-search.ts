// INV-60 « Une autre société » (#573 step 3b): D1 v270 `VehiculeRecherche` (the register's
// results, none found, a foreign entity) and D1 (suite) v16 `VehiculeReelles` (the owner's
// decision of 8 December 2026: the real register is searched and shown, only the demonstration's
// fictitious companies can be chosen). The card « Une autre société » is D1 v271 `Vehicule`'s.

export const investorVehicleSearchFr = {
  'inv.vehicle.other': 'Une autre société',
  'inv.vehicle.other.desc': 'Recherchez-la par son nom ou son numéro SIREN.',
  'inv.vehicle.search.label': 'Nom ou numéro SIREN',
  'inv.vehicle.search.button': 'Rechercher',
  'inv.vehicle.search.found.one': '1 société trouvée dans le registre public.',
  'inv.vehicle.search.found.many': '{{n}} sociétés trouvées dans le registre public.',
  'inv.vehicle.search.found.mixed':
    '{{n}} sociétés trouvées dans le registre public\u00a0: {{demo}} de la démonstration, {{real}}.',
  'inv.vehicle.search.found.real.one': '1 réelle',
  'inv.vehicle.search.found.real.many': '{{n}} réelles',
  'inv.vehicle.search.found.all_real.one': '1 société trouvée dans le registre public, réelle.',
  'inv.vehicle.search.found.all_real.many':
    '{{n}} sociétés trouvées dans le registre public, toutes réelles.',
  'inv.vehicle.search.found.real_siren':
    'Ce numéro SIREN est celui d’une société réelle du registre public.',
  'inv.vehicle.search.ceased': 'Les sociétés radiées ne sont pas proposées.',
  'inv.vehicle.search.results': 'Résultats de la recherche',
  'inv.vehicle.search.demo': 'Sociétés de la démonstration',
  'inv.vehicle.search.real': 'Sociétés réelles du registre',
  'inv.vehicle.search.real.legend': 'Sociétés réelles, non choisissables',
  'inv.vehicle.search.real.note.one':
    'Cette société existe vraiment\u00a0: elle ne peut pas être choisie, la démonstration n’utilise que des sociétés inventées, marquées «\u00a0fictif\u00a0».',
  'inv.vehicle.search.real.note.many':
    'Ces sociétés existent vraiment\u00a0: elles ne peuvent pas être choisies, la démonstration n’utilise que des sociétés inventées, marquées «\u00a0fictif\u00a0».',
  'inv.vehicle.search.real.badge': 'Société réelle',
  'inv.vehicle.search.real.meta': 'Ne peut pas être choisie dans la démonstration',
  'inv.vehicle.search.siren': 'SIREN {{number}}',
  'inv.vehicle.search.registered': 'immatriculée le {{date}}',
  'inv.vehicle.search.none.title': 'Aucune société trouvée',
  'inv.vehicle.search.none.body':
    'Aucune société active ne correspond à «\u00a0{{q}}\u00a0» dans le registre public. Vérifiez l’orthographe, ou cherchez par numéro SIREN. Une entité étrangère n’est pas dans ce registre.',
  'inv.vehicle.search.no_demo.title':
    'Aucune société de la démonstration ne correspond à «\u00a0{{q}}\u00a0»',
  'inv.vehicle.search.no_demo.siren': 'Ce numéro n’est pas celui d’une société de la démonstration',
  'inv.vehicle.search.no_demo.body':
    'Les sociétés de la démonstration sont fictives, comme Montclar Aubrelle SAS. Cherchez-en une par son nom, ou affichez-les toutes. Une entité étrangère se saisit à la main.',
  'inv.vehicle.search.all': 'Voir les sociétés de la démonstration',
  'inv.vehicle.search.not_listed': 'Pas dans la liste\u00a0?',
  'inv.vehicle.foreign.open': 'Saisir une entité étrangère',
  'inv.vehicle.foreign.title': 'Une entité étrangère',
  'inv.vehicle.foreign.back': 'Revenir à la recherche',
  'inv.vehicle.foreign.lead':
    'Elle n’est pas dans le registre public français\u00a0: indiquez ce que son registre à elle connaît.',
  'inv.vehicle.foreign.country': 'Pays',
  'inv.vehicle.foreign.country.help': 'Choisi dans la liste des pays',
  'inv.vehicle.foreign.number': 'Numéro d’immatriculation',
  'inv.vehicle.foreign.number.help': 'Celui du registre de son pays.',
  'inv.vehicle.foreign.number.french':
    'Ce numéro est un SIREN, celui d’une société du registre français\u00a0: cherchez-la plutôt dans la recherche.',
  'inv.vehicle.foreign.name': 'Dénomination',
  'inv.vehicle.foreign.form': 'Forme juridique',
  'inv.vehicle.foreign.kind.help': 'Elle décide de la liste des pièces demandées dans le dossier.',
  'inv.vehicle.foreign.note':
    'Le dossier demandera les documents équivalents de son pays, traduits si besoin. 1vest vérifie l’immatriculation. Votre choix est transmis à votre contact chez 1vest.',
  'inv.vehicle.search.unavailable':
    'Le registre public ne répond pas pour le moment\u00a0: seules les sociétés de la démonstration sont listées.',
  'inv.vehicle.search.capped':
    'La démonstration a atteint sa limite de recherches dans le registre public pour aujourd’hui. Les sociétés de la démonstration restent disponibles.',
  'inv.vehicle.search.failed': 'La recherche n’a pas abouti. Réessayez dans un instant.',
  'inv.vehicle.search.capped.title': 'Limite du jour atteinte',
  'inv.vehicle.search.found.demo_only.one': '1 société de la démonstration trouvée.',
  'inv.vehicle.search.found.demo_only.many': '{{n}} sociétés de la démonstration trouvées.',
  'inv.vehicle.search.in_group.badge': 'Dans vos entités',
  'inv.vehicle.search.in_group.meta':
    'Déjà dans votre groupe\u00a0: la choisir reprend cette entité, sans la copier.',
  // BO-91: the staff-only line a search of the register writes (the day's cap counts it).
  'bo.audit.action.vehicle.company_searched': 'Recherche d’une société au registre',
} as const

export const investorVehicleSearchEn: Record<keyof typeof investorVehicleSearchFr, string> = {
  'inv.vehicle.other': 'Another company',
  'inv.vehicle.other.desc': 'Search for it by its name or its SIREN number.',
  'inv.vehicle.search.label': 'Name or SIREN number',
  'inv.vehicle.search.button': 'Search',
  'inv.vehicle.search.found.one': '1 company found in the public register.',
  'inv.vehicle.search.found.many': '{{n}} companies found in the public register.',
  'inv.vehicle.search.found.mixed':
    '{{n}} companies found in the public register: {{demo}} from the demonstration, {{real}}.',
  'inv.vehicle.search.found.real.one': '1 real one',
  'inv.vehicle.search.found.real.many': '{{n}} real ones',
  'inv.vehicle.search.found.all_real.one': '1 company found in the public register, a real one.',
  'inv.vehicle.search.found.all_real.many':
    '{{n}} companies found in the public register, all of them real.',
  'inv.vehicle.search.found.real_siren':
    'This SIREN number belongs to a real company of the public register.',
  'inv.vehicle.search.ceased': 'Companies struck off the register are not offered.',
  'inv.vehicle.search.results': 'Search results',
  'inv.vehicle.search.demo': 'Companies of the demonstration',
  'inv.vehicle.search.real': 'Real companies of the register',
  'inv.vehicle.search.real.legend': 'Real companies, which cannot be chosen',
  'inv.vehicle.search.real.note.one':
    'This company really exists: it cannot be chosen, as the demonstration only uses invented companies, marked “fictitious”.',
  'inv.vehicle.search.real.note.many':
    'These companies really exist: they cannot be chosen, as the demonstration only uses invented companies, marked “fictitious”.',
  'inv.vehicle.search.real.badge': 'Real company',
  'inv.vehicle.search.real.meta': 'Cannot be chosen in the demonstration',
  'inv.vehicle.search.siren': 'SIREN {{number}}',
  'inv.vehicle.search.registered': 'registered on {{date}}',
  'inv.vehicle.search.none.title': 'No company found',
  'inv.vehicle.search.none.body':
    'No active company matches “{{q}}” in the public register. Check the spelling, or search by SIREN number. A foreign entity is not in this register.',
  'inv.vehicle.search.no_demo.title': 'No company of the demonstration matches “{{q}}”',
  'inv.vehicle.search.no_demo.siren': 'This number is not that of a company of the demonstration',
  'inv.vehicle.search.no_demo.body':
    'The companies of the demonstration are fictitious, such as Montclar Aubrelle SAS. Search for one by its name, or show them all. A foreign entity is entered by hand.',
  'inv.vehicle.search.all': 'See the companies of the demonstration',
  'inv.vehicle.search.not_listed': 'Not in the list?',
  'inv.vehicle.foreign.open': 'Enter a foreign entity',
  'inv.vehicle.foreign.title': 'A foreign entity',
  'inv.vehicle.foreign.back': 'Back to the search',
  'inv.vehicle.foreign.lead':
    'It is not in the French public register: give what its own register holds.',
  'inv.vehicle.foreign.country': 'Country',
  'inv.vehicle.foreign.country.help': 'Chosen from the list of countries',
  'inv.vehicle.foreign.number': 'Registration number',
  'inv.vehicle.foreign.number.help': 'The one of its country’s register.',
  'inv.vehicle.foreign.number.french':
    'This number is a SIREN, that of a company of the French register: look it up in the search instead.',
  'inv.vehicle.foreign.name': 'Name',
  'inv.vehicle.foreign.form': 'Legal form',
  'inv.vehicle.foreign.kind.help': 'It decides the list of documents asked for in the file.',
  'inv.vehicle.foreign.note':
    'The file will ask for the equivalent documents of its country, translated if need be. 1vest checks the registration. Your choice is passed on to your contact at 1vest.',
  'inv.vehicle.search.unavailable':
    'The public register is not answering at the moment: only the companies of the demonstration are listed.',
  'inv.vehicle.search.capped':
    'The demonstration has reached its limit of searches in the public register for today. The companies of the demonstration remain available.',
  'inv.vehicle.search.failed': 'The search did not go through. Try again in a moment.',
  'inv.vehicle.search.capped.title': 'Daily limit reached',
  'inv.vehicle.search.found.demo_only.one': '1 demonstration company found.',
  'inv.vehicle.search.found.demo_only.many': '{{n}} demonstration companies found.',
  'inv.vehicle.search.in_group.badge': 'In your entities',
  'inv.vehicle.search.in_group.meta':
    'Already in your group: choosing it reuses this entity, without copying it.',
  'bo.audit.action.vehicle.company_searched': 'Company searched in the register',
}
