import type { CollectionConfig } from 'payload'
import { recordMcpEvent } from '../../mcp/store'
import { builderOutsideMcp, closed, closedField } from '../access'

/**
 * One row per Claude client a builder connected to the CMS (`2026-12-06-cms-connector.md`).
 * Shown in the admin; deleting a row disconnects that client at once, since every call of the
 * connector reads its row again. Secrets are stored hashed and never shown. Only `mcp/store.ts`
 * writes here.
 */
export const McpConnections: CollectionConfig = {
  slug: 'mcp-connections',
  labels: { singular: 'Claude connection', plural: 'Claude connections' },
  admin: {
    group: 'Claude',
    useAsTitle: 'clientId',
    defaultColumns: ['clientId', 'builder', 'lastUsedAt', 'revokedAt', 'createdAt'],
    description: 'Claude clients allowed to edit the content. Delete a row to disconnect it.',
  },
  // The connector never sees nor cuts the connections it runs on.
  access: {
    read: builderOutsideMcp,
    create: closed,
    update: closed,
    delete: builderOutsideMcp,
  },
  hooks: {
    // A connection cut in the admin is journaled in the same transaction as its deletion: who
    // cut it, and whose it was.
    afterDelete: [
      async ({ doc, req }) => {
        const owner = typeof doc.builder === 'object' ? doc.builder?.id : doc.builder
        await recordMcpEvent(
          req.payload,
          {
            type: 'lineage_revoked',
            userId: req.user?.collection === 'builders' ? String(req.user.id) : null,
            authorizationId: String(doc.id),
            clientId: doc.clientId,
            details: { reason: 'deleted', owner: owner ?? null },
          },
          req,
        )
      },
    ],
  },
  fields: [
    // Emptied when the account is deleted: the connection then opens nothing (`findBuilder`).
    { name: 'builder', type: 'relationship', relationTo: 'builders' },
    { name: 'clientId', type: 'text', required: true },
    // Single use of a code: a second exchange of the same code fails on this constraint.
    {
      name: 'codeHash',
      type: 'text',
      required: true,
      unique: true,
      access: { read: closedField },
      admin: { hidden: true },
    },
    {
      name: 'refreshTokenHash',
      type: 'text',
      access: { read: closedField },
      admin: { hidden: true },
    },
    {
      name: 'rotatedRefreshHashes',
      type: 'json',
      access: { read: closedField },
      admin: { hidden: true },
    },
    { name: 'lastUsedAt', type: 'date', required: true },
    { name: 'revokedAt', type: 'date' },
    { name: 'revokedReason', type: 'select', options: ['refresh_reuse', 'code_reuse'] },
  ],
}
