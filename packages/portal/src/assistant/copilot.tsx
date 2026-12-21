'use client'

import { type MessageKey, t } from '@1vest/i18n'
import {
  Button,
  ButtonLink,
  type ChatMessage,
  ChatPanel,
  fill,
  Icon,
  Proposal,
  type WithLocale,
} from '@1vest/ui'
import NextLink from 'next/link'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { AssistantCap, useThread } from './chat'
import { useChatDictation } from './dictation'
import { type Draft, draftHref, draftsOf } from './drafts'
import { CLAIRE_PHOTO } from './portrait'
import { AssistantProvider, useAssistant, useAssistantMaybe } from './provider'

/**
 * BO-46, the copilot inside a file's review (D3 v145 « BO-41 et BO-46 · Copilote conformité
 * ouvert », v149 `BO-46-copilote-etats`, v150): a conversation of its own, held for the file (`core`
 * keeps `{ file }` as its context, the copilot's tools' default subject), docked beside the review,
 * no video. Its role line and suggestions are the office's: compliance's three, or the middle
 * office's two, without « Rédige une demande » (a request on a file is compliance's, v150).
 *
 * A draft request the copilot wrote sits in the thread right after the answer that wrote it (v149,
 * v150), with « Ouvrir dans une demande » (BO-24, the draft named) and « Écarter ». Both are the
 * person's, and `core` logs them. Dismissed, the card leaves a line in its place that stays in the
 * conversation; refused by `core`, the card stays with both buttons and says so; taken up in BO-24,
 * it is no longer offered.
 */

/** A draft's status as `core` holds it. */
export type DraftStatus = 'proposed' | 'accepted' | 'rejected'

/** What `core` answered a choice: done, the draft already decided elsewhere, or refused. */
export type DraftOutcome = 'done' | 'decided' | 'failed'

export type DraftActions = {
  /** « Écarter »: `core` logs the dismissal. */
  dismiss: (id: string) => Promise<DraftOutcome>
  /** These drafts' statuses; a draft `core` does not find is left out, and is not offered. */
  states: (ids: string[]) => Promise<Record<string, DraftStatus>>
}

/** Whose copilot: its role line and its suggestions (v150, 2). */
export type CopilotOffice = 'compliance' | 'middle_office'

const SUGGESTIONS: Record<CopilotOffice, MessageKey[]> = {
  compliance: [1, 2, 3].map((i) => `assistant.suggest.copilot.${i}` as MessageKey),
  middle_office: [1, 2].map((i) => `assistant.suggest.copilot.${i}` as MessageKey),
}

export function CopilotPanel({
  fileId,
  onClose,
  drafts,
  office = 'compliance',
}: {
  fileId: string
  /** « Fermer le copilote »: back to the review without the panel. */
  onClose: () => void
  drafts: DraftActions
  office?: CopilotOffice
}) {
  const shell = useAssistantMaybe()
  const context = useMemo(() => ({ file: fileId }), [fileId])
  if (!shell) return null
  return (
    // One conversation per file: a new file mounts a new provider, never the last file's thread.
    <AssistantProvider
      key={fileId}
      audience="backoffice"
      locale={shell.locale}
      name={shell.firstName}
      context={context}
      keepAs={`iv-copilot:${fileId}`}
    >
      <Panel onClose={onClose} drafts={drafts} office={office} />
    </AssistantProvider>
  )
}

function Panel({
  onClose,
  drafts,
  office,
}: {
  onClose: () => void
  drafts: DraftActions
  office: CopilotOffice
}) {
  const a = useAssistant()
  const thread = useThread()
  const voice = useChatDictation(a.input, a.setInput)
  // D0 v105 draws one draft per answer, which the prompt asks; a turn may still write more
  // (each a proposal `core` logs), and every one keeps its two ways out.
  const byAnswer = useMemo(() => {
    const out = new Map<string, Draft[]>()
    for (const m of a.messages) {
      if (m.role !== 'assistant') continue
      const found = draftsOf(m.parts)
      if (found.length > 0) out.set(m.id, found)
    }
    return out
  }, [a.messages])
  const states = useDraftStates(
    [...byAnswer.values()].flat().map((d) => d.id),
    drafts,
  )
  const messages = useMemo(
    () =>
      thread.flatMap((m): ChatMessage[] => {
        const found = byAnswer.get(m.id)
        if (!found || 'typing' in m) return [m]
        return [
          m,
          ...found.map(
            (d): ChatMessage => ({
              id: `${m.id}:draft:${d.id}`,
              from: 'view',
              view: <ThreadDraft draft={d} states={states} locale={a.locale} />,
            }),
          ),
        ]
      }),
    [thread, byAnswer, states, a.locale],
  )
  return (
    <div className="bo-copilot">
      {a.status === 'capped' && <AssistantCap locale={a.locale} onDismiss={a.dismissCap} />}
      <ChatPanel
        messages={messages}
        suggestions={
          a.status === 'answering' ? undefined : SUGGESTIONS[office].map((k) => t(k, a.locale))
        }
        onSuggest={(text) => void a.send(text)}
        input={{ value: a.input, onChange: a.setInput, dictated: voice.dictated }}
        onSend={() => void a.send()}
        onDictate={voice.onDictate}
        dictation={voice.dictation}
        micRefused={voice.micRefused}
        onClose={onClose}
        answering={a.status === 'answering'}
        photo={CLAIRE_PHOTO}
        role={{
          line: t(`assistant.copilot.role.${office}` as MessageKey, a.locale),
          region: t(`assistant.copilot.role.${office}.region` as MessageKey, a.locale),
        }}
        docked
        locale={a.locale}
      />
    </div>
  )
}

/** What the panel knows of each draft: `core`'s status, a choice on its way, a refusal. */
type DraftStates = {
  status: (id: string) => DraftStatus | 'failed' | null
  busy: (id: string) => boolean
  dismiss: (id: string) => Promise<void>
}

function useDraftStates(ids: string[], actions: DraftActions): DraftStates {
  const [known, setKnown] = useState<Record<string, DraftStatus | 'failed'>>({})
  const [pending, setPending] = useState<Record<string, true>>({})
  const running = useRef(new Set<string>())
  const key = ids.join(',')
  // After a reload, a draft decided before is shown as it was left.
  useEffect(() => {
    if (!key) return
    let live = true
    void actions
      .states(key.split(','))
      .then((found) => {
        if (live) setKnown((k) => ({ ...found, ...k }))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [key, actions])
  return useMemo(
    () => ({
      status: (id) => known[id] ?? null,
      busy: (id) => Boolean(pending[id]),
      dismiss: async (id) => {
        // One call at a time: a second click never turns a dismissal into a refusal.
        if (running.current.has(id)) return
        running.current.add(id)
        setPending((p) => ({ ...p, [id]: true }))
        const outcome = await actions.dismiss(id).catch((): DraftOutcome => 'failed')
        // Decided elsewhere (BO-24, another tab): shown as `core` holds it now (D3 v149, 6).
        const now =
          outcome === 'decided'
            ? ((await actions
                .states([id])
                .then((found) => found[id])
                .catch(() => undefined)) ?? 'failed')
            : outcome === 'done'
              ? 'rejected'
              : 'failed'
        setKnown((k) =>
          // A draft already dismissed or taken up stays so.
          k[id] === 'rejected' || k[id] === 'accepted' ? k : { ...k, [id]: now },
        )
        running.current.delete(id)
        setPending(({ [id]: _, ...rest }) => rest)
      },
    }),
    [known, pending, actions],
  )
}

/** A draft in the thread, as its status has it (D3 v149, 4 and 6). */
function ThreadDraft({
  draft,
  states,
  locale,
}: {
  draft: Draft
  states: DraftStates
  locale: WithLocale['locale']
}) {
  const dismissedHere = useRef(false)
  const status = states.status(draft.id)
  // Offered only once `core` says it still is: a draft it did not report (not read yet, older than
  // those asked, no longer the author's to read, or the read failed) is not offered. Taken up in
  // BO-24, the draft is no longer offered either (D3 v145); v149 draws no line for it.
  if (status === null || status === 'accepted') return null
  if (status === 'rejected')
    return (
      <DraftDone focus={dismissedHere.current}>
        {fill(t('assistant.copilot.draft.dismissed', locale), { summary: draft.summary })}
      </DraftDone>
    )
  return (
    <Proposal
      title={t('assistant.copilot.draft.title', locale)}
      error={status === 'failed' ? t('assistant.copilot.draft.failed', locale) : null}
      source={t('assistant.copilot.draft.note', locale)}
      actions={
        <>
          <ButtonLink as={NextLink} variant="secondary" size="sm" href={draftHref(draft)}>
            {t('assistant.copilot.draft.open', locale)}
          </ButtonLink>
          <Button
            variant="tertiary"
            size="sm"
            busy={states.busy(draft.id)}
            onClick={() => {
              dismissedHere.current = true
              void states.dismiss(draft.id)
            }}
          >
            {t('assistant.copilot.draft.dismiss', locale)}
          </Button>
        </>
      }
      locale={locale}
    >
      {draft.summary}
    </Proposal>
  )
}

/**
 * The line a dismissed draft leaves in its place (D3 v149, 4: `.bo-propdone`). With `focus`, it
 * takes the focus of the « Écarter » it replaces, which leaves the page, and is read out.
 */
export function DraftDone({ children, focus = false }: { children: ReactNode; focus?: boolean }) {
  const line = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (focus) line.current?.focus()
  }, [focus])
  return (
    <p className="bo-propdone" ref={line} tabIndex={-1}>
      <Icon name="close" size="sm" />
      <span>{children}</span>
    </p>
  )
}
