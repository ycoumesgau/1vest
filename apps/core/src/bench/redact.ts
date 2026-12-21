/**
 * What the bench writes of an error: a provider's message, cut short, never with anything that
 * looks like a key. Errors go to the console and to the committed results.
 */
export const errorText = (e: unknown) =>
  (e instanceof Error ? e.message : String(e))
    .replace(/\bbearer\s+\S+/gi, 'Bearer [hidden]')
    .replace(/\b((?:api[_-]?)?key|token|secret|authorization)\s*[:=]\s*\S+/gi, '$1 [hidden]')
    .replace(/\b(?:sk|AIza)[\w-]{6,}/g, '[hidden]')
    .replace(/[\w-]{32,}/g, '[hidden]')
    .slice(0, 500)
