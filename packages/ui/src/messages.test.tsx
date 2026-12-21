// What the person receives (D0 v53): the e-mail as it is received and the phone's notification,
// read against D0's previews; and the glossary's search, which ignores accents and capitals.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AppIcon, EmailMessage, LockScreen, MailView, PushNotification } from './business/messages'
import { firstMatch, searchGlossary } from './helpers'

const has = (html: string, part: string) => html.includes(part)

describe('EmailMessage (D0 v53)', () => {
  const e1 = renderToStaticMarkup(
    <EmailMessage
      title="Votre lien de connexion"
      greeting="Camille Vasseur"
      action={{ label: 'Me connecter', href: '/sign-in/abc' }}
      small="Ce lien est valable 15 minutes et ne fonctionne qu’une fois."
      code={{ digits: '482913', from: 'app' }}
      ignore
    >
      <p>{'Vous venez de demander à vous connecter.'}</p>
    </EmailMessage>,
  )

  it('always on the light theme: the logo, the space, a title, the greeting, the button as a link', () => {
    expect(has(e1, '<article class="iv-mail" data-theme="light"><div class="iv-mail__card">')).toBe(
      true,
    )
    expect(
      has(
        e1,
        '<div class="iv-mail__brand"><span class="iv-cobrand__logos"><img class="iv-cobrand__ez" src="data:image/svg+xml,',
      ),
    ).toBe(true)
    expect(
      has(e1, 'alt="1vest"/></span><span class="iv-mail__app">Espace investisseurs</span></div>'),
    ).toBe(true)
    expect(
      has(
        e1,
        '<h1 class="iv-mail__title">Votre lien de connexion</h1><p>Bonjour Camille Vasseur,</p>',
      ),
    ).toBe(true)
    expect(
      has(
        e1,
        '<p class="iv-mail__action"><a class="iv-button iv-button--primary iv-mail__btn" href="/sign-in/abc">Me connecter</a></p><p class="iv-mail__small">',
      ),
    ).toBe(true)
  })

  it('E1: the code beside the link, grouped by three; the request ignored, R12, R10; no settings link', () => {
    expect(
      has(
        e1,
        `<div class="iv-mail__code"><p>Vous pouvez aussi ouvrir l’application et saisir ce code :</p><b>482 913</b></div>`,
      ),
    ).toBe(true)
    expect(has(e1, '<p class="iv-mail__sign">L’équipe 1vest</p></div><footer')).toBe(true)
    expect(
      has(
        e1,
        '<footer class="iv-mail__foot"><p>Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p><p>1vest ne vous demandera jamais',
      ),
    ).toBe(true)
    expect(
      has(
        e1,
        '<p class="iv-mail__demo"><b>Démonstration.</b> Données fictives, aucune opération réelle. 1vest est une société fictive.</p></footer>',
      ),
    ).toBe(true)
    expect(has(e1, 'Choisir mes notifications')).toBe(false)
  })

  it('E2: the code from the space, the adviser under the button, the invitation; in English too', () => {
    const e2 = (locale: 'fr' | 'en', feminine?: boolean) =>
      renderToStaticMarkup(
        <EmailMessage
          title="Invitation"
          action={{ label: 'Accepter', href: '#' }}
          code={{ digits: '615204', from: 'space' }}
          adviser={{ name: 'Julien Abadie', firm: 'Hélianthe Patrimoine', feminine }}
          ignore
          locale={locale}
        />,
      )
    expect(has(e2('fr'), 'saisissez ce code :</p><b>615 204</b>')).toBe(true)
    expect(
      has(
        e2('fr'),
        '<div class="iv-mail__contact"><span class="iv-avatar" aria-hidden="true">JA</span><p><span>Votre conseiller</span><b>Julien Abadie, Hélianthe Patrimoine</b></p></div>',
      ),
    ).toBe(true)
    expect(has(e2('fr', true), '<span>Votre conseillère</span>')).toBe(true)
    expect(has(e2('en', true), '<span>Your adviser</span>')).toBe(true)
    expect(
      has(e2('fr'), '<p>Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p>'),
    ).toBe(true)
    expect(has(e2('en'), '<p>If you did not request this, ignore this e-mail.</p>')).toBe(true)
    expect(has(e2('en'), '<span class="iv-mail__app">Investor space</span>')).toBe(true)
  })

  it('a code in a partner e-mail names the partner space; never the application, by type', () => {
    const html = renderToStaticMarkup(
      <EmailMessage
        app="partner"
        title="Votre lien de connexion"
        action={{ label: 'Me connecter', href: '#' }}
        code={{ digits: '482913', from: 'space' }}
      />,
    )
    expect(
      has(
        html,
        '<p>Si vous préférez ne pas cliquer, ouvrez l’espace partenaires vous-même et saisissez ce code :</p>',
      ),
    ).toBe(true)
    renderToStaticMarkup(
      // @ts-expect-error The partner space has no mobile application.
      <EmailMessage
        app="partner"
        title="Votre lien de connexion"
        action={{ label: 'Me connecter', href: '#' }}
        code={{ digits: '482913', from: 'app' }}
      />,
    )
  })

  it('E10: « Exemple de démonstration » under the title; the settings link last; the partner space', () => {
    const e10 = renderToStaticMarkup(
      <EmailMessage
        app="partner"
        tag
        title="Du nouveau"
        action={{ label: 'Voir le calendrier', href: '#' }}
        preferences="/settings"
        sign="ir"
        compact
        level={3}
      />,
    )
    expect(has(e10, '<article class="iv-mail iv-mail--compact" data-theme="light">')).toBe(true)
    expect(
      has(
        e10,
        '<h3 class="iv-mail__title">Du nouveau</h3><p class="iv-mail__tag">Exemple de démonstration</p>',
      ),
    ).toBe(true)
    expect(has(e10, '<span class="iv-mail__app">Espace partenaires</span>')).toBe(true)
    expect(has(e10, '<p class="iv-mail__sign">L’équipe Investor Relations</p>')).toBe(true)
    expect(
      has(
        e10,
        '<p>Vous recevez cet e-mail parce que vous avez un espace partenaires. <a href="/settings">Choisir mes notifications</a></p></footer>',
      ),
    ).toBe(true)
    // Without a request to answer, no « ignorez cet e-mail ».
    expect(has(e10, 'ignorez')).toBe(false)
  })

  it('MailView: the subject, the sender with « Démo », the address, the addressee, the time', () => {
    const view = renderToStaticMarkup(
      <MailView
        subject="Votre lien"
        address="demo.espaces@example.com"
        to="Camille Vasseur"
        time="28/11/2026 09:42"
        dateTime="2026-11-28T09:42"
      >
        <p>{'E-mail'}</p>
      </MailView>,
    )
    expect(
      has(
        view,
        '<div class="iv-mailview"><header class="iv-mailview__head"><h3 class="iv-mailview__subject">Votre lien</h3><span class="iv-appicon iv-appicon--round" aria-hidden="true"><svg',
      ),
    ).toBe(true)
    expect(
      has(
        renderToStaticMarkup(
          <MailView subject="Votre lien" address="a@example.com" to="C" time="09:42" level={2}>
            <p>{'E-mail'}</p>
          </MailView>,
        ),
        '<h2 class="iv-mailview__subject">Votre lien</h2>',
      ),
    ).toBe(true)
    expect(
      has(
        view,
        `<p class="iv-mailview__from"><b>1vest · Espace investisseurs · Démo</b><span>demo.espaces@example.com</span><span>À : Camille Vasseur</span></p><time class="iv-mailview__time" dateTime="2026-11-28T09:42">28/11/2026 09:42</time></header><p>E-mail</p></div>`,
      ),
    ).toBe(true)
  })
})

describe('PushNotification and AppIcon (D0 v53)', () => {
  it('« 1vest Démo », the time, a title and a line; the banner over another application', () => {
    const push = renderToStaticMarkup(
      <PushNotification
        title="Une pièce vous est demandée"
        text="Ouvrez l’application pour la déposer."
        time="maintenant"
      />,
    )
    expect(has(push, '<div class="iv-push"><span class="iv-appicon" aria-hidden="true"><svg')).toBe(
      true,
    )
    expect(
      has(
        push,
        '<div class="iv-push__body"><p class="iv-push__meta"><span class="iv-push__app">1vest Démo</span><time>maintenant</time></p><p class="iv-push__title">Une pièce vous est demandée</p><p class="iv-push__text">Ouvrez l’application pour la déposer.</p></div></div>',
      ),
    ).toBe(true)
    const banner = renderToStaticMarkup(
      <PushNotification banner title="T" text="L" time="08:03" locale="en" />,
    )
    expect(has(banner, '<div class="iv-push iv-push--banner">')).toBe(true)
    expect(has(banner, '<span class="iv-push__app">1vest Demo</span>')).toBe(true)
  })

  it('the E of the logo; the badge counts the actions awaited, none at zero', () => {
    const icon = renderToStaticMarkup(<AppIcon size="lg" badge={2} />)
    expect(
      has(
        icon,
        '<span class="iv-appicon iv-appicon--lg" aria-hidden="true"><svg viewBox="-60 -40 300 340" aria-hidden="true"><path d="M169.68,214.14H41.22',
      ),
    ).toBe(true)
    expect(has(icon, '</svg><span class="iv-appicon__badge">2</span></span>')).toBe(true)
    expect(has(renderToStaticMarkup(<AppIcon badge={0} />), 'iv-appicon__badge')).toBe(false)
  })
})

describe('LockScreen (D0 v53, the mock-ups of PushNotification)', () => {
  it('locked: one image named, the date, the time, then the notifications', () => {
    const lock = renderToStaticMarkup(
      <LockScreen
        label="Écran verrouillé avec une notification de 1vest Démo"
        date="samedi 28 novembre"
        clock="09:41"
      >
        <PushNotification
          title="Une pièce vous est demandée"
          text="Ouvrez l’application."
          time="maintenant"
        />
      </LockScreen>,
    )
    expect(
      lock.startsWith(
        '<div class="iv-lockscreen" role="img" aria-label="Écran verrouillé avec une notification de 1vest Démo"><p class="iv-lockscreen__date">samedi 28 novembre</p><p class="iv-lockscreen__clock">09:41</p><div class="iv-lockscreen__list"><div class="iv-push">',
      ),
    ).toBe(true)
  })

  it('app: another application in grey blocks, the banner over it; home: the icon, its badge, its name', () => {
    const app = renderToStaticMarkup(
      <LockScreen form="app" label="Autre application">
        <PushNotification banner title="T" text="L" time="maintenant" />
      </LockScreen>,
    )
    expect(
      has(
        app,
        '<div class="iv-lockscreen iv-lockscreen--app" role="img" aria-label="Autre application"><div class="iv-lockscreen__other" aria-hidden="true"><i style="width:60%"></i>',
      ),
    ).toBe(true)
    expect(app.match(/<i style/g)?.length).toBe(7)
    expect(has(app, '</div><div class="iv-push iv-push--banner">')).toBe(true)
    expect(has(app, 'iv-lockscreen__date')).toBe(false)
    const home = renderToStaticMarkup(
      <LockScreen form="home" label="Accueil" badge={2} locale="en" />,
    )
    expect(
      has(
        home,
        '<div class="iv-lockscreen iv-lockscreen--home" role="img" aria-label="Accueil"><div class="iv-lockscreen__grid"><span class="iv-lockscreen__tile" aria-hidden="true"></span>',
      ),
    ).toBe(true)
    expect(home.match(/iv-lockscreen__tile/g)?.length).toBe(7)
    expect(
      has(
        home,
        '<span class="iv-lockscreen__app"><span class="iv-appicon iv-appicon--lg" aria-hidden="true">',
      ),
    ).toBe(true)
    expect(
      has(
        home,
        '<span class="iv-appicon__badge">2</span></span><span>1vest Demo</span></span></div></div>',
      ),
    ).toBe(true)
  })
})

describe('The glossary’s search (D0 v53)', () => {
  const terms = [
    { key: 'a', term: 'Appel de fonds', definition: 'Demande de versement.' },
    {
      key: 'c',
      term: 'Centralisation',
      definition: 'Transformés en parts, à la valeur de la part.',
    },
    { key: 'r', term: 'Période de blocage', definition: 'Aucun rachat.' },
    { key: 'v', term: 'Valeur liquidative', definition: 'Prix d’une part, à partir de la valeur.' },
  ]

  it('the names first, then the definitions, each in the glossary’s order; empty gives them all', () => {
    expect(searchGlossary(terms, 'valeur').map((entry) => entry.key)).toEqual(['v', 'c'])
    expect(searchGlossary(terms, '  ').map((entry) => entry.key)).toEqual(['a', 'c', 'r', 'v'])
    expect(searchGlossary(terms, 'rendement')).toEqual([])
  })

  it('accents and capitals ignored, the match kept as written', () => {
    expect(searchGlossary(terms, 'periode').map((entry) => entry.key)).toEqual(['r'])
    expect(firstMatch('Période de blocage', 'PERIODE')).toEqual({
      before: '',
      match: 'Période',
      after: ' de blocage',
    })
    // A letter written as two code points (e + combining accent) stays whole in the match.
    expect(firstMatch('Période', 'per')).toEqual({ before: '', match: 'Pér', after: 'iode' })
    expect(firstMatch('Valeur liquidative', 'liquid')).toEqual({
      before: 'Valeur ',
      match: 'liquid',
      after: 'ative',
    })
    expect(firstMatch('Rachat', 'z')).toBe(undefined)
    // An accent written apart stays with its letter, inside the mark.
    expect(firstMatch('Pe\u0301riode', 'pe')).toEqual({
      before: '',
      match: 'Pe\u0301',
      after: 'riode',
    })
    // A character of two code units (an emoji) moves nothing after it.
    expect(firstMatch('a\u{1F600}b', 'b')).toEqual({ before: 'a\u{1F600}', match: 'b', after: '' })
    expect(firstMatch('\u{1F600}b', '\u{1F600}')).toEqual({
      before: '',
      match: '\u{1F600}',
      after: 'b',
    })
    // « œ » reads as « oe ».
    expect(firstMatch('Mise en œuvre', 'oeuvre')).toEqual({
      before: 'Mise en ',
      match: 'œuvre',
      after: '',
    })
    expect(firstMatch('Cœur', 'COEUR')?.match).toBe('Cœur')
    // A search that starts or stops inside « œ » or « æ » marks the whole character.
    expect(firstMatch('Œuvre', 'o')).toEqual({ before: '', match: 'Œ', after: 'uvre' })
    expect(firstMatch('cœur', 'co')).toEqual({ before: '', match: 'cœ', after: 'ur' })
    expect(firstMatch('cœur', 'eur')).toEqual({ before: 'c', match: 'œur', after: '' })
    expect(firstMatch('Æther', 'AETHER')?.match).toBe('Æther')
  })

  it('for every search a text holds: the three parts give the text back, the mark holds it', () => {
    const corpus = [
      'Mise en œuvre',
      'Cœur de métier',
      'Æther',
      'Pe\u0301riode de blocage',
      'a\u{1F600}b c\u0327a',
      'Valeur liquidative',
    ]
    const fold = (text: string) =>
      text
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .toLowerCase()
        .replace(/œ/g, 'oe')
        .replace(/æ/g, 'ae')
    let checked = 0
    for (const text of corpus) {
      const folded = fold(text)
      for (let i = 0; i < folded.length; i += 1) {
        for (let j = i + 1; j <= folded.length; j += 1) {
          const query = folded.slice(i, j)
          if (!query.trim()) continue
          const found = firstMatch(text, query)
          const whole = found && found.before + found.match + found.after === text
          const holds = found && fold(found.match).includes(fold(query.trim()))
          if (!whole || !holds) throw new Error(`${text} / ${query}: ${JSON.stringify(found)}`)
          checked += 1
        }
      }
    }
    expect(checked > 300).toBe(true)
  })
})
