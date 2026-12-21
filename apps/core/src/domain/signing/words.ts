/**
 * An amount in words, for the subscription form (INV-54: « the amount in figures and in words »).
 * French follows the traditional spelling of a legal amount: hyphens below one hundred only,
 * « et un » in 21 to 71, « quatre-vingts » and « deux cents » plural when nothing follows,
 * « mille » invariable. English uses British usage: « one hundred and five ».
 */

const FR_UNITS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
]
const FR_TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante']

/** 0 to 99; `final`: nothing follows, so « quatre-vingts » takes its s. */
function frBelow100(n: number, final: boolean): string {
  if (n <= 16) return FR_UNITS[n] as string
  if (n < 20) return `dix-${FR_UNITS[n - 10]}`
  const ten = Math.floor(n / 10)
  const unit = n % 10
  if (ten === 7 || ten === 9) {
    const base = ten === 7 ? 'soixante' : 'quatre-vingt'
    const rest = frBelow100(10 + unit, final)
    return ten === 7 && unit === 1 ? `${base} et ${rest}` : `${base}-${rest}`
  }
  if (ten === 8)
    return unit === 0
      ? final
        ? 'quatre-vingts'
        : 'quatre-vingt'
      : `quatre-vingt-${FR_UNITS[unit]}`
  const word = FR_TENS[ten] as string
  if (unit === 0) return word
  return unit === 1 ? `${word} et un` : `${word}-${FR_UNITS[unit]}`
}

/** 0 to 999. */
function frBelow1000(n: number, final: boolean): string {
  const hundred = Math.floor(n / 100)
  const rest = n % 100
  if (hundred === 0) return frBelow100(rest, final)
  const head =
    hundred === 1 ? 'cent' : `${FR_UNITS[hundred]} ${rest === 0 && final ? 'cents' : 'cent'}`
  return rest === 0 ? head : `${head} ${frBelow100(rest, final)}`
}

function frInteger(n: number): string {
  if (n === 0) return 'zéro'
  const parts: string[] = []
  const billions = Math.floor(n / 1_000_000_000)
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000)
  const thousands = Math.floor((n % 1_000_000) / 1000)
  const rest = n % 1000
  if (billions) parts.push(`${frBelow1000(billions, true)} milliard${billions > 1 ? 's' : ''}`)
  if (millions) parts.push(`${frBelow1000(millions, true)} million${millions > 1 ? 's' : ''}`)
  // « mille » is invariable, and « cent » before it takes no s: « deux cent mille ».
  if (thousands) parts.push(thousands === 1 ? 'mille' : `${frBelow1000(thousands, false)} mille`)
  if (rest) parts.push(frBelow1000(rest, true))
  return parts.join(' ')
}

const EN_UNITS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]
const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
]

function enBelow1000(n: number): string {
  const hundred = Math.floor(n / 100)
  const rest = n % 100
  const tail =
    rest < 20
      ? (EN_UNITS[rest] as string)
      : `${EN_TENS[Math.floor(rest / 10)]}${rest % 10 ? `-${EN_UNITS[rest % 10]}` : ''}`
  if (!hundred) return tail
  return rest ? `${EN_UNITS[hundred]} hundred and ${tail}` : `${EN_UNITS[hundred]} hundred`
}

function enInteger(n: number): string {
  if (n === 0) return 'zero'
  const scales: [number, string][] = [
    [1_000_000_000, 'billion'],
    [1_000_000, 'million'],
    [1000, 'thousand'],
  ]
  const parts: string[] = []
  let left = n
  for (const [size, name] of scales) {
    const count = Math.floor(left / size)
    if (count) parts.push(`${enBelow1000(count)} ${name}`)
    left %= size
  }
  if (left) parts.push(left < 100 && parts.length ? `and ${enBelow1000(left)}` : enBelow1000(left))
  return parts.join(' ')
}

/** An amount in minor units of euros, in words: « cinquante mille euros et vingt centimes ». */
export function euroWords(cents: number, locale: 'fr' | 'en'): string {
  if (!Number.isSafeInteger(cents) || cents < 0) throw new Error('euroWords: a whole amount')
  const euros = Math.floor(cents / 100)
  const rest = cents % 100
  if (locale === 'fr') {
    // « d'euros » after « million(s) » and « milliard(s) » with nothing after them.
    const words = frInteger(euros)
    const of = /(?:million|milliard)s?$/.test(words) ? 'd’euros' : euros > 1 ? 'euros' : 'euro'
    const main = `${words} ${of}`
    return rest ? `${main} et ${frInteger(rest)} centime${rest > 1 ? 's' : ''}` : main
  }
  const main = `${enInteger(euros)} euro${euros === 1 ? '' : 's'}`
  return rest ? `${main} and ${enInteger(rest)} cent${rest === 1 ? '' : 's'}` : main
}
