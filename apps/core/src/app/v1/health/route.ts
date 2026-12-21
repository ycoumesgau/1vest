export const dynamic = 'force-dynamic'
/** Methods of this route open to an anonymous caller (auth ADR: the named list). */
export const anonymous = ['GET'] as const

/** Answers `{ status: "ok" }` while the service is up. */
export function GET() {
  return Response.json({ status: 'ok' })
}
