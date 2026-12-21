/**
 * The groups of « Titulaire » in « Relancer un criblage » (D3 v172 `BO-44-relancer`, D0 v117), in
 * their order: `subjectEntry` names one of these keys, and the picker shows these groups only.
 * Apart from `screening.ts`, which reads `core` on the server, so the client picker can import it.
 */
export const HOLDER_GROUPS = [
  { key: 'people', icon: 'person' },
  { key: 'entities', icon: 'entity' },
] as const

export type HolderGroup = (typeof HOLDER_GROUPS)[number]['key']
