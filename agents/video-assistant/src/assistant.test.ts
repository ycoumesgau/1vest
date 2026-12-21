import { llm } from '@livekit/agents'
import { describe, expect, it, vi } from 'vitest'
import {
  Assistant,
  acceptsToStop,
  BrainSlot,
  lastUserText,
  WAIT_LINES,
  WAIT_MS,
} from './assistant.js'
import { type Brain, PAUSE, type Turn } from './brain/brain.js'
import { texts } from './texts.generated.js'

const context = (...turns: [llm.ChatRole, string][]) => {
  const ctx = llm.ChatContext.empty()
  for (const [role, text] of turns) ctx.addMessage({ role, content: text })
  return ctx
}

/** An assistant whose greeting is queued, as `runSession` leaves it. */
const greetedAssistant = (...args: ConstructorParameters<typeof Assistant>) =>
  Object.assign(new Assistant(...args), { greeted: true, random: (): number => 0 })

/**
 * A fake `say` for the later parts: each part's words as they stream in, and the parts it was
 * asked to stop.
 */
function speaker(assistant: Assistant, { held = false } = {}) {
  const spoken: string[] = []
  const stopped: number[] = []
  assistant.speak = (words) => {
    const at = spoken.push('') - 1
    void (async () => {
      for await (const part of words) spoken[at] += part
    })()
    // Held: still queued, as behind the warning, which LiveKit's own interruption does not pass.
    const playout = held ? new Promise<void>(() => {}) : Promise.resolve()
    return { interrupt: () => void stopped.push(at), waitForPlayout: () => playout }
  }
  return { spoken, stopped }
}

describe('the assistant', () => {
  it('answers nothing, and asks no brain, before her greeting', async () => {
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        yield 'Réponse.'
      },
    }
    const history: Turn[] = []
    const assistant = new Assistant(brain, 'fr', history)
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Bonjour ?'])))
      parts.push(part)
    expect(parts).toEqual([])
    expect(asked).toEqual([])
    expect(history).toEqual([])
  })

  it('hands the user’s last words to the brain and streams its answer back', async () => {
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        yield 'Première phrase. '
        yield 'Seconde phrase.'
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    const ctx = context(['user', 'Bonjour'], ['assistant', 'Bonjour !'], ['user', 'Mes fonds ?'])
    const stream = await assistant.llmNode(ctx)
    const parts: string[] = []
    for await (const part of stream) parts.push(part)
    expect(asked).toEqual(['Mes fonds ?'])
    expect(parts.join('')).toBe('Première phrase. Seconde phrase.')
    expect(history).toEqual([
      { role: 'user', text: 'Mes fonds ?' },
      { role: 'assistant', text: 'Première phrase. Seconde phrase.' },
    ])
  })

  it('says what follows a pause as a speech of its own, once each part is whole', async () => {
    let release = () => {}
    const looked = new Promise<void>((resolve) => {
      release = resolve
    })
    const brain: Brain = {
      async *reply() {
        yield 'Je regarde. '
        yield PAUSE
        await looked
        yield 'Deux souscriptions '
        yield 'en cours.'
        yield PAUSE
        yield 'La première attend votre signature.'
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    const { spoken } = speaker(assistant)
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Mes souscriptions ?'])))
      parts.push(part)
    // The reply ends at the pause, before the tool's answer: no voice waits on it.
    expect(parts).toEqual(['Je regarde. '])
    expect(spoken).toEqual([])
    release()
    await vi.waitFor(() => expect(history).toHaveLength(2))
    // Each part streams from its first word: no part waits to be whole.
    expect(spoken).toEqual(['Deux souscriptions en cours.', 'La première attend votre signature.'])
    expect(history[1]).toEqual({
      role: 'assistant',
      text: 'Je regarde. Deux souscriptions en cours.La première attend votre signature.',
    })
  })

  it('skips a pause before any word, so the reply is not cut empty', async () => {
    const brain: Brain = {
      async *reply() {
        yield PAUSE
        yield 'Voici.'
      },
    }
    const assistant = greetedAssistant(brain, 'fr', [])
    const { spoken } = speaker(assistant)
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Et ?']))) parts.push(part)
    expect(parts).toEqual(['Voici.'])
    expect(spoken).toEqual([])
  })

  it('says no more of an answer once the user has moved on, or the session closes', async () => {
    const gates: (() => void)[] = []
    const brain: Brain = {
      async *reply({ text }) {
        yield `${text} début. `
        yield PAUSE
        await new Promise<void>((resolve) => gates.push(resolve))
        yield `${text} suite.`
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    const { spoken } = speaker(assistant)
    for await (const _ of await assistant.llmNode(context(['user', 'Un']))) {
    }
    // A second turn: it waits for the first answer, whose end is no longer said.
    const second = assistant.llmNode(context(['user', 'Deux']))
    const reading = (async () => {
      const parts: string[] = []
      for await (const part of await second) parts.push(part)
      return parts
    })()
    await vi.waitFor(() => expect(gates).toHaveLength(1))
    gates[0]?.()
    expect(await reading).toEqual(['Deux début. '])
    expect(history.map((turn) => turn.text)).toEqual(['Un', 'Un début. Un suite.', 'Deux'])
    assistant.hush()
    await vi.waitFor(() => expect(gates).toHaveLength(2))
    gates[1]?.()
    await vi.waitFor(() => expect(history).toHaveLength(4))
    expect(spoken).toEqual([])
  })

  it('says she is looking when no word has come after the wait, then the answer whole', async () => {
    let release = () => {}
    const looked = new Promise<void>((resolve) => {
      release = resolve
    })
    let turns = 0
    const brain: Brain = {
      async *reply() {
        // The first answer waits for the test; the next ones take longer than the wait.
        if (turns++ === 0) await looked
        else await new Promise((resolve) => setTimeout(resolve, 50))
        yield 'Deux souscriptions '
        yield 'en cours.'
      },
    }
    const history: Turn[] = []
    const assistant = Object.assign(greetedAssistant(brain, 'fr', history), { waitMs: 10 })
    const { spoken } = speaker(assistant)
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Mes souscriptions ?'])))
      parts.push(part)
    expect(parts).toEqual([texts.fr['video_assistant.wait.other.1']])
    release()
    await vi.waitFor(() => expect(history).toHaveLength(2))
    expect(spoken).toEqual(['Deux souscriptions en cours.'])
    // Her own words only: the wait line is not the brain's answer.
    expect(history[1]).toEqual({ role: 'assistant', text: 'Deux souscriptions en cours.' })
    // The next wait says another line.
    const again: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Et ?']))) again.push(part)
    expect(again).toEqual([texts.fr['video_assistant.wait.other.2']])
  })

  it('says a wait line of the family of the words, never twice in a session while one is left', async () => {
    const brain: Brain = {
      async *reply() {
        await new Promise((resolve) => setTimeout(resolve, 40))
        yield 'Voici.'
      },
    }
    const assistant = Object.assign(greetedAssistant(brain, 'fr', []), { waitMs: 20 })
    const heard: string[] = []
    assistant.mood = async (text) => {
      heard.push(text)
      return 'upset'
    }
    const said: string[] = []
    for (let turn = 0; turn < WAIT_LINES.upset.length + 1; turn++) {
      // Once the family starts over, the draw falls on the last line said, which is left out.
      if (turn === WAIT_LINES.upset.length) assistant.random = () => 0.99
      const parts: string[] = []
      for await (const part of await assistant.llmNode(context(['user', `Toujours pas ${turn}`])))
        parts.push(part)
      said.push(parts[0] ?? '')
    }
    const upset: string[] = WAIT_LINES.upset.map((key) => texts.fr[key])
    expect(upset.length).toBe(3)
    // Every line of the family once, then again, but not the one just said.
    expect(new Set(said.slice(0, 3))).toEqual(new Set(upset))
    expect(said[3]).not.toBe(said[2])
    expect(upset.includes(said[3] ?? '')).toBe(true)
    expect(heard[0]).toBe('Toujours pas 0')
  })

  it('asks a question said in pieces whole, though a wait line came between them', async () => {
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        await new Promise((resolve) => setTimeout(resolve, 40))
        yield 'Voici.'
      },
    }
    const assistant = Object.assign(greetedAssistant(brain, 'fr', []), { waitMs: 10 })
    speaker(assistant)
    const first: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Indirectement je suis'])))
      first.push(part)
    const wait = texts.fr['video_assistant.wait.other.1']
    expect(first).toEqual([wait])
    for await (const _ of await assistant.llmNode(
      context(['user', 'Indirectement je suis'], ['assistant', wait], ['user', 'investi où ?']),
    )) {
    }
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    expect(asked[1]).toBe('Indirectement je suis investi où ?')
    // A wait line the user talked over is kept as far as it was played: still not an answer.
    for await (const _ of await assistant.llmNode(
      context(['user', 'Et mes'], ['assistant', wait.slice(0, 4)], ['user', 'frais ?']),
    )) {
    }
    await vi.waitFor(() => expect(asked).toHaveLength(3))
    expect(asked[2]).toBe('Et mes frais ?')
    // Her answer ends the question: what follows is a new one.
    expect(
      lastUserText(
        context(['user', 'Indirectement'], ['assistant', 'Voici.'], ['user', 'Et ?']).items,
        (said) => said === wait,
      ),
    ).toBe('Et ?')
  })

  it('says a line of the family `other` when the mood is late or fails', async () => {
    const brain: Brain = {
      async *reply() {
        await new Promise((resolve) => setTimeout(resolve, 40))
        yield 'Voici.'
      },
    }
    const assistant = Object.assign(greetedAssistant(brain, 'fr', []), { waitMs: 10 })
    assistant.mood = () => new Promise((resolve) => setTimeout(() => resolve('figures'), 30))
    const late: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Combien ?'])))
      late.push(part)
    expect(late).toEqual([texts.fr['video_assistant.wait.other.1']])
    assistant.mood = async () => {
      throw new Error('down')
    }
    const failed: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Et ?']))) failed.push(part)
    expect(failed).toEqual([texts.fr['video_assistant.wait.other.2']])
  })

  it('says what she is doing before her first word, aside, once per step, with no wait line', async () => {
    const brain: Brain = {
      async *reply() {
        yield { step: 'Je consulte votre portefeuille. ' }
        yield { step: 'Je consulte votre portefeuille. ' }
        await new Promise((resolve) => setTimeout(resolve, 60))
        yield { step: 'Je prépare une vue. ' }
        yield 'Vous détenez '
        yield 'trois fonds.'
      },
    }
    const history: Turn[] = []
    const assistant = Object.assign(greetedAssistant(brain, 'fr', history), { waitMs: 20 })
    const { spoken } = speaker(assistant)
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Mon portefeuille ?'])))
      parts.push(part)
    // The step ends the reply, so no voice stream waits on the tool; the rest is its own.
    expect(parts).toEqual(['Je consulte votre portefeuille. '])
    await vi.waitFor(() => expect(history).toHaveLength(2))
    expect(spoken).toEqual(['Je prépare une vue. ', 'Vous détenez trois fonds.'])
    // Only the answer is kept.
    expect(history.map((turn) => turn.text)).toEqual([
      'Mon portefeuille ?',
      'Vous détenez trois fonds.',
    ])
  })

  it('says no wait line when the first word comes in time', async () => {
    const brain: Brain = {
      async *reply() {
        yield 'Voici.'
      },
    }
    const assistant = Object.assign(greetedAssistant(brain, 'fr', []), { waitMs: 1_000 })
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Et ?']))) parts.push(part)
    expect(parts).toEqual(['Voici.'])
    expect(WAIT_MS).toBe(3_000)
  })

  it('asks nothing for a reply LiveKit cancels unread, and the next turn still answers', async () => {
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        yield `${text}.`
      },
    }
    const assistant = greetedAssistant(brain, 'fr', [])
    // LiveKit's interrupted reply: the reader released and the stream cancelled, never read.
    const unread = await assistant.llmNode(context(['user', 'Un']))
    unread.getReader().releaseLock()
    await unread.cancel()
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Deux']))) parts.push(part)
    expect(parts).toEqual(['Deux.'])
    expect(asked).toEqual(['Deux'])
  })

  it('does not ask a question cancelled while the answer before it ended', async () => {
    let release = () => {}
    const looked = new Promise<void>((resolve) => {
      release = resolve
    })
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        yield `${text} début. `
        yield PAUSE
        await looked
        yield `${text} suite.`
      },
    }
    const history: Turn[] = []
    const assistant = Object.assign(greetedAssistant(brain, 'fr', history), { waitMs: 60_000 })
    speaker(assistant)
    for await (const _ of await assistant.llmNode(context(['user', 'Un']))) {
    }
    const second = await assistant.llmNode(context(['user', 'Deux']))
    const reader = second.getReader()
    const read = reader.read()
    // Cancelled while it waits: the cancel returns at once, and the question is never asked.
    reader.releaseLock()
    await read.catch(() => undefined)
    await second.cancel()
    release()
    await vi.waitFor(() => expect(history).toHaveLength(2))
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Trois']))) parts.push(part)
    expect(parts).toEqual(['Trois début. '])
    expect(asked).toEqual(['Un', 'Trois'])
  })

  it('stops the brain’s answer when the user moves on, and at the closing line', async () => {
    const signals: AbortSignal[] = []
    const brain: Brain = {
      async *reply({ text, signal }) {
        if (signal) signals.push(signal)
        yield `${text} début. `
        yield PAUSE
        // A tool that runs until the answer is stopped (core frees the conversation then).
        await new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve()))
        if (!signal?.aborted) yield `${text} suite.`
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    const { spoken } = speaker(assistant)
    for await (const _ of await assistant.llmNode(context(['user', 'Un']))) {
    }
    // The next question does not wait for the first answer's tool: it stops it.
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Deux']))) parts.push(part)
    expect(parts).toEqual(['Deux début. '])
    expect(signals.map((s) => s.aborted)).toEqual([true, false])
    expect(history.map((turn) => turn.text)).toEqual(['Un', 'Un début. ', 'Deux'])
    assistant.hush()
    expect(signals.map((s) => s.aborted)).toEqual([true, true])
    await vi.waitFor(() => expect(history).toHaveLength(4))
    expect(spoken).toEqual([])
  })

  it('says the wait line on time even while the answer before it still streams', async () => {
    let release = () => {}
    const looked = new Promise<void>((resolve) => {
      release = resolve
    })
    const brain: Brain = {
      async *reply({ text }) {
        yield `${text}. `
        yield PAUSE
        if (text === 'Un') await looked
        yield 'Fin.'
      },
    }
    const assistant = Object.assign(greetedAssistant(brain, 'fr', []), { waitMs: 20 })
    speaker(assistant)
    for await (const _ of await assistant.llmNode(context(['user', 'Un']))) {
    }
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Deux']))) parts.push(part)
    expect(parts).toEqual([texts.fr['video_assistant.wait.other.1']])
    release()
  })

  it('stops the parts already queued when the user moves on, and at the closing line', async () => {
    const brain: Brain = {
      async *reply({ text }) {
        yield `${text} début. `
        yield PAUSE
        yield `${text} suite.`
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    const { spoken, stopped } = speaker(assistant, { held: true })
    for await (const _ of await assistant.llmNode(context(['user', 'Un']))) {
    }
    await vi.waitFor(() => expect(spoken).toEqual(['Un suite.']))
    // Queued behind a speech LiveKit cannot interrupt (the warning): a new turn stops it.
    for await (const _ of await assistant.llmNode(context(['user', 'Deux']))) {
    }
    expect(stopped).toEqual([0])
    await vi.waitFor(() => expect(spoken).toHaveLength(2))
    assistant.hush()
    expect(stopped).toEqual([0, 1])
  })

  it('keeps what was said when the brain fails after a pause, and goes on', async () => {
    const brain: Brain = {
      async *reply({ text }) {
        yield `${text}. `
        yield PAUSE
        if (text === 'Un') throw new Error('core dropped the stream')
        yield 'Fin.'
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    speaker(assistant)
    for await (const _ of await assistant.llmNode(context(['user', 'Un']))) {
    }
    await vi.waitFor(() => expect(history).toHaveLength(2))
    expect(history[1]).toEqual({ role: 'assistant', text: 'Un. ' })
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Deux']))) parts.push(part)
    expect(parts).toEqual(['Deux. '])
  })

  it('reads no words when the user has said nothing', () => {
    expect(lastUserText(context(['assistant', 'Bonjour']).items)).toBe('')
    // A question said in pieces, her reply cut before a word: asked whole.
    expect(
      lastUserText(
        context(
          ['assistant', 'Bonjour, je suis Claire.'],
          ['user', 'Indirectement, je suis investi dans quelle société à travers'],
          ['assistant', ''],
          ['user', 'mes fonds ?'],
        ).items,
      ),
    ).toBe('Indirectement, je suis investi dans quelle société à travers mes fonds ?')
    // After an answer, only the words since.
    expect(
      lastUserText(context(['user', 'Un'], ['assistant', 'Réponse.'], ['user', 'Deux']).items),
    ).toBe('Deux')
  })

  it('never calls the model slot', () => {
    expect(() => new BrainSlot().chat()).toThrow('never called')
  })

  it('ends the session, without asking the brain, when the user accepts the offer to stop', async () => {
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        yield 'Réponse.'
      },
    }
    const assistant = greetedAssistant(brain, 'fr', [])
    let stopped = 0
    assistant.onStopAccepted = () => {
      stopped++
    }
    for await (const _ of await assistant.llmNode(context(['user', 'Oui, merci']))) {
    }
    expect(stopped).toBe(0)
    expect(asked).toEqual(['Oui, merci'])
    assistant.offeredToStop = true
    const parts: string[] = []
    for await (const part of await assistant.llmNode(context(['user', 'Oui, merci'])))
      parts.push(part)
    expect(stopped).toBe(1)
    expect(parts).toEqual([])
    expect(asked).toEqual(['Oui, merci'])
  })

  it('hears a short yes, in French or in English', () => {
    for (const text of [
      'Oui',
      'Oui, merci',
      'D’accord',
      'On arrête',
      'On peut arrêter là',
      'Au revoir',
      'Ok, merci beaucoup',
      'Volontiers',
      'Yes please',
      'Sure, thanks',
      'Goodbye',
    ]) {
      expect(acceptsToStop(text)).toBe(true)
    }
  })

  it('goes on after a no, a question, or anything more than a yes', () => {
    for (const text of [
      'Non',
      'Merci',
      'On arrête ?',
      'Continuons',
      'Non merci, continuons',
      'Non, je ne veux pas arrêter',
      'Non, on n’arrête pas, j’ai encore une question',
      'No thanks, one more question',
      'Oui mais quels sont les frais ?',
      'Oui mais quels sont les frais',
      'Merci, et le rendement cible ?',
      'Ok, et la durée de blocage',
      'Comment est déterminé le prix de la part',
      'Quelle est la date d’arrêté de la valeur liquidative',
      'La levée est-elle terminée',
      'I’m not sure, what are the fees?',
      'What did the fund do yesterday',
      'Is there a stop-loss on this fund',
      '',
    ]) {
      expect(acceptsToStop(text)).toBe(false)
    }
  })

  it('lets the offer lapse when the answer is not a yes: the brain answers, a later yes is a turn', async () => {
    const asked: string[] = []
    const brain: Brain = {
      async *reply({ text }) {
        asked.push(text)
        yield 'Réponse.'
      },
    }
    const history: Turn[] = []
    const assistant = greetedAssistant(brain, 'fr', history)
    let stopped = 0
    assistant.onStopAccepted = () => {
      stopped++
    }
    assistant.offeredToStop = true
    for await (const _ of await assistant.llmNode(context(['user', 'Et les frais ?']))) {
    }
    expect(assistant.offeredToStop).toBe(false)
    for await (const _ of await assistant.llmNode(context(['user', 'Oui']))) {
    }
    expect(stopped).toBe(0)
    expect(asked).toEqual(['Et les frais ?', 'Oui'])
  })

  it('keeps the words that accepted the stop in the history', async () => {
    const history: Turn[] = []
    const assistant = greetedAssistant({ async *reply() {} }, 'fr', history)
    assistant.offeredToStop = true
    for await (const _ of await assistant.llmNode(context(['user', 'Oui, merci']))) {
    }
    expect(history).toEqual([{ role: 'user', text: 'Oui, merci' }])
  })
})
