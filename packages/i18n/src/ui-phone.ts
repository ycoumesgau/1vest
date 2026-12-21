// PhoneField (D0 v114, #620): a phone number with its country code picker. The texts are D0's
// proposals (version 114, `PhoneField.README.txt`), French and English; a space before a colon
// and inside « » is a no-break space, as the frames write it.

export const uiPhoneFr = {
  'ui.phone.label': 'Numéro de mobile',
  'ui.phone.help': 'Avec ou sans le 0 au début.',
  'ui.phone.change': ', {{country}}. Changer l’indicatif',
  'ui.phone.current': ', {{country}}',
  'ui.phone.sheet': 'Indicatif du pays',
  'ui.phone.search': 'Pays ou indicatif',
  'ui.phone.search.label': 'Rechercher un pays ou un indicatif',
  'ui.phone.list': 'Pays',
  'ui.phone.common': 'Les plus courants',
  'ui.phone.all': 'Tous les pays',
  'ui.phone.none': 'Aucun pays pour « {{text}} ».',
  'ui.phone.none.help': 'Tapez le nom du pays ou son indicatif, par exemple « +32 ».',
  'ui.phone.pasted': 'Indicatif réglé sur {{country}} ({{code}}) d’après le numéro collé.',
  'ui.phone.changed': 'Indicatif : {{country}} ({{code}}).',
  'ui.phone.error.empty': 'Saisissez votre numéro de mobile.',
  'ui.phone.error.invalid':
    'Ce numéro ne correspond pas à un mobile {{of}} ({{code}}). Exemple : {{example}}.',
}

export const uiPhoneEn: Record<keyof typeof uiPhoneFr, string> = {
  'ui.phone.label': 'Mobile number',
  'ui.phone.help': 'With or without the leading 0.',
  'ui.phone.change': ', {{country}}. Change the country code',
  'ui.phone.current': ', {{country}}',
  'ui.phone.sheet': 'Country code',
  'ui.phone.search': 'Country or code',
  'ui.phone.search.label': 'Search a country or a code',
  'ui.phone.list': 'Countries',
  'ui.phone.common': 'Most used',
  'ui.phone.all': 'All countries',
  'ui.phone.none': 'No country for “{{text}}”.',
  'ui.phone.none.help': 'Type the country name or its code, for example “+32”.',
  'ui.phone.pasted': 'Country code set to {{country}} ({{code}}) from the pasted number.',
  'ui.phone.changed': 'Country code: {{country}} ({{code}}).',
  'ui.phone.error.empty': 'Enter your mobile number.',
  'ui.phone.error.invalid': 'This is not a mobile number {{of}} ({{code}}). Example: {{example}}.',
}
