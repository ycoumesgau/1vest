/**
 * Universal links (#442, the mobile track's #375): a link of this portal opens the app when it is
 * installed, the portal otherwise. Served without a session and without a redirect, as Apple
 * fetches it. The team and the bundle id are the owner's (1 December 2026); neither is a secret.
 * `/api/` stays in the browser.
 */
export const APPLE_APP_SITE_ASSOCIATION = {
  applinks: {
    details: [
      {
        appIDs: ['S539U5UW57.app.onevest.demo'],
        components: [{ '/': '/api/*', exclude: true }, { '/': '/*' }],
      },
    ],
  },
}

export const dynamic = 'force-static'

export function GET() {
  return Response.json(APPLE_APP_SITE_ASSOCIATION, {
    headers: { 'Cache-Control': 'public, max-age=3600' },
  })
}
