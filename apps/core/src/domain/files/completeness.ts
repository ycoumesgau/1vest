import {
  type Check,
  type CheckContext,
  checkBlock,
  isPersonKind,
  type PersonBlockKind,
  parisDay,
} from './fields'

/** The blocks a person's file holds before it is submitted (INV-41 to INV-45). */
export const PERSON_BLOCKS: readonly PersonBlockKind[] = [
  'identity',
  'contact',
  'wealth_and_source_of_funds',
  'tax_residence',
  'pep_status',
  'bank_details',
]

/** `source`: who entered the block's version (`entry_source`), for the age of its proof. */
type Block = { kind: string; data: Record<string, unknown>; source?: string }

/**
 * What a person's file still lacks, block by block: the blocks absent, then each block's missing
 * fields and points (`checkBlock`). `blocking` says whether a submission is refused.
 */
export function fileCompleteness(
  blocks: readonly Block[],
  input: {
    status: string
    now: Date
    proofMonths?: number
    idCardExtension?: boolean
    validity?: CheckContext['validity']
  },
): {
  absent: PersonBlockKind[]
  checks: Partial<Record<PersonBlockKind, Check>>
  newFile: boolean
  blocking: boolean
} {
  const identity = blocks.find((b) => b.kind === 'identity')?.data
  const ctx: CheckContext = {
    today: parisDay(input.now),
    newFile: input.status === 'draft',
    birthDate: typeof identity?.birthDate === 'string' ? identity.birthDate : null,
    proofMonths: input.proofMonths,
    idCardExtension: input.idCardExtension,
    validity: input.validity,
    holderNames: [identity?.lastName, identity?.birthName].filter(
      (n): n is string => typeof n === 'string',
    ),
    holderFirstNames: typeof identity?.firstNames === 'string' ? identity.firstNames : null,
  }
  const checks: Partial<Record<PersonBlockKind, Check>> = {}
  for (const block of blocks) {
    if (!isPersonKind(block.kind)) continue
    const staffEntry = block.source?.startsWith('backoffice_from_') === true
    checks[block.kind] = checkBlock(block.kind, block.data ?? {}, { ...ctx, staffEntry })
  }
  const absent = PERSON_BLOCKS.filter((kind) => !blocks.some((b) => b.kind === kind))
  // A new file goes whole; an update of a file approved before is held by its blocking points
  // only, since a file of lot 0 or of the seed may lack fields the screens did not ask then.
  const blocking = ctx.newFile
    ? absent.length > 0 ||
      Object.values(checks).some(
        (c) => c.missing.length > 0 || c.points.some((p) => p.level === 'blocking'),
      )
    : Object.values(checks).some((c) => c.points.some((p) => p.level === 'blocking'))
  return { absent, checks, newFile: ctx.newFile, blocking }
}

/** A refusal's fields, one per block: its first missing field or blocking point. */
export function blockingFields(
  completeness: ReturnType<typeof fileCompleteness>,
): Record<string, string> {
  const fields: Record<string, string> = {}
  const whole = completeness.newFile
  if (whole) for (const kind of completeness.absent) fields[kind] = 'absent'
  for (const [kind, check] of Object.entries(completeness.checks)) {
    const point = check.points.find((p) => p.level === 'blocking')
    if (whole && check.missing[0]) fields[`${kind}.${check.missing[0]}`] = 'required'
    else if (point) fields[`${kind}.${point.field}`] = point.code
  }
  return fields
}
