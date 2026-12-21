'use client'

import { useEffect } from 'react'

/** How close to the conversation's end the reader must be for the page to follow a new message. */
const NEAR = 48

/** The page's one scroller with the tab bar: the body in a phone's browser, the document in the app. */
export const pageScroller = (doc: Document): HTMLElement => {
  const body = doc.body
  if (doc.defaultView?.getComputedStyle(body).overflowY === 'auto') return body
  return (doc.scrollingElement as HTMLElement | null) ?? doc.documentElement
}

/**
 * The bottom of what the person sees of the page: the body's own bottom when it scrolls (it ends
 * above the flat bar), else the window's, above the app's floating bar (`--iv-sticky-bottom`).
 */
export const visibleBottom = (doc: Document): number => {
  const view = doc.defaultView
  if (!view) return 0
  const scroller = pageScroller(doc)
  if (scroller === doc.body) return scroller.getBoundingClientRect().bottom
  const bar = Number.parseFloat(
    view.getComputedStyle(doc.documentElement).getPropertyValue('--iv-sticky-bottom'),
  )
  return view.innerHeight - (Number.isFinite(bar) ? bar : 0)
}

/** Whether the conversation's end (its field) is in view, or nearly. */
export const nearEnd = (chatBottom: number, seenBottom: number) => chatBottom - seenBottom < NEAR

/**
 * The conversation's follow when the page scrolls it (#483, #545). On a phone, the log is no
 * scroller of its own (INV-90, PAR-70 and BO-47's CSS): the kit's log follows its own scroll and
 * so no longer moves. The page then keeps the conversation's end (its field, not the page's footer) in view
 * when a message comes or an answer grows, while the person is there; a message she sends brings
 * her back to it, and an opened conversation shows it. A new conversation stays where it starts.
 * With a log that scrolls itself (a wider window), it does nothing: the kit follows.
 */
export function ChatFollow() {
  useEffect(() => {
    const doc = document
    const view = doc.defaultView
    if (!view) return
    const chat = () => doc.querySelector<HTMLElement>('.asst-chat > .iv-chat')
    const log = () => doc.querySelector<HTMLElement>('.asst-chat .iv-chat__log')
    const flat = (el: HTMLElement) => view.getComputedStyle(el).overflowY === 'visible'
    const users = (el: HTMLElement) => el.querySelectorAll('.iv-bubble--user').length
    const toEnd = () => chat()?.scrollIntoView?.({ block: 'end' })
    const atEnd = () => {
      const el = chat()
      return !!el && nearEnd(el.getBoundingClientRect().bottom, visibleBottom(doc))
    }
    const first = log()
    let sent = first ? users(first) : 0
    // The first message tells a conversation from another: opening one from the list replaces it.
    let head = first?.firstElementChild ?? null
    let following = false
    if (first && sent > 0 && flat(first)) {
      toEnd()
      following = true
    }
    const onScroll = () => {
      following = atEnd()
    }
    const observer = new MutationObserver(() => {
      const el = log()
      if (!el || !flat(el)) return
      const now = users(el)
      const top = el.firstElementChild
      if (top !== head) following = now > 0
      else if (now > sent) following = true
      head = top
      sent = now
      if (following) toEnd()
    })
    // The conversation's column alone: a toast or a sheet elsewhere moves nothing.
    observer.observe(doc.querySelector('.asst-chat') ?? doc.body, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    // The body's scroll does not bubble: it is caught on its way down.
    view.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => {
      observer.disconnect()
      view.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [])
  return null
}
