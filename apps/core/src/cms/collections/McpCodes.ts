import type { CollectionConfig } from 'payload'
import { closed } from '../access'

/**
 * Authorization codes of the CMS connector (`2026-12-06-cms-connector.md`): one minute of life,
 * stored hashed, closed to every caller. Only `mcp/store.ts` writes and reads them.
 */
export const McpCodes: CollectionConfig = {
  slug: 'mcp-codes',
  admin: { hidden: true },
  access: { read: closed, create: closed, update: closed, delete: closed },
  fields: [
    { name: 'codeHash', type: 'text', required: true, unique: true, index: true },
    // Emptied when the account is deleted: the code then opens nothing (`findBuilder`).
    { name: 'builder', type: 'relationship', relationTo: 'builders' },
    { name: 'clientId', type: 'text', required: true },
    { name: 'redirectUri', type: 'text', required: true },
    { name: 'codeChallenge', type: 'text', required: true },
    { name: 'resource', type: 'text' },
    { name: 'expiresAt', type: 'date', required: true },
  ],
}
