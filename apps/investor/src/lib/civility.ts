import type { texts } from './text'

/**
 * « Monsieur Romain KERBASTARD »: a holder's name as an order names them (INV-55). `core` writes
 * the civility « M. » or « Mme » (`files/fields.ts`); the texts' keys are `M` and `Mme`, so a key
 * built from the value said « undefined » for a man (J1, the replay of 8 December).
 */
export function fullName(
  x: Pick<ReturnType<typeof texts>, 'say'>,
  person: { civility?: string | null; firstNames: string; lastName: string },
) {
  const name = `${person.firstNames} ${person.lastName.toUpperCase()}`
  // No civility on file: the name alone, as the file's recap says it (`recap-step.tsx`).
  if (!person.civility) return name
  return `${x.say(person.civility === 'Mme' ? 'inv.civility.Mme' : 'inv.civility.M')} ${name}`
}
