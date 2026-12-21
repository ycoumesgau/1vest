'use client'

import { useRouter } from 'next/navigation'
import type { ComponentProps } from 'react'
import { ContactForm } from '../../aide/contact-form'

/**
 * INV-105's form addressed to the adviser, which reads the page again once another adviser took
 * over (D1 suite v67 4 b): the lead, the subscription's help, the side card and the captions name
 * the new adviser at once, the form keeping what she wrote.
 */
export function WriteForm(props: Omit<ComponentProps<typeof ContactForm>, 'onChanged'>) {
  const router = useRouter()
  return <ContactForm {...props} onChanged={() => router.refresh()} />
}
