import { ShellSignedIn } from '@1vest/portal/native/mount'
import { JourneyLayout } from '@1vest/portal/server'
import type { ReactNode } from 'react'
import { relayDevice } from '@/lib/face-id-actions'

/** The journey's end (D1 INV-55): the same frame, « Revenir à l'accueil » in place of « Quitter ». */
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <JourneyLayout audience="investor" ended>
      <ShellSignedIn onDevice={relayDevice} />
      {children}
    </JourneyLayout>
  )
}
