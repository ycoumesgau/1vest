// The assistant's name (D0 v30): « Claire » is written only where the AI tag sits beside it, in
// the chat's head, over each answer and on the video; buttons keep the common noun.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Avatar } from './app/feedback'
import { type ChatMessage, ChatPanel, VideoFrame } from './business/assistant'

const tag =
  '<span class="iv-aitag" title="Intelligence artificielle"><abbr title="Intelligence artificielle">IA</abbr></span>'

describe('Claire, assistante 1vest', () => {
  const chat = (locale: 'fr' | 'en' = 'fr') =>
    renderToStaticMarkup(
      <ChatPanel
        messages={[{ id: 'a', from: 'ai', paragraphs: ['Bonjour.'] }]}
        input={{ value: '', onChange: () => undefined }}
        onSend={() => undefined}
        locale={locale}
      />,
    )

  it('the head names her with the tag, then « Assistante 1vest »; each answer says « Claire » with the tag', () => {
    expect(
      chat().includes(
        `<h3 class="iv-chat__title"><span class="iv-chat__name">Claire ${tag}</span><span class="iv-chat__role">Assistante 1vest</span></h3>`,
      ),
    ).toBe(true)
    expect(chat().includes('<section class="iv-chat" aria-label="Claire, assistante 1vest"')).toBe(
      true,
    )
    expect(chat().includes(`<p class="iv-bubble__by">Claire ${tag}</p>`)).toBe(true)
    expect(chat('en').includes('<span class="iv-chat__role">1vest assistant</span>')).toBe(true)
  })

  const withVideo = (messages: ChatMessage[]) =>
    renderToStaticMarkup(
      <ChatPanel
        messages={messages}
        input={{ value: '', onChange: () => undefined }}
        onSend={() => undefined}
        onVideo={() => undefined}
        photo="/claire.png"
      />,
    )
  const portrait = (size: number) =>
    `<span class="iv-avatar iv-avatar--photo"><img src="/claire.png" alt="" width="${size}" height="${size}"/></span>`

  it('her portrait fills its disc in the head and above each answer, decorative (D0 v35)', () => {
    const html = withVideo([{ id: 'a', from: 'ai', paragraphs: ['Bonjour.'] }])
    expect(html.includes(`<div class="iv-chat__head">${portrait(40)}<h3`)).toBe(true)
    expect(html.includes(`<p class="iv-bubble__by">${portrait(20)}Claire ${tag}</p>`)).toBe(true)
  })

  it('« Appel vidéo » is a named button in the head, and the welcome invites to the call', () => {
    const html = withVideo([{ id: 'a', from: 'ai', paragraphs: ['Bonjour.'] }])
    expect(
      html.includes(
        '<button type="button" class="iv-button iv-button--secondary iv-button--sm iv-chat__call"><span class="iv-i iv-i--sm" style="--i:var(--iv-icon-videocam)" aria-hidden="true"></span>Appel vidéo</button>',
      ),
    ).toBe(true)
    // After the opening message, the last of the thread; without the first name (no tag beside).
    expect(
      html.includes(
        `<button type="button" class="iv-chat__invite">${portrait(40)}<span class="iv-chat__invitetext"><b>Parler à l’assistante en vidéo</b><span>De vive voix, avec des sous-titres</span></span><span class="iv-chat__invitego"><span class="iv-i" style="--i:var(--iv-icon-videocam)" aria-hidden="true"></span></span></button></div>`,
      ),
    ).toBe(true)
    // It goes with the first question; the head's button stays.
    const asked = withVideo([
      { id: 'a', from: 'ai', paragraphs: ['Bonjour.'] },
      { id: 'q', from: 'user', text: 'Où en est ma souscription ?' },
    ])
    expect(asked.includes('iv-chat__invite')).toBe(false)
    expect(asked.includes('iv-chat__call')).toBe(true)
    // Without a video session, neither.
    expect(chat().includes('iv-chat__call')).toBe(false)
    expect(chat().includes('iv-chat__invite')).toBe(false)
  })

  it('the mention R11 says who she is, in the words of the brand guide', () => {
    expect(
      chat().includes(
        '<p class="iv-chat__ai">Je suis Claire, l’assistante virtuelle de 1vest, une intelligence artificielle. Mes réponses sont informatives et ne constituent pas un conseil en investissement.</p>',
      ),
    ).toBe(true)
    expect(
      chat('en').includes(
        '<p class="iv-chat__ai">I am Claire, 1vest’s virtual assistant, an artificial intelligence. My answers are for information only and do not constitute investment advice.</p>',
      ),
    ).toBe(true)
  })

  it('the video is labelled « Claire, assistante IA »', () => {
    const video = renderToStaticMarkup(<VideoFrame state="listening" />)
    expect(video.includes('<span class="iv-video__label">Claire, assistante IA</span>')).toBe(true)
    expect(
      renderToStaticMarkup(<VideoFrame state="listening" locale="en" />).includes(
        '<span class="iv-video__label">Claire, AI assistant</span>',
      ),
    ).toBe(true)
  })
  it('the feed fills the frame: the stream, or before the first sound her still picture (D0 v35)', () => {
    const still = renderToStaticMarkup(<VideoFrame state="speaking" still="/marine.png" />)
    expect(
      still.includes(
        '<div class="iv-video__feed" role="img" aria-label="Claire, l’assistante, à l’image" style="background-image:url(&quot;/marine.png&quot;)"></div><span class="iv-video__label">',
      ),
    ).toBe(true)
    expect(still.includes('iv-video__stage')).toBe(false)
    const live = renderToStaticMarkup(
      <VideoFrame state="speaking" still="/marine.png" stream={<video muted />} />,
    )
    // The stream sits in the feed, which names it.
    expect(
      live.includes(
        '<div class="iv-video__feed" role="img" aria-label="Claire, l’assistante, à l’image"><video muted=""></video></div>',
      ),
    ).toBe(true)
    expect(live.includes('marine.png')).toBe(false)
    const ended = renderToStaticMarkup(<VideoFrame state="ended" photo="/claire.png" />)
    expect(
      ended.includes(
        '<div class="iv-video__stage"><span class="iv-avatar iv-avatar--photo iv-avatar--lg"><img src="/claire.png" alt="" width="56" height="56"/></span><p><b>Session terminée</b>',
      ),
    ).toBe(true)
  })

  it('an Avatar with a photo fills its disc: named by the person, or decorative beside the name', () => {
    // React writes a preload link before the first image; the Avatar is what follows.
    const named = renderToStaticMarkup(<Avatar name="Paul Durand" src="/p.png" size="sm" />)
    expect(
      named.endsWith(
        '<span class="iv-avatar iv-avatar--sm iv-avatar--photo"><img src="/p.png" alt="Paul Durand"/></span>',
      ),
    ).toBe(true)
    const beside = renderToStaticMarkup(<Avatar name="Paul Durand" src="/p.png" decorative />)
    expect(
      beside.endsWith('<span class="iv-avatar iv-avatar--photo"><img src="/p.png" alt=""/></span>'),
    ).toBe(true)
  })
})
