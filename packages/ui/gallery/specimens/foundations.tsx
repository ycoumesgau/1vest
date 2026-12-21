import { useState } from 'react'
import { Button, color, duration, easing, Icon, iconNames, Logo } from '../../src'
import type { Section } from '../types'

const swatches = Object.entries(color) as [string, string][]

function Motion() {
  const [run, setRun] = useState(0)
  return (
    <div className="iv-vstack">
      <div className="iv-hstack">
        <Button size="sm" icon="play" onClick={() => setRun((n) => n + 1)}>
          {'Replay'}
        </Button>
      </div>
      <div key={run} className="iv-hstack iv-anim-stagger">
        {['iv-anim-fade', 'iv-anim-enter', 'iv-anim-pop'].map((name) => (
          <span key={name} className={`iv-badge iv-badge--info ${name}`}>
            {name}
          </span>
        ))}
      </div>
      <table className="gallery-tokens">
        <tbody>
          {Object.entries(duration).map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{`duration.${name}`}</th>
              <td>
                <code>{String(value)}</code>
              </td>
            </tr>
          ))}
          {Object.entries(easing).map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{`easing.${name}`}</th>
              <td>
                <code>{String(value)}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export const foundationSections: Section[] = [
  {
    id: 'foundations',
    title: 'Foundations',
    specimens: [
      {
        name: 'Colours',
        covers: [],
        wide: true,
        Demo: () => (
          <ul className="gallery-swatches">
            {swatches.map(([name, value]) => (
              <li key={name}>
                <span style={{ background: value }} />
                <code>{name}</code>
              </li>
            ))}
          </ul>
        ),
      },
      { name: 'Motion', covers: [], wide: true, Demo: Motion },
      {
        name: 'Icon',
        covers: ['Icon', 'Logo'],
        wide: true,
        Demo: ({ locale }) => (
          <div className="iv-vstack">
            <div className="iv-hstack">
              <Logo locale={locale} style={{ height: 24 }} />
              <span className="gallery-ink">
                <Logo onDark locale={locale} style={{ height: 24 }} />
              </span>
            </div>
            <ul className="gallery-icons">
              {iconNames.map((name) => (
                <li key={name}>
                  <Icon name={name} />
                  <code>{name}</code>
                </li>
              ))}
            </ul>
          </div>
        ),
      },
    ],
  },
]
