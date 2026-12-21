/**
 * The portal's server reads, at its start, the interface texts the builders replaced in the CMS
 * (foundations 2), then again each minute (`@1vest/portal/texts`). `core` unreachable,
 * the code's texts stand: the start waits three seconds at most and never fails for them.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { freshTexts } = await import('@1vest/portal/texts')
  await freshTexts()
}
