// The mention of the required fields at the head of a step to fill, or over a form's first field
// out of a journey (D0 v156, RGAA 11.10, #1046).

export const uiFieldsRequiredFr = {
  'ui.fields.required': 'Tous les champs sont obligatoires, sauf mention « facultatif ».',
  'ui.fields.optional': 'Tous les champs sont facultatifs.',
} as const

export const uiFieldsRequiredEn: Record<keyof typeof uiFieldsRequiredFr, string> = {
  'ui.fields.required': 'All fields are required unless marked “optional”.',
  'ui.fields.optional': 'All fields are optional.',
}
