/** A value with its keys in one order: two of them compare as text (JSON drops `undefined`). */
const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value as Record<string, unknown>)
            .sort()
            .map((k) => [k, canonical((value as Record<string, unknown>)[k])]),
        )
      : value

/**
 * #335: what is saved is what the reading proposed, value for value, nothing changed and nothing
 * added (foundations 11.1, rule 3: the save then accepts the reading). The caller removes first
 * what a reading cannot propose by design.
 */
export const sameAsRead = (saved: unknown, proposed: unknown) =>
  JSON.stringify(canonical(saved)) === JSON.stringify(canonical(proposed))
