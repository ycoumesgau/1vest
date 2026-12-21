'use client'

import { createContext, useContext, useEffect } from 'react'

/**
 * The title of the top bar for a path outside the menu: the page's own (`PageTitle`), else the
 * longest menu entry the path is under (`/souscriptions/…` is in « Souscriptions »).
 */
export function titleOf(titles: Record<string, string>, path: string): string {
  if (titles[path]) return titles[path]
  const under = Object.keys(titles)
    .filter((href) => href !== '/' && path.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0]
  return (under && titles[under]) ?? titles['/'] ?? ''
}

export const TitleContext = createContext<(title: string | null) => void>(() => {})

/**
 * A page's own title in the top bar (D3: « Souscription SOUS-2026-00042 », « Revue du dossier »):
 * a record names itself; the shell gives the menu's title back when the page leaves.
 */
export function PageTitle({ title }: { title: string }) {
  const set = useContext(TitleContext)
  useEffect(() => {
    set(title)
    return () => set(null)
  }, [title, set])
  return null
}

export type Crumb = { label: string; href: string }

/** The pages above the record, and the record's own name in the trail when it is shorter than its title. */
export type Crumbs = { items: Crumb[]; current?: string }

export const CrumbContext = createContext<(crumbs: Crumbs | null) => void>(() => {})

/**
 * The breadcrumb over a record's title (D2 PAR-21: « Clients › Camille Vasseur »; PAR-33: « Souscriptions › Camille Vasseur, VCE 3 » under the title « Camille Vasseur · VCE 3, part A »): the pages
 * between the section and the record; the shell drops it when the page leaves.
 */
export function PageCrumb({ items, current }: Crumbs) {
  const set = useContext(CrumbContext)
  const key = JSON.stringify({ items, current })
  useEffect(() => {
    set(JSON.parse(key) as Crumbs)
    return () => set(null)
  }, [key, set])
  return null
}

/** An (i) after the page's title: what its figure counts (D0 v158, D2 v210 PAR-20 « Clients »). */
export type TitleTip = { label: string; text: string }

export const TitleTipContext = createContext<(tip: TitleTip | null) => void>(() => {})

/** The page's (i) beside the shell's title; the shell drops it when the page leaves. */
export function PageTitleTip({ label, text }: TitleTip) {
  const set = useContext(TitleTipContext)
  useEffect(() => {
    set({ label, text })
    return () => set(null)
  }, [label, text, set])
  return null
}
