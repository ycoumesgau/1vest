import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'
import { AppLinks } from './cms/collections/AppLinks'
import { Builders } from './cms/collections/Builders'
import { DemoCaps } from './cms/collections/DemoCaps'
import { EmailTemplates } from './cms/collections/EmailTemplates'
import { Glossary } from './cms/collections/Glossary'
import { McpCodes } from './cms/collections/McpCodes'
import { McpConnections } from './cms/collections/McpConnections'
import { McpJournal } from './cms/collections/McpJournal'
import { Texts } from './cms/collections/Texts'
import { cmsPg, cmsPool } from './domain/db/runtime'

const dirname = path.dirname(fileURLToPath(import.meta.url))

// The fallback serves the build only: at server start `CORE_URL` is required (boot.ts).
const serverURL = process.env.CORE_URL ?? 'http://localhost:3000'

export default buildConfig({
  serverURL,
  // Payload accepts its auth cookie only from these origins.
  csrf: [serverURL],
  cors: [],
  admin: {
    user: Builders.slug,
    importMap: { baseDir: path.resolve(dirname) },
    meta: { icons: [{ rel: 'icon', type: 'image/x-icon', url: '/favicon.ico' }] },
    components: {
      views: {
        // The CMS connector's consent screen (`2026-12-06-cms-connector.md`). It requires the
        // builder's session itself.
        mcpConsent: {
          Component: '/mcp/consent/consent-view#McpConsentView',
          path: '/oauth/consent',
        },
      },
    },
  },
  collections: [
    Builders,
    EmailTemplates,
    Glossary,
    Texts,
    DemoCaps,
    AppLinks,
    McpConnections,
    McpCodes,
    McpJournal,
  ],
  editor: lexicalEditor(),
  // Payload throws on an empty secret; `instrumentation.ts` refuses to start before that.
  secret: process.env.PAYLOAD_SECRET ?? '',
  graphQL: { disable: true },
  typescript: { outputFile: path.resolve(dirname, 'cms/payload-types.ts') },
  db: postgresAdapter({
    // Payload owns the `cms` schema only; the domain lives in `app` (docs/adr).
    schemaName: 'cms',
    // The server through the transaction pooler, the build's scripts through the session one.
    pool: cmsPool(process.env),
    // pg's pool with a listener: an idle connection the pooler closes does not end the process.
    pg: cmsPg,
    migrationDir: path.resolve(dirname, 'cms/migrations'),
    push: false,
  }),
  localization: {
    locales: [
      { code: 'fr', label: 'Français' },
      { code: 'en', label: 'English' },
    ],
    defaultLocale: 'fr',
    fallback: true,
  },
})
