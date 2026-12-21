import type { Access, CollectionConfig } from 'payload'
import { GLOSSARY_AUDIENCES, SLUG } from '../glossary/entries'
import { registerHooks } from '../register'

const signedIn: Access = ({ req }) => Boolean(req.user)

/** The rules of the fields, exported for their test. */
export const slugRule = (value: unknown): true | string =>
  typeof value === 'string' && SLUG.test(value)
    ? true
    : 'Lowercase words joined by hyphens, as « valeur-liquidative ».'

/** An empty value passes (the field says whether it is required); otherwise the rule's. */
const matches =
  (rule: (text: string) => boolean, message: string) =>
  (value: unknown): true | string =>
    value === null ||
    value === undefined ||
    value === '' ||
    (typeof value === 'string' && rule(value))
      ? true
      : message

export const urlRule = matches((url) => url.startsWith('https://'), 'A secure link (https://).')

/**
 * The lexicon (foundations 3.1, #92): one entry per term, in French and English, read by the help
 * of a term, the lexicon panel and, later, the assistant's `explain_term`. The seed fills it from
 * `domain/seed/data/glossary.json`; the builders edit it here. No definition is written in a
 * screen, a text key or a prompt. The portals read it through `GET /v1/{audience}/glossary`.
 */
export const Glossary: CollectionConfig = {
  slug: 'glossary',
  admin: { useAsTitle: 'term', defaultColumns: ['term', 'slug', 'audiences', 'compliance'] },
  access: {
    read: signedIn,
    create: signedIn,
    update: signedIn,
    // The seed writes back an entry that is missing: a deleted entry would return at the next
    // build. An entry is kept; its audiences decide who reads it.
    delete: () => false,
  },
  hooks: registerHooks({ withValues: true }),
  fields: [
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      // The key the seed, the screens and the links know an entry by: fixed once created.
      access: { update: () => false },
      validate: slugRule,
    },
    { name: 'term', type: 'text', required: true, localized: true },
    {
      name: 'aliases',
      type: 'array',
      localized: true,
      admin: {
        description: 'The other forms the screens use, as « VL » for « valeur liquidative ».',
      },
      fields: [{ name: 'form', type: 'text', required: true }],
    },
    {
      name: 'short',
      type: 'textarea',
      required: true,
      localized: true,
      admin: { description: 'One or two sentences, shown in the help of a term.' },
    },
    { name: 'long', type: 'textarea', localized: true },
    { name: 'related', type: 'relationship', relationTo: 'glossary', hasMany: true },
    {
      name: 'audiences',
      type: 'select',
      hasMany: true,
      required: true,
      options: GLOSSARY_AUDIENCES.map((a) => ({ label: a, value: a })),
    },
    {
      name: 'source',
      type: 'group',
      admin: { description: 'The published text a definition comes from, and its date.' },
      fields: [
        { name: 'title', type: 'text' },
        {
          name: 'url',
          type: 'text',
          validate: urlRule,
        },
        { name: 'date', type: 'date' },
      ],
    },
    {
      name: 'compliance',
      type: 'checkbox',
      defaultValue: false,
      admin: { description: 'To check with compliance before any real use (#92).' },
    },
  ],
}
