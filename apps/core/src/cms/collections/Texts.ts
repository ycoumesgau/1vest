import type { Locale } from '@1vest/i18n'
import { replacementFits } from '@1vest/i18n'
import type { Access, CollectionBeforeValidateHook, CollectionConfig } from 'payload'
import { ValidationError } from 'payload'
import { registerHooks } from '../register'

const signedIn: Access = ({ req }) => Boolean(req.user)

/**
 * Refuses a replacement the screens could not show: blank, or not with the placeholders of the
 * code's text (`replacementFits`), for the locale being saved. Emptied, the code's text stands.
 */
export const checkText: CollectionBeforeValidateHook = ({ data, originalDoc, req }) => {
  const text = data?.text
  if (text === undefined || text === null || text === '') return data
  const key = String(originalDoc?.key ?? data?.key ?? '')
  const locale = (req.locale === 'en' ? 'en' : 'fr') satisfies Locale
  if (!replacementFits(key, locale, text)) {
    throw new ValidationError({
      collection: 'texts',
      errors: [
        {
          message:
            'Keep the placeholders of the code’s text as they are written ({{name}}, or {in}), as many times, and write no other braces.',
          path: 'text',
        },
      ],
      req,
    })
  }
  return data
}

/**
 * The interface texts (foundations 2: « Values live in the CMS in French and English »): one
 * entry per key of `packages/i18n`, written by the seed at each build with the code's text. A
 * builder replaces a text here, per language; emptied, the code's text stands again. Entries come
 * from the code only: none is created or deleted here, and a key is fixed.
 */
export const Texts: CollectionConfig = {
  slug: 'texts',
  admin: {
    useAsTitle: 'key',
    defaultColumns: ['key', 'code', 'text'],
    listSearchableFields: ['key', 'code', 'text'],
  },
  access: {
    read: signedIn,
    create: () => false,
    update: signedIn,
    delete: () => false,
  },
  hooks: { beforeValidate: [checkText], ...registerHooks({ withValues: true }) },
  fields: [
    {
      name: 'key',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      access: { update: () => false },
      admin: { readOnly: true },
    },
    {
      name: 'code',
      type: 'textarea',
      localized: true,
      access: { update: () => false },
      admin: { readOnly: true, description: 'The code’s text, written again at each build.' },
    },
    {
      name: 'text',
      type: 'textarea',
      localized: true,
      admin: {
        description:
          'Replaces the code’s text in this language: on the servers within a minute, in a browser at its next full load. Emptied, the code’s text stands.',
      },
    },
  ],
}
