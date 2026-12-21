'use client'

import { Button } from '@1vest/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

/**
 * D2 v214 state 1: the open message is marked read for the reader once it is on screen. At
 * 390 px the list alone shows until a line is opened (state 9): a message the CSS hides is not
 * read, so its mark stays. Once core has marked it, the page is read again at `then`, which says
 * « Lu à l'instant »; a mark refused leaves it « Nouveau ». Keyed by message by its caller.
 */
export function MarkRead({ read, then }: { read: () => Promise<boolean>; then: string }) {
  const here = useRef<HTMLSpanElement>(null)
  const router = useRouter()
  const done = useRef(false)
  useEffect(() => {
    if (done.current || !here.current || here.current.offsetParent === null) return
    done.current = true
    void read().then((marked) => {
      if (marked) router.replace(then)
    })
  }, [read, router, then])
  return <span ref={here} className="par-msgs__mark" aria-hidden="true" />
}

/** « Copier l'e-mail » (D2 v214 state 1): the address in the clipboard, said for a reader. */
export function CopyEmail({
  email,
  label,
  said: named,
  copied,
}: {
  email: string
  label: string
  /** Its accessible name: « Copier l'e-mail de Camille Vasseur ». */
  said: string
  copied: string
}) {
  const [said, setSaid] = useState('')
  return (
    <>
      <Button
        variant="tertiary"
        size="sm"
        icon="copy"
        aria-label={named}
        onClick={() => {
          void navigator.clipboard?.writeText(email).then(
            () => setSaid(copied),
            () => setSaid(''),
          )
        }}
      >
        {label}
      </Button>
      <span className="iv-sr" role="status">
        {said}
      </span>
    </>
  )
}
