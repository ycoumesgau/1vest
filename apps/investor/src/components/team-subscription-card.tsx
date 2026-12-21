'use client'

import { SubscriptionCard } from '@1vest/ui'
import NextLink from 'next/link'
import type { ComponentProps } from 'react'

/** The kit's SubscriptionCard with Next's link: a function a server page cannot hand it. */
export function TeamSubscriptionCard(
  props: Omit<ComponentProps<typeof SubscriptionCard>, 'linkAs'>,
) {
  return <SubscriptionCard {...props} linkAs={NextLink} />
}
