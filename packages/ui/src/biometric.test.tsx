// Android's wording on the signature (owner, 2026-12-01, #375, #474): « empreinte ou visage »
// where the iPhone says Face ID, in the sheet and on the block's gesture; Face ID stays the default.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { SignatureBlock, SignSheet } from './index'

const sheet = (state: 'ask' | 'failed', biometric?: 'faceid' | 'android', locale?: 'en') =>
  renderToStaticMarkup(
    <SignSheet
      fund="VCE 3"
      amount={20_000}
      total={20_800}
      state={state}
      biometric={biometric}
      locale={locale}
    />,
  )

const block = (biometric?: 'faceid' | 'android') =>
  renderToStaticMarkup(
    <SignatureBlock
      id="h-sign"
      title="Signature"
      read={{ rows: null, left: 0, total: 1, onFirst: () => undefined }}
      request={{ channel: 'faceid', onRequest: () => undefined }}
      biometric={biometric}
    />,
  )

describe('the signature on Android', () => {
  it('names the fingerprint or the face in the sheet, never Face ID', () => {
    const ask = sheet('ask', 'android')
    const failed = sheet('failed', 'android')
    expect(ask.includes('>Signer avec l’empreinte ou le visage</button>')).toBe(true)
    expect(failed.includes('>Réessayer avec l’empreinte ou le visage</button>')).toBe(true)
    expect(failed.includes('Votre empreinte ou votre visage n’a pas été reconnu.')).toBe(true)
    expect(
      sheet('failed', 'android', 'en').includes('>Try your fingerprint or face again</button>'),
    ).toBe(true)
    for (const html of [ask, failed, sheet('failed', 'android', 'en')])
      expect(html.includes('Face ID')).toBe(false)
  })

  it('names them on the block’s gesture', () => {
    expect(block('android').includes('Signer avec l’empreinte ou le visage')).toBe(true)
    expect(block('android').includes('Face ID')).toBe(false)
  })

  it('keeps Face ID by default, for every current caller', () => {
    expect(sheet('ask').includes('>Signer avec Face\u00a0ID</button>')).toBe(true)
    expect(sheet('failed').includes('Face\u00a0ID ne vous a pas reconnu.')).toBe(true)
    expect(block().includes('Signer avec Face\u00a0ID')).toBe(true)
  })
})
