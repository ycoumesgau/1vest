import { ShellSignedIn } from '@1vest/portal/native/mount'
import { JourneyLayout } from '@1vest/portal/server'
import type { ReactNode } from 'react'
import { LexiconProvider } from '@/components/lexicon'
import { api } from '@/lib/core'
import { relayDevice } from '@/lib/face-id-actions'
import { sayer } from '@/lib/text'

/**
 * The subscription journey (D1 INV-50 to INV-55): no menu, « Quitter le parcours ». The lexicon
 * a marked term opens returns to the step (« Revenir à ma souscription », D1 INV-52).
 */
export default async function Layout({ children }: { children: ReactNode }) {
  const x = await sayer()
  const entries = await api.glossary(x.l)
  return (
    <JourneyLayout audience="investor">
      <ShellSignedIn onDevice={relayDevice} />
      <LexiconProvider
        entries={entries}
        intro={x.say('inv.lexicon.intro')}
        back={x.say('inv.assist.back')}
        locale={x.l}
      >
        {children}
      </LexiconProvider>
    </JourneyLayout>
  )
}
