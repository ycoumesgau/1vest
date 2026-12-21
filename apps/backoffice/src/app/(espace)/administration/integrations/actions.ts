'use server'

import { PATHS } from '@1vest/portal/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { outcome, withParam } from '../../../../lib/answers'
import { write } from '../../../../lib/core'

const PAGE = '/administration/integrations'

/**
 * BO-93 « Resynchroniser » on the Salesforce line: `core` marks the request, which Salesforce's
 * next read answers (`integrations/salesforce/resync`, the administrator's, under its daily cap).
 * The page then lists the request among the last exchanges; a refusal says why above the page.
 */
export async function resyncSalesforce() {
  const answer = await write('integrations/salesforce/resync')
  if (answer.status === 401) redirect(PATHS.signIn)
  const code = outcome(answer.status, answer.body)
  revalidatePath(PAGE)
  redirect(code ? withParam(PAGE, 'erreur', code) : withParam(PAGE, 'fait', 'resync'))
}

const LINKS = ['screening', 'register', 'push'] as const

/**
 * BO-93 « Resynchroniser » on the screening, the register or push: `core` asks the link now
 * (`integrations/{link}/resync`). The page says what was done, or the line « Refusée ».
 */
export async function resyncLink(form: FormData) {
  const link = String(form.get('link') ?? '')
  if (!(LINKS as readonly string[]).includes(link)) redirect(PAGE)
  const answer = await write(`integrations/${link}/resync`)
  if (answer.status === 401) redirect(PATHS.signIn)
  const code = outcome(answer.status, answer.body)
  revalidatePath(PAGE)
  const body = answer.body as { n?: unknown; left?: unknown } | null
  const n = Number(body?.n ?? 0)
  const left = Number(body?.left ?? 0)
  const back = withParam(PAGE, 'lien', link)
  const done = withParam(withParam(back, 'fait', 'resync'), 'n', String(n))
  redirect(
    code
      ? withParam(back, 'erreur', code)
      : left > 0
        ? withParam(done, 'reste', String(left))
        : done,
  )
}
