import { describe, expect, it } from 'vitest'
import { BRIDGE_TAG, readWebMessage, SHELL_EVENT, type ShellMessage, wire } from './grammar'
import {
  faceIdInShell,
  inShell,
  onShell,
  pageFile,
  postToShell,
  scanInShell,
  shellPlatform,
  shellPlatformOf,
} from './web'

const SHELL_UA = 'Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 OnevestDemoApp/0.1.0'

/** A page as the web view gives it: its events, its user agent, its poster. */
function page(userAgent = SHELL_UA, poster = true) {
  const target = new EventTarget()
  const posted: string[] = []
  const at = {
    navigator: { userAgent },
    ...(poster ? { ReactNativeWebView: { postMessage: (data: string) => posted.push(data) } } : {}),
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  }
  const answer = (detail: unknown) => target.dispatchEvent(new CustomEvent(SHELL_EVENT, { detail }))
  return { at, posted, answer }
}

describe('the page in the shell', () => {
  it('knows the shell by its marker and its poster, both', () => {
    expect(inShell(page().at)).toBe(true)
    expect(inShell(page('Mozilla/5.0 (iPhone) Safari/605.1').at)).toBe(false)
    expect(inShell(page(SHELL_UA, false).at)).toBe(false)
    expect(inShell(null)).toBe(false)
    // Its platform, from the web view's own user agent.
    expect([
      shellPlatform(page().at),
      shellPlatform(
        page(
          'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 OnevestDemoApp/0.1.0',
        ).at,
      ),
      shellPlatform(page('Mozilla/5.0 (Linux; Android 15) Chrome/131').at),
    ]).toEqual(['ios', 'android', null])
    // The same from a request's user agent, on the server: the marker first.
    expect([
      shellPlatformOf(SHELL_UA),
      shellPlatformOf('Mozilla/5.0 (Linux; Android 15; wv) Chrome/131 OnevestDemoApp/0.1.0'),
      shellPlatformOf('Mozilla/5.0 (Linux; Android 15) Chrome/131'),
      shellPlatformOf(null),
    ]).toEqual(['ios', 'android', null, null])
  })

  it('posts a message of the grammar, and nothing outside the shell', () => {
    const inside = page()
    expect(postToShell({ type: 'push.ask' }, inside.at)).toBe(true)
    expect(inside.posted.map((p) => readWebMessage(p))).toEqual([{ type: 'push.ask' }])
    const browser = page('Mozilla/5.0 Safari', true)
    expect(postToShell({ type: 'push.ask' }, browser.at)).toBe(false)
    expect(browser.posted).toEqual([])
  })

  it('reads only what the grammar knows', () => {
    const { at, answer } = page()
    const seen: ShellMessage[] = []
    const stop = onShell((m) => seen.push(m), at)
    answer(wire({ type: 'scan.cancelled', id: 'a' }))
    answer(JSON.stringify({ tag: BRIDGE_TAG, type: 'eval', code: 'x' }))
    answer('not json')
    stop()
    answer(wire({ type: 'scan.cancelled', id: 'b' }))
    expect(seen).toEqual([{ type: 'scan.cancelled', id: 'a' }])
  })
})

describe('a scan asked of the shell', () => {
  it('resolves with the pages of its own answer only', async () => {
    const { at, posted, answer } = page()
    const pending = scanInShell({ pages: 1, step: '  Identité  ' }, at)
    const asked = readWebMessage(posted[0])
    expect(asked).toMatchObject({ type: 'scan.request', pages: 1, step: 'Identité' })
    const id = asked?.type === 'scan.request' ? asked.id : ''
    const pages = [{ mimeType: 'image/jpeg', base64: 'AAAA' }] as const
    answer(wire({ type: 'scan.cancelled', id: `${id}x` }))
    answer(
      wire({
        type: 'scan.result',
        id: `${id}y`,
        pages: [{ mimeType: 'image/jpeg', base64: 'BBBB' }],
      }),
    )
    answer(wire({ type: 'scan.result', id, pages: [...pages] }))
    expect(await pending).toEqual(pages)
  })

  it('resolves null when cancelled, and at once outside the shell', async () => {
    const { at, posted, answer } = page()
    const pending = scanInShell({ pages: 2, step: 'Identité' }, at)
    const asked = readWebMessage(posted[0])
    answer(wire({ type: 'scan.cancelled', id: asked?.type === 'scan.request' ? asked.id : '' }))
    expect(await pending).toBeNull()
    expect(await scanInShell({ pages: 1, step: 'x' }, page('Safari').at)).toBeNull()
  })

  it('posts no request the shell would drop, and ends a scan when a new one is asked', async () => {
    const { at, posted, answer } = page()
    expect(await scanInShell({ pages: 1, step: '   ' }, at)).toBeNull()
    expect(posted).toEqual([])
    const first = scanInShell({ pages: 1, step: 'Identité' }, at)
    const second = scanInShell({ pages: 1, step: 'Identité' }, at)
    expect(await first).toBeNull()
    const asked = readWebMessage(posted[1])
    const pages = [{ mimeType: 'image/jpeg', base64: 'AAAA' }] as const
    answer(
      wire({
        type: 'scan.result',
        id: asked?.type === 'scan.request' ? asked.id : '',
        pages: [...pages],
      }),
    )
    expect(await second).toEqual(pages)
  })

  it('stops listening once answered, and keeps a step within the grammar’s 60 characters', async () => {
    const { at, posted, answer } = page()
    let listening = 0
    const add = at.addEventListener
    const remove = at.removeEventListener
    at.addEventListener = (type, listener) => {
      listening += 1
      add(type, listener)
    }
    at.removeEventListener = (type, listener) => {
      listening -= 1
      remove(type, listener)
    }
    const pending = scanInShell({ pages: 1, step: 'é'.repeat(70) }, at)
    const asked = readWebMessage(posted[0])
    expect(asked?.type === 'scan.request' && asked.step.length).toBe(60)
    expect(listening).toBe(1)
    answer(wire({ type: 'scan.cancelled', id: asked?.type === 'scan.request' ? asked.id : '' }))
    await pending
    expect(listening).toBe(0)
  })

  it('turns a page into a JPEG file with its bytes', async () => {
    const file = pageFile({ mimeType: 'image/jpeg', base64: btoa('\xff\xd8\xff') }, 'scan.jpg')
    expect(file.type).toBe('image/jpeg')
    expect(file.name).toBe('scan.jpg')
    expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([0xff, 0xd8, 0xff])
  })
})

describe('Face ID asked of the shell', () => {
  const MESSAGE = `1vest:face-id:v1:sign:6f1c2a3b-4d5e-4f60-8a71-92b3c4d5e6f7:${'A'.repeat(43)}`
  const PROOF = 'p'.repeat(43)

  it('resolves with the proof of its own answer only, and stops listening', async () => {
    const { at, posted, answer } = page()
    const pending = faceIdInShell(MESSAGE, at)
    const asked = readWebMessage(posted[0])
    expect(asked).toMatchObject({ type: 'biometric.request', message: MESSAGE })
    const id = asked?.type === 'biometric.request' ? asked.id : ''
    answer(wire({ type: 'biometric.result', id: `${id}x`, ok: true, proof: 'q'.repeat(43) }))
    answer(wire({ type: 'biometric.result', id, ok: true, proof: PROOF }))
    expect(await pending).toEqual({ ok: true, proof: PROOF })
  })

  it('says why not: cancelled, or unavailable outside the shell or for a message core never gives', async () => {
    const { at, posted, answer } = page()
    const pending = faceIdInShell(MESSAGE, at)
    const asked = readWebMessage(posted[0])
    const id = asked?.type === 'biometric.request' ? asked.id : ''
    answer(wire({ type: 'biometric.result', id, ok: false, reason: 'cancelled' }))
    expect(await pending).toEqual({ ok: false, reason: 'cancelled' })
    expect(await faceIdInShell(MESSAGE, page('Safari').at)).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    const other = page()
    expect(await faceIdInShell('sign this', other.at)).toEqual({ ok: false, reason: 'unavailable' })
    expect(other.posted).toEqual([])
  })

  it('is not waited for past the challenge’s life', async () => {
    const { at, posted } = page()
    const pending = faceIdInShell(MESSAGE, at, 20)
    expect(posted.length).toBe(1)
    expect(await pending).toEqual({ ok: false, reason: 'unavailable' })
  })
})
