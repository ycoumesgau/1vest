import type { Access, CollectionBeforeValidateHook, CollectionConfig } from 'payload'
import { ValidationError } from 'payload'
import { EMAIL_TEMPLATE_KEYS, type EmailTemplate, templateProblems } from '../email/templates'
import { registerHooks } from '../register'

const signedIn: Access = ({ req }) => Boolean(req.user)

/**
 * Refuses a text the domain could not send: an empty field, a placeholder it does not fill, a
 * sign-in body without the code, an invitation not saying when it was sent and for how long.
 * Checked for the locale being saved.
 */
export const checkTemplate: CollectionBeforeValidateHook = ({ data, originalDoc, req }) => {
  const merged = { ...(originalDoc ?? {}), ...(data ?? {}) } as Partial<EmailTemplate>
  const problems = templateProblems(merged)
  if (problems.length > 0) {
    throw new ValidationError({
      collection: 'email-templates',
      errors: problems.map((message) => ({ message, path: 'body' })),
      req,
    })
  }
  return data
}

/**
 * The texts of the e-mails, in French and English, edited by the builders (auth ADR: the
 * sign-in e-mail's template is a CMS entry; E2 to E9 beside it, #371). The domain reads them
 * when it sends; a template cannot be deleted, since the domain needs it.
 */
export const EmailTemplates: CollectionConfig = {
  slug: 'email-templates',
  admin: { useAsTitle: 'key' },
  access: {
    read: signedIn,
    create: signedIn,
    update: signedIn,
    delete: () => false,
  },
  hooks: { beforeValidate: [checkTemplate], ...registerHooks({ withValues: true }) },
  fields: [
    {
      name: 'key',
      type: 'select',
      required: true,
      unique: true,
      options: EMAIL_TEMPLATE_KEYS.map((key) => ({ label: key, value: key })),
    },
    { name: 'subject', type: 'text', required: true, localized: true },
    { name: 'body', type: 'textarea', required: true, localized: true },
    { name: 'action', type: 'text', required: true, localized: true },
    { name: 'footer', type: 'textarea', required: true, localized: true },
  ],
}
