'use client'

import { clampShare, RESIZE_EVEN, ResizeHandle } from '@1vest/ui'
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
} from 'react'
import { useAssistant } from './provider'

/** The handle's half width, and the columns' least widths (D0 v142: 360 px and 400 px). */
const HALF = 12
const LEAST_CONVERSATION = 360
const LEAST_VIEW = 400

/** Kept for the tab, by conversation: the share holds from one view to the next, and into writing. */
export const SPLIT_KEY = 'iv-split:'

function read(conversationId: string): number | null {
  try {
    const kept = Number(window.sessionStorage.getItem(SPLIT_KEY + conversationId))
    return Number.isFinite(kept) && kept > 0 && kept < 100 ? kept : null
  } catch {
    return null
  }
}

function keep(conversationId: string, share: number) {
  try {
    window.sessionStorage.setItem(SPLIT_KEY + conversationId, String(share))
  } catch {
    // A private window keeps nothing: the next page starts at 50/50.
  }
}

/**
 * The conversation's share of the width beside a view (D1 (suite) v24 `AssistantPoignee`): 50/50
 * as a conversation starts, then what the person chose, for the whole conversation, written or
 * spoken (« Continuer par écrit » keeps it). A new conversation starts at 50/50 again.
 */
export function useSplitShare(): [number, (share: number) => void] {
  const { conversationId } = useAssistant()
  const [share, setShare] = useState(RESIZE_EVEN)
  // A conversation opens at its kept share, else 50/50, before the first paint: the view does
  // not move from the call to the writing. No view shows before a first answer, on the client.
  useLayoutEffect(() => {
    setShare((conversationId ? read(conversationId) : null) ?? RESIZE_EVEN)
  }, [conversationId])
  const choose = useCallback(
    (next: number) => {
      setShare(next)
      if (conversationId) keep(conversationId, next)
    },
    [conversationId],
  )
  return [share, choose]
}

/** The width of an element, followed as the window changes, from the moment it is drawn. */
export function useWidth() {
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    if (!node) return
    const measure = () => setWidth(node.getBoundingClientRect().width)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [node])
  return [setNode, width] as const
}

/**
 * The conversation and the view side by side, the handle between them (D0 v142 `.iv-split`): on
 * a desktop, only while a view shows (`on`). The bounds keep the conversation at 360 px and the
 * view at 400 px at least; a page too narrow for both keeps its own layout, `off`. Either way the
 * tree stays the same, so that the conversation (its scroll, its dictation, the call's video) is
 * not remounted when a view shows or closes: off, the columns are `display: contents`. `view`
 * and `below` (under both columns, only beside the handle) are told whether the handle shows.
 */
export function Split({
  on,
  conversation,
  view,
  below,
  className,
  off,
}: {
  on: boolean
  conversation: ReactNode
  view: (split: boolean) => ReactNode
  below?: ReactNode
  className?: string
  /** The page's own layout, when the handle does not show. */
  off?: string
}) {
  const { locale } = useAssistant()
  const [share, setShare] = useSplitShare()
  const [ref, width] = useWidth()
  const id = useId()
  const min = width ? ((LEAST_CONVERSATION + HALF) / width) * 100 : 0
  const max = width ? ((width - LEAST_VIEW - HALF) / width) * 100 : 100
  const split = on && min <= max
  const shown = clampShare(share, min, max)
  const column = (side: 'conv' | 'view') =>
    split ? `iv-split__col iv-split__col--${side}` : undefined
  const contents: CSSProperties | undefined = split ? undefined : { display: 'contents' }
  return (
    <>
      <div
        ref={ref}
        className={(split ? ['iv-split', className] : [off]).filter(Boolean).join(' ') || undefined}
        style={split ? ({ '--iv-split': `${shown}%` } as CSSProperties) : undefined}
      >
        <div className={column('conv')} style={contents} id={`${id}c`}>
          {conversation}
        </div>
        {split ? (
          <ResizeHandle
            value={shown}
            min={min}
            max={max}
            onChange={setShare}
            controls={`${id}c ${id}v`}
            locale={locale}
          />
        ) : null}
        <div className={column('view')} style={contents} id={`${id}v`}>
          {view(split)}
        </div>
      </div>
      {split ? below : null}
    </>
  )
}
