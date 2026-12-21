import type { CollectionConfig } from 'payload'
import { builderOutsideMcp, closed } from '../access'

/** What the journal records: each consent, token event and tool call. */
export const MCP_EVENT_TYPES = [
  'consent_granted',
  'consent_denied',
  'token_issued',
  'token_refreshed',
  'token_refused',
  'lineage_revoked',
  'tool_call',
] as const

/**
 * The CMS connector's journal (`2026-12-06-cms-connector.md`): every consent, token event and
 * tool call, refused and failed ones included, with what a write changed (before and after).
 * Append only: nobody updates or deletes a line, and the connector does not read it. It never
 * holds a token, a code or a hash. Only `mcp/store.ts` writes here.
 */
export const McpJournal: CollectionConfig = {
  slug: 'mcp-journal',
  labels: { singular: 'Connector event', plural: 'Connector journal' },
  admin: {
    group: 'Claude',
    useAsTitle: 'type',
    defaultColumns: ['type', 'tool', 'target', 'isError', 'builder', 'createdAt'],
  },
  access: { read: builderOutsideMcp, create: closed, update: closed, delete: closed },
  fields: [
    {
      name: 'type',
      type: 'select',
      required: true,
      options: MCP_EVENT_TYPES.map((type) => ({ label: type, value: type })),
    },
    { name: 'builder', type: 'relationship', relationTo: 'builders' },
    { name: 'connection', type: 'text' },
    { name: 'clientId', type: 'text' },
    { name: 'tool', type: 'text' },
    { name: 'target', type: 'text' },
    { name: 'isError', type: 'checkbox', defaultValue: false },
    { name: 'details', type: 'json' },
  ],
}
