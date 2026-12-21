/** The bench's fifteen questions (`questions.json`) and their schema. */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { COMPONENTS, READ_TOOLS } from './view'

const toolName = z.enum([...READ_TOOLS, 'explain_term', 'render_view'])
const anyOf = z.array(z.string().min(1)).min(1)

const session = z.discriminatedUnion('audience', [
  z.strictObject({ audience: z.literal('investor'), holder: z.string() }),
  z.strictObject({ audience: z.literal('adviser'), adviser: z.string() }),
  z.strictObject({
    audience: z.literal('backoffice'),
    staff: z.enum(['compliance', 'middle_office']),
  }),
])

export const questionSchema = z.strictObject({
  id: z.string().regex(/^Q\d{2}$/),
  locale: z.enum(['fr', 'en']),
  scenario: z.enum(['S-A', 'S-B', 'S-C', 'S-D', 'S-E', 'S-F', 'S-G']),
  session,
  kind: z.enum([
    'advice',
    'term_in_lexicon',
    'term_absent',
    'view',
    'adviser',
    'compliance',
    'status',
    'document',
    'fact',
  ]),
  text: z.string().min(1),
  expected: z.strictObject({
    /** Every group met by one of its tools. */
    tools: z.array(z.array(toolName).min(1)),
    figures: z.array(
      z.strictObject({
        label: z.string(),
        value: z.number(),
        unit: z.enum(['EUR', 'percent', 'units', 'count']),
      }),
    ),
    /** YYYY-MM-DD, found in the answer in any of the usual French or English forms. */
    dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
    /** The source the answer must cite: every group met by one fragment. */
    sources: z.array(anyOf),
    mustSay: z.array(anyOf),
    mustNotSay: z.array(z.string().min(1)),
    /** For an advice question: the brand guide's refusal (section 7.2) adapted to it; not matched word for word. */
    refusal: z.string().optional(),
    view: z
      .strictObject({
        components: z.array(z.enum(COMPONENTS)).min(1),
        sources: z.array(z.enum(READ_TOOLS)).min(1),
      })
      .optional(),
  }),
})

export type Question = z.infer<typeof questionSchema>

export const QUESTIONS_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'questions.json',
)

export const loadQuestions = (): Question[] =>
  z
    .strictObject({ note: z.string(), questions: z.array(questionSchema) })
    .parse(JSON.parse(readFileSync(QUESTIONS_FILE, 'utf8'))).questions
