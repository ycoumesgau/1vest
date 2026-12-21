// RGAA 11.10 (D0 v156, #1046): a step of a journey with a field, and a form outside the journeys,
// say which fields are required: under the step's title, or above the form's first field.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FieldsNote, JourneyShell } from './business/journey'

const shell = (fields?: 'required' | 'optional') =>
  renderToStaticMarkup(
    <JourneyShell
      railTitle="Dossier"
      railLabel="Étapes du dossier"
      title="Identité"
      steps={[{ label: 'Identité', state: 'current' }]}
      next={{ label: 'Continuer' }}
      {...(fields ? { fields } : {})}
    >
      {null}
    </JourneyShell>,
  )

describe('the required fields said (RGAA 11.10)', () => {
  it('under a step’s title, in its head, and on no step without fields', () => {
    const html = shell('required')
    const head = html.slice(html.indexOf('iv-journey__title'))
    expect([
      head.includes(
        '<p class="iv-journey__required">Tous les champs sont obligatoires, sauf mention « facultatif ».</p>',
      ),
      shell('optional').includes('Tous les champs sont facultatifs.'),
      shell().includes('iv-journey__required'),
    ]).toEqual([true, true, false])
  })

  it('above a form’s fields, in French and English', () => {
    expect([
      renderToStaticMarkup(<FieldsNote locale="fr" />),
      renderToStaticMarkup(<FieldsNote fields="optional" locale="en" />),
    ]).toEqual([
      '<p class="iv-form__required">Tous les champs sont obligatoires, sauf mention « facultatif ».</p>',
      '<p class="iv-form__required">All fields are optional.</p>',
    ])
  })
})
