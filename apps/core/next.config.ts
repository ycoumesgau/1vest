import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  transpilePackages: ['@1vest/i18n'],
  // Loaded from node_modules as the tests load them, not rebuilt into the route's bundle.
  serverExternalPackages: ['pdf-lib', '@pdf-lib/fontkit', 'nodemailer'],
  turbopack: { root: path.resolve(dirname, '../..') },
  // BO-93 « Documentation de l'API » reads the route files themselves (`domain/api-docs`).
  // Its date: the build's, inlined, so that every instance of a release says the same.
  env: { API_DESCRIBED_AT: new Date().toISOString() },
  // Its key is a glob, whose brackets are escaped: unescaped, `[audience]` is a class and traces nothing.
  outputFileTracingIncludes: {
    '/v1/\\[audience\\]/api-description': ['./src/app/v1/**/route.ts'],
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
