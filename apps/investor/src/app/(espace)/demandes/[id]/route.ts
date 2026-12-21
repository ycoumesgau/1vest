import { redirect } from 'next/navigation'
import { api, holderId } from '@/lib/core'
import { askPage } from '@/lib/file-asks'

/**
 * A request named alone (a notification of `core`, `/requests/{id}`): its subscription's answer
 * screen (INV-56), else its file's when that file is the holder's the session acts for (#934),
 * else the profile, else the home when the session may not read it.
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const request = await api.request(id)
  if (request?.subscriptionId) redirect(`/souscriptions/${request.subscriptionId}/demandes/${id}`)
  if (request?.investorFileId) {
    // A request on her file, addressed to her: its answer page (D1 suite v11 `DossierDemande`,
    // #934). Another holder's file (an entity she acts for), or a request to her adviser or to
    // another member: the profile, as before.
    const [holder, me] = await Promise.all([holderId(), api.me()])
    const file = holder ? await api.file(holder) : null
    if (
      file?.id === request.investorFileId &&
      request.addresseeRole === 'investor' &&
      request.addresseeUserId === me?.user.id
    )
      redirect(askPage(id))
  }
  redirect(request ? '/profil' : '/')
}
