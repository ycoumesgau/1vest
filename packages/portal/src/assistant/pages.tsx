'use client'

import { type Locale, t } from '@1vest/i18n'
import {
  BottomSheet,
  Button,
  type ConversationGroup,
  ConversationList,
  fill,
  formatDate,
  Icon,
} from '@1vest/ui'
import NextLink from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useLayoutEffect, useState } from 'react'
import { AssistantChat, useViews, viewActionsOf } from './chat'
import { type Conversation, useAssistant } from './provider'
import { Split } from './split'
import { GeneratedView } from './view'

/**
 * The assistant's pages (#436): INV-90 (D1 v236 `AssistantAccueil`, `Assistant`, `MAssistant`),
 * PAR-70 (D2 v156 `PAR-70`, `PAR-70-conversations`) and the back office's copilot, BO-47 (D3 v148
 * `BO-47-copilote`), with D0 v103's ChatPanel and ConversationList. The layout is each portal's
 * sheet (`assistante.css`, `copilote.css` beside the page).
 */

const time = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(iso))

const parisDay = (date: Date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date)

const titleOf = (c: Conversation, locale: Locale) =>
  c.title ??
  fill(t('assistant.history.untitled', locale), { date: formatDate(c.createdAt, locale) })

/** Opens the conversation the address names (« Vos conversations », a link), once; reads the list. */
function useOpenFromAddress(openId: string | undefined) {
  const { open, refresh } = useAssistant()
  useEffect(() => {
    void refresh()
    if (openId) void open(openId)
  }, [openId, open, refresh])
}

/** Whether the window is a phone's (INV-90 at 390 px, D1 `MAssistant`: the chat full screen). */
function usePhone() {
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 839px)')
    const update = () => setPhone(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return phone
}

/** The hour or the date of a conversation's row, by its day's group (D0 v103 ConversationList). */
function whenOf(c: Conversation, group: Group, locale: Locale) {
  const date = formatDate(c.lastAt, locale)
  const when =
    group === 'today' || group === 'yesterday'
      ? time(c.lastAt, locale)
      : group === 'week'
        ? date.slice(0, 5)
        : date
  return c.channel === 'video' ? fill(t('assistant.history.video', locale), { when }) : when
}

/** The person's conversations by day, as ConversationList draws them; an empty day is left out. */
export function groupsOf(
  list: Conversation[],
  base: string,
  locale: Locale,
  now: Date = new Date(),
): ConversationGroup[] {
  return (['today', 'yesterday', 'week', 'earlier'] as const)
    .map((g) => ({
      heading: t(HEADINGS[g], locale),
      rows: list
        .filter((c) => groupOf(c.lastAt, now) === g)
        .map((c) => ({
          id: c.id,
          title: titleOf(c, locale),
          when: whenOf(c, g, locale),
          href: `${base}?conversation=${c.id}`,
        })),
    }))
    .filter((group) => group.rows.length > 0)
}

/**
 * « Vos conversations » (D0 v103 ConversationList): « Conversations » in the back office, beside
 * the conversation; « Vos conversations » for the investor and the adviser, under the view, and
 * `bare` in the phone's sheet. « Nouvelle » opens the assistant's welcome; a delete asks first.
 */
function Conversations({ bare }: { bare?: boolean }) {
  const a = useAssistant()
  const router = useRouter()
  const office = a.audience === 'backoffice'
  return (
    <ConversationList
      title={t(office ? 'assistant.copilot.conversations' : 'assistant.history.title', a.locale)}
      groups={groupsOf(a.conversations ?? [], a.base, a.locale)}
      current={a.conversationId}
      onNew={() => {
        a.startNew()
        router.push(a.base)
      }}
      searchable
      onDelete={async (row) => {
        const open = row.id === a.conversationId
        const ok = await a.remove(row.id)
        // The address no longer names a deleted conversation; the phone's sheet stays open for
        // its toast, since it closes only when the address opens a conversation.
        if (ok && open) router.replace(a.base)
        return ok
      }}
      note={t(office ? 'assistant.copilot.note' : 'assistant.history.note', a.locale)}
      bare={bare}
      linkAs={NextLink}
      locale={a.locale}
    />
  )
}

/** « Vos conversations » on a phone (D0 v103): the list in a full BottomSheet. */
function ConversationsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const a = useAssistant()
  const router = useRouter()
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      size="full"
      title={t('assistant.history.title', a.locale)}
      footer={
        <Button
          block
          icon="add"
          onClick={() => {
            onClose()
            a.startNew()
            router.push(a.base)
          }}
        >
          {t('ui.convs.new.long', a.locale)}
        </Button>
      }
      locale={a.locale}
    >
      <Conversations bare />
    </BottomSheet>
  )
}

/** Kept for the tab, by conversation: a view closed during the call stays closed in writing. */
export const CLOSED_KEY = 'iv-view-closed:'

/** The latest view of the conversation until its close: a page decides its layout by it. */
export function useShownView() {
  const { conversationId } = useAssistant()
  const views = useViews()
  const [closed, setClosed] = useState<string | null>(null)
  useLayoutEffect(() => {
    let kept: string | null = null
    try {
      if (conversationId) kept = window.sessionStorage.getItem(CLOSED_KEY + conversationId)
    } catch {
      // A private window keeps nothing: the latest view shows.
    }
    setClosed(kept)
  }, [conversationId])
  const latest = views.at(-1)
  const shown = latest && latest.view.id !== closed ? latest : null
  return {
    shown,
    close: () => {
      if (!latest) return
      setClosed(latest.view.id)
      try {
        if (conversationId)
          window.sessionStorage.setItem(CLOSED_KEY + conversationId, latest.view.id)
      } catch {
        // A private window keeps nothing: the view shows again on the next page.
      }
    },
  }
}

/** The latest view of the conversation, until its close (INV-90, and INV-91 beside the call). */
export function LatestView({ view }: { view?: ReturnType<typeof useShownView> }) {
  const a = useAssistant()
  const own = useShownView()
  const { shown, close } = view ?? own
  if (!shown) return null
  return (
    <GeneratedView
      view={shown.view}
      sources={shown.sources}
      audience={a.audience}
      {...viewActionsOf(a, shown.view, a.status !== 'answering')}
      // PAR-70 draws its view without a close (D2 `PAR-70`).
      onClose={a.audience === 'partner' ? undefined : close}
      locale={a.locale}
    />
  )
}

/**
 * INV-90 and PAR-70: the chat on the start side; the generated view and « Vos conversations »
 * (D0 v103 ConversationList, D2 v156 `PAR-70-conversations`) on the end side. Under 840 px (INV-90
 * at 390 px), one column (D0 v103): the investor's chat full screen; the views in the thread,
 * « Vos conversations » in the head, which opens the list in a sheet.
 */
export function AssistantPage({ openId }: { openId?: string }) {
  const a = useAssistant()
  const investor = a.audience === 'investor'
  const phone = usePhone()
  const [sheet, setSheet] = useState(false)
  useOpenFromAddress(openId)
  const view = useShownView()
  // The partner's page (PAR-70) keeps its drawn columns; the investor's desktop, the handle,
  // when the page is wide enough for both (`Split`).
  const split = investor && !phone && view.shown !== null
  const chat = (
    <AssistantChat
      fullScreen={investor && phone}
      views={phone}
      onHistory={phone ? () => setSheet(true) : undefined}
    />
  )
  // A conversation the address opens (a row of the sheet's list) closes the sheet; a delete in
  // it, which empties the address, does not, so that its toast and its focus stay.
  useEffect(() => {
    if (openId) setSheet(false)
  }, [openId])
  return (
    <div className={`asst-page asst-page--${a.audience}`}>
      {a.audience === 'partner' && (
        <p className="iv-t-body iv-muted asst-intro">{t('assistant.partner.intro', a.locale)}</p>
      )}
      {/* D1 (suite) v24 `AssistantPoignee`: a view shows, the handle between them, 50/50 at
          first, « Vos conversations » under both, full width; else the chat and its side. */}
      <Split
        on={split}
        className="asst-split"
        off="asst-cols"
        conversation={<div className="asst-chat">{chat}</div>}
        view={(beside) =>
          beside ? (
            <LatestView view={view} />
          ) : phone ? null : (
            <div className="asst-side">
              <LatestView view={view} />
              <Conversations />
            </div>
          )
        }
        below={<Conversations />}
      />
      {phone && <ConversationsSheet open={sheet} onClose={() => setSheet(false)} />}
      {a.audience === 'partner' && (
        <p className="iv-t-footnote iv-muted asst-limits">
          <Icon name="lock" />
          {t('assistant.partner.limits', a.locale)}
        </p>
      )}
    </div>
  )
}

type Group = 'today' | 'yesterday' | 'week' | 'earlier'

/** Which heading of the copilot's list a conversation goes under (D3 BO-47-copilote). */
export function groupOf(lastAt: string, now: Date = new Date()): Group {
  const day = parisDay(new Date(lastAt))
  const today = parisDay(now)
  if (day === today) return 'today'
  const yesterday = parisDay(new Date(now.getTime() - 86_400_000))
  if (day === yesterday) return 'yesterday'
  return now.getTime() - new Date(lastAt).getTime() < 7 * 86_400_000 ? 'week' : 'earlier'
}

const HEADINGS = {
  today: 'assistant.copilot.today',
  yesterday: 'assistant.copilot.yesterday',
  week: 'assistant.copilot.week',
  earlier: 'assistant.copilot.earlier',
} as const

/**
 * BO-47 « Copilote » (D3 v148 `BO-47-copilote`, `BO-47-vue`, `BO-47-conversations-etats`, every
 * profile; D0 v103): ConversationList beside the conversation, whose generated views sit in the
 * thread after their answer. No video in the back office.
 */
export function CopilotPage({ openId }: { openId?: string }) {
  useOpenFromAddress(openId)
  return (
    <div className="asst-copilot">
      <Conversations />
      <div className="asst-chat asst-chat--copilot">
        <AssistantChat views />
      </div>
    </div>
  )
}
