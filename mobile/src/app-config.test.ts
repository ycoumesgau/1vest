// The app's identity (owner, 2026-12-01, #375) and its universal links on the portal it loads.
import { describe, expect, it, vi } from 'vitest'
import config from '../app.config'
import eas from '../eas.json'
import en from './generated/locales/en.json'
import fr from './generated/locales/fr.json'
import { catalogues } from './generated/texts'

// A sentinel for the generated texts: the display name must come from the key, not a literal.
vi.mock('./generated/system.json', () => ({
  default: { appName: 'SENTINEL-NAME', faceIdUsage: 'x', cameraUsage: 'y', microphoneUsage: 'MIC' },
}))

describe('the app’s configuration', () => {
  it('is the owner’s app', () => {
    expect(config.owner).toBe('onevest-app')
    expect(config.ios?.bundleIdentifier).toBe('app.onevest.demo')
    // The same identifier on Google Play.
    expect(config.android?.package).toBe('app.onevest.demo')
    // No identifier of another app is kept: EAS finds the App Store record by the bundle id.
    expect('ascAppId' in eas.submit.production.ios).toBe(false)
  })

  it('takes the EAS project from the environment, and invents none', async () => {
    expect(config.extra?.eas).toBeUndefined()
    vi.stubEnv('EAS_PROJECT_ID', '0123abcd-0123-4abc-8def-0123456789ab')
    vi.resetModules()
    const fresh = (await import('../app.config')).default
    expect(fresh.extra?.eas?.projectId).toBe('0123abcd-0123-4abc-8def-0123456789ab')
    vi.unstubAllEnvs()
  })

  it('keeps an ASCII project name, and shows the key’s name under the icon', () => {
    // Xcode's target is named from it: an accent breaks EAS's signing step.
    expect(/^[A-Za-z ]+$/.test(config.name)).toBe(true)
    expect(config.ios?.infoPlist?.CFBundleDisplayName).toBe('SENTINEL-NAME')
  })

  it('declares universal links for the one portal it trusts', () => {
    const portal = new URL(String(config.extra?.portal))
    expect(portal.protocol).toBe('https:')
    expect(config.ios?.associatedDomains).toEqual([`applinks:${portal.host}`])
    // Android's App Links: the portal's host only, over https, verified.
    expect(config.android?.intentFilters).toEqual([
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: portal.host }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ])
  })

  it('declares the microphone on both phones, its question from the key (#714)', () => {
    expect(config.ios?.infoPlist?.NSMicrophoneUsageDescription).toBe('MIC')
    expect(config.android?.permissions?.includes('android.permission.RECORD_AUDIO')).toBe(true)
    // WebRTC's audio routing (the speaker during the call) needs it on Android.
    expect(config.android?.permissions?.includes('android.permission.MODIFY_AUDIO_SETTINGS')).toBe(
      true,
    )
    expect([fr.ios.NSMicrophoneUsageDescription, en.ios.NSMicrophoneUsageDescription]).toEqual([
      catalogues.fr['mob.system.microphone_usage'],
      catalogues.en['mob.system.microphone_usage'],
    ])
  })

  it('hides the app-switcher snapshot on Android (MOB-01)', () => {
    expect((config.plugins ?? []).includes('./plugins/hide-recents.js')).toBe(true)
  })

  it('names the app on Android from the key, in both languages', () => {
    expect([fr.android.app_name, en.android.app_name]).toEqual([
      catalogues.fr['mob.system.app_name'],
      catalogues.en['mob.system.app_name'],
    ])
  })
})
