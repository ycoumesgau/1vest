import type { CollectionConfig } from 'payload'
import { LIMIT_MAX } from '../../domain/demo/limit-value'
import { builder, closed, closedField } from '../access'
import { registerHooks } from '../register'

/** A value the domain reads (`limitOf`): empty, or a whole number from 0 to `LIMIT_MAX`. */
export const capRule = (value: unknown): true | string =>
  value === null ||
  value === undefined ||
  (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= LIMIT_MAX)
    ? true
    : `A whole number from 0 to ${LIMIT_MAX.toLocaleString('en')}, or empty for the code’s value.`

/**
 * The caps of the demo (« Plafonds de la démo »; the owner, 8 December 2026): every daily limit
 * on what a visitor spends beyond the screens, paid or outbound, set here and nowhere else. The
 * back office is open to anyone through the administrator's persona, the CMS to the builders
 * only. One entry per cap of the code (`domain/demo/limits.ts`), written by the seed at each
 * build with the code's value and what it bounds (`ensureDemoCaps`): none is created or deleted
 * here, and a key is fixed. A builder writes a value, which the domain reads at the next request
 * (`limitOf`); emptied, the code's value stands. 0 stops the feature for the day.
 */
export const DemoCaps: CollectionConfig = {
  slug: 'demo-caps',
  labels: { singular: 'Demo cap', plural: 'Demo caps' },
  admin: {
    useAsTitle: 'key',
    defaultColumns: ['key', 'value', 'standard', 'description'],
    listSearchableFields: ['key', 'description'],
    description:
      'The daily caps of the demo. Only builders change them here; the back office cannot. A value applies at the next request; empty, the code’s value applies. Some interface texts state a cap’s number (« 30 lectures », « 20 dépôts », « 200 fichiers »): change them in Texts too.',
  },
  access: { read: builder, create: closed, update: builder, delete: closed },
  hooks: registerHooks({ withValues: true }),
  fields: [
    {
      name: 'key',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      access: { update: closedField },
      admin: { readOnly: true },
    },
    {
      name: 'description',
      type: 'textarea',
      access: { update: closedField },
      admin: { readOnly: true, description: 'What the cap bounds, written again at each build.' },
    },
    {
      name: 'standard',
      type: 'number',
      required: true,
      access: { update: closedField },
      admin: {
        readOnly: true,
        description: 'The code’s value, which applies while Value is empty. Written at each build.',
      },
    },
    {
      name: 'value',
      type: 'number',
      min: 0,
      max: LIMIT_MAX,
      validate: capRule,
      admin: {
        description:
          'The cap in force, a whole number. Higher than the code’s value spends more (a paid provider, a sending plan); 0 stops the feature for the day. Empty: the code’s value.',
      },
    },
  ],
}
