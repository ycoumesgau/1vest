import { AssistantPage, ChatFollow } from '@1vest/portal/assistant'
import './assistante.css'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * PAR-70 « Assistante » (D2 v153 `PAR-70`, `PAR-70-etats`): the conversation with
 * Claire held by the shell (#436); `?conversation=<id>` opens one of the person's own.
 */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ conversation?: string | string[] }>
}) {
  const asked = (await searchParams).conversation
  const id = typeof asked === 'string' && UUID.test(asked) ? asked : undefined
  return (
    <>
      <AssistantPage openId={id} />
      <ChatFollow />
    </>
  )
}
