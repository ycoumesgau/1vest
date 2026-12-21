'use client'

import { type DictationEngine, DictationProvider, type MicRefusal } from '@1vest/ui'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { voxtralEngine } from './engine'
import { useAppMicRefusal } from './refusal'

const PortalEngine = createContext<DictationEngine | undefined>(undefined)
const PortalRefusal = createContext<MicRefusal | undefined>(undefined)

/** In the mobile app, where a refused microphone is given back (D0 v116, #734): the composer's. */
export const usePortalMicRefusal = () => useContext(PortalRefusal)

/**
 * The same engine, for a field the kit does not hold itself: the assistant's composer, whose
 * recognition the kit leaves to the screen (D0 v52 ChatPanel). Undefined where no dictation runs.
 */
export const usePortalDictation = () => useContext(PortalEngine)

/**
 * Gives every TextArea under it the Voxtral engine (dictation ADR), once the page runs in a
 * browser that can dictate and `core` offers the dictation; until then, and on the server, no
 * engine, as the kit draws a field without one. `offered` and `longestSeconds` are what the
 * portal's server read from `GET /v1/{audience}/dictation`; `url` is the portal's own route.
 */
export function VoxtralDictation({
  offered,
  longestSeconds,
  url,
  children,
}: {
  offered: boolean
  longestSeconds: number
  url: string
  children: ReactNode
}) {
  const [voxtral, setEngine] = useState<DictationEngine | undefined>(undefined)
  useEffect(() => {
    const engine = offered ? voxtralEngine({ url, longestSeconds }) : undefined
    // The engine is a function: given as is, React would call it as an update.
    setEngine(() => engine)
  }, [offered, longestSeconds, url])
  const { engine, micRefusal } = useAppMicRefusal(voxtral)
  return (
    <DictationProvider engine={engine} micRefusal={micRefusal}>
      <PortalEngine.Provider value={engine}>
        <PortalRefusal.Provider value={micRefusal}>{children}</PortalRefusal.Provider>
      </PortalEngine.Provider>
    </DictationProvider>
  )
}
