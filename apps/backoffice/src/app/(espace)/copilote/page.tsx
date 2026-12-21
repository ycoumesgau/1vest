import { ChatFollow, CopilotPage } from '@1vest/portal/assistant'
import './copilote.css'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * BO-47 « Copilote » (D3 v145 `BO-47-copilote`), BO-95: the conversation with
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
      <CopilotPage openId={id} />
      <ChatFollow />
    </>
  )
}
