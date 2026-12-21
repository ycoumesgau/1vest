'use client'

import { Icon, Select } from '@1vest/ui'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

type Option = { value: string; label: string }
type Filter = { name: string; label: string; value: string; options: Option[] }

/**
 * PAR-20's search and four filters, kept in the address (`?q=`, `?dossier=`, `?attendu=`,
 * `?referent=`, `?fonds=`) so a reload or a shared link shows the same list. A change of filter
 * goes back to the first page; the search waits for a pause in the typing.
 */
export function ClientFilters({
  label,
  search,
  filters,
}: {
  label: string
  search: { label: string; placeholder: string; value: string }
  filters: Filter[]
}) {
  const router = useRouter()
  const path = usePathname()
  const [q, setQ] = useState(search.value)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => setQ(search.value), [search.value])
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  const set = (name: string, value: string) => {
    const params = new URLSearchParams(window.location.search)
    if (value) params.set(name, value)
    else params.delete(name)
    params.delete('page')
    const query = params.toString()
    router.replace(query ? `${path}?${query}` : path, { scroll: false })
  }
  const type = (value: string) => {
    setQ(value)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => set('q', value.trim()), 300)
  }
  return (
    <search className="par-filters" aria-label={label}>
      <div className="iv-field">
        <label className="iv-field__label" htmlFor="clients-q">
          {search.label}
        </label>
        <div className="iv-input iv-input--search">
          <Icon name="search" size="sm" />
          <input
            id="clients-q"
            type="search"
            placeholder={search.placeholder}
            value={q}
            onChange={(event) => type(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                if (timer.current) clearTimeout(timer.current)
                set('q', q.trim())
              }
            }}
          />
        </div>
      </div>
      {filters.map((f) => (
        <Select
          key={f.name}
          label={f.label}
          value={f.value}
          options={f.options}
          onChange={(event) => set(f.name, event.target.value)}
        />
      ))}
    </search>
  )
}
