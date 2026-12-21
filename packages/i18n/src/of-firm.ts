/*
 * A firm's name in a French sentence (INV-03, #253): « du Cabinet Lormel Conseil », « d’Hélianthe
 * Patrimoine », « de Garonne Patrimoine Conseil ». French contracts « de le » before a name that
 * starts with « Cabinet », and elides « de » before a vowel or an « h ». Said of a fund too
 * (« la page de 1vest… »). English says « of » each time.
 */

/** The key of « de {{firm}} » that fits the name. */
export const ofFirmKey = (name: string) =>
  /^cabinet\b/i.test(name)
    ? ('inv.firminv.of.du' as const)
    : /^[aeiouyhàâäéèêëîïôöùûü]/i.test(name)
      ? ('inv.firminv.of.d' as const)
      : ('inv.firminv.of.de' as const)

/** « Le Cabinet Lormel Conseil est… », « Hélianthe Patrimoine est… ». */
export const partnerKey = (firm: string) =>
  /^cabinet\b/i.test(firm)
    ? ('inv.firminv.why.partner.le' as const)
    : ('inv.firminv.why.partner' as const)
