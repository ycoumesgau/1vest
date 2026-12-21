import { redirect } from 'next/navigation'
import { EntityFileView } from '@/app/(tunnel)/engagement/[id]/dossier/view'
import { entityFrame, entryOf } from '@/lib/dossier-frame'
import { sayer } from '@/lib/text'
import { readEntityFile } from '@/lib/tunnel'

type Props = {
  params: Promise<{ holderId: string }>
  searchParams: Promise<{
    section?: string | string[]
    retour?: string | string[]
    envoye?: string | string[]
  }>
}

/**
 * INV-61 « Dossier de l'entité » outside any order, as INV-71 « Entités » opens it (#1176): the
 * entity's own file, read and written by its holder (`holders/{holderId}/entity-file`), with the
 * rights `core` checks per request. `?section=` leads to a section's page (`next`: the one to
 * correct, else the first with something left), carrying `?retour=mise-a-jour`. `?envoye=`: the
 * section a page just sent, named in a toast (D1 (suite) v61 3 c).
 */
export default async function Page({ params, searchParams }: Props) {
  const [{ holderId }, query] = await Promise.all([params, searchParams])
  const frame = await entityFrame(holderId, await sayer())
  if (query.section !== undefined) {
    const to = entryOf(
      frame.dossier,
      query,
      query.section === 'next' ? await readEntityFile(frame.key) : null,
    )
    if (to) redirect(to)
  }
  return EntityFileView({ frame, sent: query.envoye })
}
