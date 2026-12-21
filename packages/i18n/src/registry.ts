// The legal forms the company register gives as INSEE's « catégorie juridique » (level III
// code), named in French as INSEE names them, for the forms the demo's subscribers take; English
// beside each. Source: INSEE, « Catégories juridiques », nomenclature in force
// (https://www.insee.fr/fr/information/2028129), read 6 December 2026. A code outside this list
// has no key: the screen prints the code.
export const registryFr = {
  'registry.form.1000': 'Entrepreneur individuel',
  'registry.form.5202': 'Société en nom collectif',
  'registry.form.5306': 'Société en commandite simple',
  'registry.form.5308': 'Société en commandite par actions',
  'registry.form.5485': 'Société d’exercice libéral à responsabilité limitée',
  'registry.form.5498': 'Société à responsabilité limitée unipersonnelle',
  'registry.form.5499': 'Société à responsabilité limitée',
  'registry.form.5599': 'Société anonyme à conseil d’administration',
  'registry.form.5699': 'Société anonyme à directoire',
  'registry.form.5710': 'Société par actions simplifiée',
  'registry.form.5720': 'Société par actions simplifiée à associé unique',
  'registry.form.5785': 'Société d’exercice libéral par actions simplifiée',
  'registry.form.6220': 'Groupement européen d’intérêt économique',
  'registry.form.6540': 'Société civile immobilière',
  'registry.form.6599': 'Autre société civile',
  'registry.form.8510': 'Institution de prévoyance',
  'registry.form.9220': 'Association déclarée',
  'registry.form.9300': 'Fondation',
}

export const registryEn: Record<keyof typeof registryFr, string> = {
  'registry.form.1000': 'Sole trader (entrepreneur individuel)',
  'registry.form.5202': 'General partnership (société en nom collectif)',
  'registry.form.5306': 'Limited partnership (société en commandite simple)',
  'registry.form.5308': 'Partnership limited by shares (société en commandite par actions)',
  'registry.form.5485': 'Professional limited liability company (SELARL)',
  'registry.form.5498': 'Single-member limited liability company (SARL unipersonnelle)',
  'registry.form.5499': 'Limited liability company (société à responsabilité limitée)',
  'registry.form.5599':
    'Public limited company with a board of directors (SA à conseil d’administration)',
  'registry.form.5699': 'Public limited company with a management board (SA à directoire)',
  'registry.form.5710': 'Simplified joint-stock company (société par actions simplifiée)',
  'registry.form.5720': 'Single-member simplified joint-stock company (SASU)',
  'registry.form.5785': 'Professional simplified joint-stock company (SELAS)',
  'registry.form.6220': 'European economic interest grouping (GEIE)',
  'registry.form.6540': 'Real estate partnership (société civile immobilière)',
  'registry.form.6599': 'Other civil partnership (autre société civile)',
  'registry.form.8510': 'Provident institution (institution de prévoyance)',
  'registry.form.9220': 'Registered association (association déclarée)',
  'registry.form.9300': 'Foundation (fondation)',
}
