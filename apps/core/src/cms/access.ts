import type { Access, FieldAccess, PayloadRequest } from 'payload'

/**
 * Set in `req.context` by the CMS connector's tools (`mcp/server.ts`) on every call they make to
 * Payload. A REST or admin caller cannot set it: `req.context` is filled by `core`'s own code
 * only.
 */
export const MCP_CALL = 'mcpCall'

export const isMcpCall = (req: Pick<PayloadRequest, 'context'>): boolean =>
  req.context?.[MCP_CALL] === true

/** A builder signed in to the admin, or `core` acting for one. */
export const builder: Access = ({ req }) => req.user?.collection === 'builders'

/**
 * A builder, but never through the connector: the second lock behind its closed list of tools
 * (`2026-12-06-cms-connector.md`). Accounts, connections and the journal refuse it, so a tool
 * added by mistake does not open an account takeover.
 */
export const builderOutsideMcp: Access = ({ req }) =>
  req.user?.collection === 'builders' && !isMcpCall(req)

export const closed: Access = () => false
export const closedField: FieldAccess = () => false
