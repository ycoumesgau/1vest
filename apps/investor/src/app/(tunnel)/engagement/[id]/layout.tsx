import { ShellSignedIn } from '@1vest/portal/native/mount'
import { JourneyLayout } from '@1vest/portal/server'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { LexiconProvider } from '@/components/lexicon'
import { api } from '@/lib/core'
import { relayDevice } from '@/lib/face-id-actions'
import { sayer } from '@/lib/text'
import { readTunnel } from '@/lib/tunnel'

/**
 * An institutional subscription's tunnel (investor PRD 10, D1 v236 `Vehicule`, v247 to v249): the
 * journey's shell, its head naming the fund, then the fund and the entity once chosen
 * (« 1vest Scale-up Fund IV · Corbélie Participations SAS », the SAS as D1 v269 renamed it). A subscription the session does not
 * read, or a retail order, is none.
 */
export default async function Layout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const tunnel = await readTunnel(id)
  if (!tunnel) notFound()
  const x = await sayer()
  const entries = await api.glossary(x.l)
  const app = tunnel.entity ? `${tunnel.fund.name} · ${tunnel.entity.name}` : tunnel.fund.name
  return (
    <JourneyLayout audience="investor" app={app}>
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
