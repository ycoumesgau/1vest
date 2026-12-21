import { ShellSignedIn } from '@1vest/portal/native/mount'
import { SpaceLayout } from '@1vest/portal/server'
import type { ReactNode } from 'react'
import { GroupEnded } from '@/components/group-ended'
import { groupScope } from '@/components/group-scope'
import { LexiconProvider } from '@/components/lexicon'
import { TabBarLift } from '@/components/tab-bar-lift'
import { api } from '@/lib/core'
import { relayDevice } from '@/lib/face-id-actions'
import { endedAccess } from '@/lib/group'
import { sayer } from '@/lib/text'

/**
 * The signed-in pages: the session, else the sign-in page; then the shell and its menu, and the
 * lexicon that a marked term opens (D1 section 6.38); the phone's tab bar's height (#482); in the
 * institutional mode, the perimeter under the menu's logo (D1 v261); for a person whose access to
 * a client group ended and who holds no other, that state on every page, with no navigation (D1
 * v257 `GroupeSansEntite`, v260 `GroupeSansEntiteRetrait`).
 */
export default async function Layout({ children }: { children: ReactNode }) {
  const x = await sayer()
  const [entries, scope, ended] = await Promise.all([
    api.glossary(x.l),
    groupScope(x),
    endedAccess(),
  ])
  return (
    <SpaceLayout
      audience="investor"
      scope={scope ?? undefined}
      bare={
        ended ? (
          <>
            <ShellSignedIn onDevice={relayDevice} />
            <GroupEnded ended={ended} x={x} />
          </>
        ) : undefined
      }
    >
      <ShellSignedIn onDevice={relayDevice} />
      <TabBarLift />
      <LexiconProvider entries={entries} intro={x.say('inv.lexicon.intro')} locale={x.l}>
        {children}
      </LexiconProvider>
    </SpaceLayout>
  )
}
