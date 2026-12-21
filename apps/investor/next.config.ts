import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * `1vest.app` is the demonstration's home page (D0 v101), served by this app on that host alone:
 * `/` and `/en` are the page, the language route, the guide's routes and pages (`/parcours/…`, PRD
 * 50), the privacy policy (`/confidentialite`, the address the stores' forms hold) and the assets
 * answer as they are, and every other address goes to the investor's own host.
 */
const HOME_HOST = { type: 'host' as const, value: 'onevest\\.app' }
const investorUrl = (process.env.INVESTOR_URL ?? 'https://investor.1vest.app').replace(/\/$/, '')
// The host of the home page must never be the destination of its own redirect (a loop).
if (new URL(investorUrl).hostname === '1vest.app')
  throw new Error('INVESTOR_URL cannot be the home page host, 1vest.app')

const nextConfig: NextConfig = {
  transpilePackages: ['@1vest/i18n', '@1vest/places', '@1vest/portal', '@1vest/ui'],
  turbopack: { root: path.resolve(dirname, '../..') },
  // A frame of a page loads the portal or the fund's video player and nothing else: the guard
  // the Android shell cannot hold itself (its web view does not tell a frame's navigation, #481).
  async headers() {
    const frames = "'self' https://player.vimeo.com"
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: `frame-src ${frames}` },
          // The microphone for the portal's own pages only, never a frame (#714): Android's web
          // view grants it to whatever asks once the phone allowed the app.
          { key: 'Permissions-Policy', value: 'microphone=(self)' },
        ],
      },
    ]
  },
  // A notification of `core` names its screen in `core`'s words (`/subscriptions/…`): the
  // portal's French paths answer them.
  async rewrites() {
    return {
      beforeFiles: [
        { source: '/', has: [HOME_HOST], destination: '/demo' },
        { source: '/en', has: [HOME_HOST], destination: '/demo/en' },
      ],
      afterFiles: [],
      fallback: [],
    }
  },
  async redirects() {
    return [
      {
        source:
          '/:path((?!_next/|auth/langue$|en$|favicon\\.ico$|robots\\.txt$|confidentialite$|parcours/).+)',
        has: [HOME_HOST],
        destination: `${investorUrl}/:path`,
        permanent: false,
      },
      { source: '/subscriptions/:id', destination: '/souscriptions/:id', permanent: false },
      // N1 of « Envoyer pour confirmation » (#183): the step where the client confirms.
      {
        source: '/subscriptions/:id/declarations',
        destination: '/souscrire/:id/declarations',
        permanent: false,
      },
      { source: '/requests/:id', destination: '/demandes/:id', permanent: false },
    ]
  },
}

export default nextConfig
