import { LOCALE_COOKIE } from '@1vest/portal/server'
import { describe, expect, it } from 'vitest'
import { GET } from './route'

describe('1vest.app/en', () => {
  it('sets the English language and goes to the home page', () => {
    const response = GET(new Request('https://1vest.app/en'))
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe('https://1vest.app/')
    const cookie = response.cookies.get(LOCALE_COOKIE)
    expect(cookie?.value).toBe('en')
    expect(cookie?.httpOnly).toBe(false)
    expect(cookie?.sameSite).toBe('lax')
    expect(cookie?.secure).toBe(true)
  })
})
