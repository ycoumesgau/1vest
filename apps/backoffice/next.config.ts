import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const dirname = path.dirname(fileURLToPath(import.meta.url))

const nextConfig: NextConfig = {
  // The repository's contract for agents is its root AGENTS.md: `next dev` writes no other.
  agentRules: false,
  transpilePackages: ['@1vest/i18n', '@1vest/portal', '@1vest/ui'],
  turbopack: { root: path.resolve(dirname, '../..') },
  async redirects() {
    return [
      // A notice's target is `core`'s path of its object (a TASK notice, issue #182): the back
      // office's page of that object.
      { source: '/subscriptions/:id', destination: '/souscriptions/:id', permanent: false },
      { source: '/files/:id', destination: '/conformite/dossiers/:id', permanent: false },
    ]
  },
}

export default nextConfig
