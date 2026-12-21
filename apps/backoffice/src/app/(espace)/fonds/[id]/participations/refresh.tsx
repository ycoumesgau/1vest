'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** Whether a field of the form holds something else than the page gave it. */
function edited(form: HTMLFormElement) {
  for (const el of Array.from(form.elements)) {
    if (el instanceof HTMLInputElement) {
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.checked !== el.defaultChecked) return true
      } else if (el.type !== 'hidden' && el.value !== el.defaultValue) return true
    } else if (el instanceof HTMLTextAreaElement && el.value !== el.defaultValue) return true
    else if (el instanceof HTMLSelectElement) {
      for (const o of Array.from(el.options)) if (o.selected !== o.defaultSelected) return true
    }
  }
  return false
}

/**
 * While the automatic reading runs (D3 v151, « Lecture en cours »), or the machine translates a
 * line's activity (D3 v151, 5): the page reads `core` again every few seconds, and shows the lines
 * read, or the English, once they are there. Nothing else changes. Given its `form`, it stops
 * once a person has changed a field of it, so that nothing they typed is redrawn over.
 */
export function RefreshWhileReading({ every = 4000, form }: { every?: number; form?: string }) {
  const router = useRouter()
  useEffect(() => {
    const timer = setInterval(() => {
      const element = form ? document.getElementById(form) : null
      if (element instanceof HTMLFormElement && edited(element)) return
      router.refresh()
    }, every)
    return () => clearInterval(timer)
  }, [router, every, form])
  return null
}
