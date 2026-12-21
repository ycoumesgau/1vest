/** `core`'s answer to a write: a refusal keeps its form (`error`, the gate closed, the fields refused). */
export type Done =
  | { ok: true }
  | {
      ok: false
      status: number
      error?: string
      gate?: string
      fields?: Record<string, string>
    }

export const done = (answer: { status: number; body: unknown }): Done => {
  if (answer.status >= 200 && answer.status < 300) return { ok: true }
  const body = (answer.body ?? {}) as {
    error?: string
    gate?: string
    fields?: Record<string, string>
  }
  return {
    ok: false,
    status: answer.status,
    error: body.error,
    gate: body.gate,
    fields: body.fields,
  }
}
