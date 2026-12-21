import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  transpilePackages: ['@1vest/i18n', '@1vest/places', '@1vest/portal', '@1vest/ui'],
  turbopack: { root: path.resolve(dirname, '../..') },
}

export default nextConfig
