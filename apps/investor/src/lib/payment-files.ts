/**
 * The RIB's file name in the portal's header (#1264): only a plain name `core` gave is passed on,
 * so the header never carries a quote nor a line break; else one made from the order.
 */
export const ribFileName = (given: string | null | undefined, id: string) =>
  given && /^[\w.-]+$/.test(given) ? given : `rib-${id.slice(0, 8)}.pdf`
