// The back office's line 9 of the checks with the RIB read (#218, D3 BO-21-regarder): the holder
// and the IBAN the automatic reading read on the account's piece, beside the file's own.
export const backofficeRibReadFr = {
  'bo.check.fact.ribHolder': 'Titulaire du compte, lu sur le RIB',
  'bo.check.fact.ribIban': 'IBAN lu sur le RIB',
} as const

export const backofficeRibReadEn: Record<keyof typeof backofficeRibReadFr, string> = {
  'bo.check.fact.ribHolder': 'Account holder, read on the bank details',
  'bo.check.fact.ribIban': 'IBAN read on the bank details',
}
