/**
 * Where a seeded order's notice is kept (#919), and its stand-in: light, so the demo's store
 * (`withDemoStandIns`) does not load the seed's people at import, which would close a cycle
 * through the domain; `notices.ts` is loaded the first time a notice is read.
 */
export const seedNoticeKey = (orderId: string, sha256: string) =>
  `seed/notices/${orderId}-${sha256}.pdf`

const SEED_NOTICE_KEY =
  /^seed\/notices\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-([0-9a-f]{64})\.pdf$/

/** A seeded notice rendered from its key, for the bucket (`withDemoStandIns`). */
export const seedNoticeStandIn = async (key: string) => {
  const m = SEED_NOTICE_KEY.exec(key)
  if (!m) return null
  const { seedNoticePdf, seedNotices } = await import('./notices')
  const notice = seedNotices().find((n) => n.order.id === m[1])
  if (!notice) return null
  const pdf = await seedNoticePdf(notice.facts)
  return pdf.sha256 === m[2] ? pdf : null
}
