import type { CollectionConfig } from 'payload'
import { type Platform, validAppLink } from '../../domain/account/app-links'
import { builder, closed, closedField } from '../access'
import { registerHooks } from '../register'

/** A link the domain reads (`appLinks`): empty, or an `https` address on the platform's store. */
export const linkRule = (value: unknown, platform: unknown): true | string =>
  value === null ||
  value === undefined ||
  value === '' ||
  ((platform === 'ios' ||
    platform === 'android' ||
    platform === 'linkedin' ||
    platform === 'website') &&
    validAppLink(platform as Platform, value))
    ? true
    : platform === 'ios'
      ? 'An https address on testflight.apple.com or apps.apple.com, or empty.'
      : platform === 'linkedin'
        ? 'An https address on linkedin.com, or empty.'
        : platform === 'website'
          ? 'An https address, or empty.'
          : 'An https address on play.google.com, or empty.'

/**
 * The store links of the mobile app (#1107): TestFlight's public link for an iPhone, Google
 * Play's open test for an Android phone. Two entries, `ios` and `android`, written by the
 * migration that made the collection: none is created or deleted here, and a platform is fixed.
 * A builder writes a link, which the investor portal's `/application` follows at the next
 * request; emptied, that platform has no link. Here and not in BO-94: the back office is open to
 * every visitor through the administrator's persona, and its reset empties schema `app` only.
 */
export const AppLinks: CollectionConfig = {
  slug: 'app-links',
  labels: { singular: 'App link', plural: 'App links' },
  admin: {
    useAsTitle: 'platform',
    defaultColumns: ['platform', 'url', 'updatedAt'],
    description:
      'Where /application on the investor portal sends a phone: TestFlight’s public link for an iPhone, the Google Play open test for an Android phone. The app card offers it once one is set.',
  },
  access: { read: builder, create: closed, update: builder, delete: closed },
  // A changed link is in the register (#152).
  hooks: registerHooks({ withValues: true }),
  fields: [
    {
      name: 'platform',
      type: 'select',
      options: [
        { label: 'iPhone (TestFlight)', value: 'ios' },
        { label: 'Android (Google Play)', value: 'android' },
        { label: 'Builder’s LinkedIn page (signature)', value: 'linkedin' },
        { label: 'Builder’s personal website (signature)', value: 'website' },
      ],
      required: true,
      unique: true,
      index: true,
      access: { update: closedField },
      admin: { readOnly: true },
    },
    {
      name: 'url',
      type: 'text',
      maxLength: 500,
      validate: (value: unknown, { siblingData }: { siblingData: { platform?: unknown } }) =>
        linkRule(value, siblingData?.platform),
      admin: {
        description:
          'iPhone: https://testflight.apple.com/join/… (App Store Connect, TestFlight, the external group’s public link). Android: https://play.google.com/apps/testing/app.onevest.demo or the app’s store page. Empty: no link for this platform. LinkedIn and personal website: the builder’s signature (« Construit par »), shown in the footer of every page and in the home’s presentation; a link left empty is not shown.',
      },
    },
  ],
}
