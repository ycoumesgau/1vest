/**
 * The firm PAR-03 registers, as D2 v172 fills it (« Corvelle Patrimoine », SIREN 999 000 007,
 * head Hugo Tervaneau): fictitious, screened clean, never written anywhere. `core`'s model of the
 * agreement prints the same firm (`REGISTRATION_FIRM`, `remuneration/firm-documents.ts`).
 */
export const REGISTRATION = {
  name: 'Corvelle Patrimoine',
  siren: '999 000 007',
  orias: '00 000 007',
  address: '12 rue de la Démonstration, 33000 Bordeaux',
  phone: '+33 5 00 00 00 07',
  website: 'https://corvelle-patrimoine.example',
  head: {
    first: 'Hugo',
    last: 'Tervaneau',
    email: 'hugo.tervaneau@corvelle-patrimoine.example',
    phone: '+33 6 00 00 00 07',
  },
} as const

/**
 * The professional associations of CIF approved by the AMF, as its yearly figures name them
 * (« Chiffres clés 2025 des CIF »): a CIF belongs to one, and one only.
 */
export const ASSOCIATIONS = ['ANACOFI-CIF', 'CNCEF', 'CNCGP', 'Compagnie CIF'] as const
