import {
  type Access,
  type CollectionBeforeOperationHook,
  type CollectionConfig,
  Forbidden,
} from 'payload'
import { builderOutsideMcp, isMcpCall } from '../access'
import { registerHooks } from '../register'

/** Set in `req.context` by `core`'s own loader, the only way to create a builder without one. */
export const TRUSTED_LOADER = 'trustedLoader'

/**
 * A builder cannot delete themself, so the last builder cannot remove the last account. A query,
 * not a comparison with `id`: a bulk delete calls this without one.
 */
export const deleteOthers: Access = ({ req }) =>
  req.user && !isMcpCall(req) ? { id: { not_equals: req.user.id } } : false

/**
 * Payload's "create first user" screen lets an anonymous visitor create the first account
 * while the collection is empty. Refuse every anonymous create, except from the loader.
 */
export const refuseAnonymousCreate: CollectionBeforeOperationHook = ({ operation, req }) => {
  if (operation === 'create' && !req.user && req.context?.[TRUSTED_LOADER] !== true) {
    throw new Forbidden(req.t)
  }
}

const accountHooks = registerHooks({ withValues: false })

/**
 * The product team's accounts for the CMS admin. Not the users of the demo: those are
 * domain rows in `core`, reached through the API. A builder never acts in a portal. The CMS
 * connector never reaches an account (`builderOutsideMcp`, `2026-12-06-cms-connector.md`).
 */
export const Builders: CollectionConfig = {
  slug: 'builders',
  admin: { useAsTitle: 'email' },
  auth: {
    cookies: { secure: process.env.NODE_ENV === 'production', sameSite: 'Strict' },
    maxLoginAttempts: 10,
    lockTime: 10 * 60 * 1000,
  },
  access: {
    read: builderOutsideMcp,
    create: builderOutsideMcp,
    update: builderOutsideMcp,
    delete: deleteOthers,
  },
  // An account's changes are in the register (#152), their fields named, never their values.
  hooks: {
    ...accountHooks,
    beforeOperation: [refuseAnonymousCreate, ...accountHooks.beforeOperation],
  },
  fields: [],
}
