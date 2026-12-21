// @vitest-environment happy-dom
import { codeCatalogue, setReplacements, t } from '@1vest/i18n'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { ReplacedTexts } from './texts-client'

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const TITLE = 'portal.signin.title'
const Title = () => <h1>{t(TITLE, 'fr')}</h1>

afterEach(() => setReplacements({}))

describe('the replaced texts in the browser', () => {
  it('reach the client components under it before they render', async () => {
    const host = document.createElement('div')
    const root = createRoot(host)
    expect(t(TITLE, 'fr')).toBe(codeCatalogue('fr')[TITLE])
    await act(async () =>
      root.render(
        <ReplacedTexts texts={{ fr: { [TITLE]: 'Connexion à la démo' } }}>
          <Title />
        </ReplacedTexts>,
      ),
    )
    expect(host.textContent).toBe('Connexion à la démo')
    await act(async () => root.unmount())
  })
})
