/**
 * The high-risk third countries of the EU (Commission Delegated Regulation (EU) 2016/1675, its
 * annex as consolidated on 29 January 2026, read on EUR-Lex on 6 December 2026), ISO 3166-1
 * alpha-2, with the annex's section: I, an action plan agreed with the FATF; II, Iran; III, the
 * Democratic People's Republic of Korea; IV, the Russian Federation. The default of the countries
 * at risk [V] (BO-41's grid); 1vest compliance sets its own list in BO-94.
 */
export const EU_HIGH_RISK: readonly { iso2: string; section: 'I' | 'II' | 'III' | 'IV' }[] = [
  ...[
    'AF', // Afghanistan
    'DZ', // Algeria
    'AO', // Angola
    'BO', // Bolivia
    'VG', // British Virgin Islands
    'CM', // Cameroon
    'CI', // Côte d'Ivoire
    'CD', // Democratic Republic of the Congo
    'HT', // Haiti
    'KE', // Kenya
    'LA', // Laos
    'LB', // Lebanon
    'MC', // Monaco
    'MM', // Myanmar
    'NA', // Namibia
    'NP', // Nepal
    'SS', // South Sudan
    'SY', // Syria
    'TT', // Trinidad and Tobago
    'VU', // Vanuatu
    'VE', // Venezuela
    'VN', // Vietnam
    'YE', // Yemen
  ].map((iso2) => ({ iso2, section: 'I' as const })),
  { iso2: 'IR', section: 'II' },
  { iso2: 'KP', section: 'III' },
  { iso2: 'RU', section: 'IV' },
]
