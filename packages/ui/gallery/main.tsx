import type { Locale } from '@1vest/i18n'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles/index.css'
import './gallery.css'
import { cx, DemoBanner, Logo, SegmentedControl, setTheme, type ThemeName } from '../src'
import { gallerySections } from './sections'

type Width = 'desktop' | 'phone'

function readHash(): { theme: ThemeName; locale: Locale; width: Width } {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const theme = params.get('theme')
  return {
    theme: theme === 'dark' || theme === 'contrast' ? theme : 'light',
    locale: params.get('lang') === 'en' ? 'en' : 'fr',
    width: params.get('width') === 'phone' ? 'phone' : 'desktop',
  }
}

function Gallery() {
  const initial = readHash()
  const [theme, setThemeState] = useState<ThemeName>(initial.theme)
  const [locale, setLocale] = useState<Locale>(initial.locale)
  const [width, setWidth] = useState<Width>(initial.width)
  useEffect(() => {
    setTheme(theme)
    document.documentElement.lang = locale
    const params = new URLSearchParams({ theme, lang: locale, width })
    window.history.replaceState(null, '', `#${params}`)
  }, [theme, locale, width])
  const count = gallerySections.reduce((n, s) => n + s.specimens.length, 0)
  return (
    <>
      <DemoBanner locale={locale} />
      <div className={cx('gallery', width === 'phone' && 'gallery--narrow')}>
        <nav className="gallery__nav" aria-label="Sections">
          <Logo locale={locale} style={{ height: 20 }} />
          <ul>
            {gallerySections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} onClick={(e) => jump(e, section.id)}>
                  {section.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <main className="gallery__main">
          <header className="gallery__bar">
            <div>
              <h1>{'UI kit'}</h1>
              <p>{`${count} blocks, from design system D0 (v98) and passes D1 to D3. Invented people, example figures.`}</p>
            </div>
            <SegmentedControl
              label="Theme"
              value={theme}
              onChange={setThemeState}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'contrast', label: 'Contrast' },
              ]}
            />
            <SegmentedControl
              label="Language"
              value={locale}
              onChange={setLocale}
              options={[
                { value: 'fr', label: 'FR' },
                { value: 'en', label: 'EN' },
              ]}
            />
            <SegmentedControl
              label="Width"
              value={width}
              onChange={setWidth}
              options={[
                { value: 'desktop', label: 'Desktop' },
                { value: 'phone', label: '390 px' },
              ]}
            />
          </header>
          {gallerySections.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="gallery__section"
              aria-labelledby={`h-${section.id}`}
            >
              <h2 id={`h-${section.id}`}>{section.title}</h2>
              <div className="gallery__grid">
                {section.specimens.map(({ name, wide, Demo }) => (
                  <article
                    key={name}
                    className={cx(
                      'gallery__card',
                      wide && 'gallery__card--wide',
                      width === 'phone' && 'iv-compact',
                    )}
                    aria-label={name}
                  >
                    <h3>{name}</h3>
                    <div>
                      <Demo locale={locale} />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </main>
      </div>
    </>
  )
}

/** The hash holds the settings: a section link scrolls without replacing them. */
function jump(event: { preventDefault: () => void }, id: string) {
  event.preventDefault()
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

const root = document.getElementById('root')
if (root)
  createRoot(root).render(
    <StrictMode>
      <Gallery />
    </StrictMode>,
  )
