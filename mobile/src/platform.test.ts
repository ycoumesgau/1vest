// What differs on Android (#375).
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const phone = { OS: 'ios', push: false }
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return phone.OS
    },
  },
}))
vi.mock('./config', () => ({
  get ANDROID_PUSH() {
    return phone.push
  },
}))

const {
  asksNotifications,
  bandColour,
  bandEdges,
  buttonsColour,
  keyboardEvents,
  pageNav,
  pushOffered,
  shellOver,
  webDeceleration,
} = await import('./platform')

beforeEach(() => {
  phone.OS = 'ios'
  phone.push = false
})

describe('the notifications question', () => {
  it('is asked once on the iPhone, while undecided', () => {
    expect([
      asksNotifications(false, 'undetermined'),
      asksNotifications(true, 'undetermined'),
      asksNotifications(false, 'granted'),
    ]).toEqual([true, false, false])
  })

  it('is asked on Android only in a build with its push service', () => {
    phone.OS = 'android'
    expect([pushOffered(), asksNotifications(false, 'undetermined')]).toEqual([false, false])
    phone.push = true
    expect([pushOffered(), asksNotifications(false, 'undetermined')]).toEqual([true, true])
  })
})

describe('the web view’s edges', () => {
  it('reach the screen’s bottom on both systems', () => {
    expect(bandEdges()).toEqual([])
    phone.OS = 'android'
    expect(bandEdges()).toEqual([])
    // Above Android's three buttons the shell keeps its band, so that they show (owner, 02/12).
    expect(bandEdges('buttons')).toEqual(['bottom'])
  })

  it('keep the band in the page’s theme, its buttons readable on it (D0 v112)', () => {
    expect([bandColour('light'), bandColour('dark')]).toEqual(['#f4f3f1', '#121417'])
    // `setStyle` names the buttons' colour: dark buttons on light, light ones on dark.
    expect([
      buttonsColour('light'),
      buttonsColour('dark'),
      buttonsColour('dark', 'light'),
      buttonsColour('light', 'dark'),
    ]).toEqual(['dark', 'light', 'dark', 'light'])
    // The shell's screens over the band, the topmost first.
    const none = { cover: false, locked: false, asking: false, scanning: false, offline: false }
    expect([
      shellOver(none),
      shellOver({ ...none, scanning: true }),
      shellOver({ ...none, scanning: true, locked: true }),
      shellOver({ ...none, offline: true }),
      shellOver({ ...none, offline: true, scanning: true }),
      shellOver({ ...none, cover: true }),
      shellOver({ ...none, asking: true }),
    ]).toEqual([null, 'light', 'light', 'light', 'light', 'light', 'light'])
    const app = readFileSync(join(__dirname, '../App.tsx'), 'utf8')
    expect(
      [
        'const theme = sessionTheme(event.nativeEvent, PORTAL)',
        "setPageTheme('light')",
        "if (Platform.OS === 'android') NavigationBar.setStyle(buttons)",
        'const buttons = buttonsColour(pageTheme, over)',
        "style={[styles.fill, nav === 'buttons' && { backgroundColor: bandColour(pageTheme) }]}",
        'edges={bandEdges(nav)}',
      ].map((part) => app.includes(part)),
    ).toEqual([true, true, true, true, true, true])
    const config = readFileSync(join(__dirname, '../app.config.ts'), 'utf8')
    expect(config.includes("['expo-navigation-bar', { enforceContrast: false }]")).toBe(true)
  })

  it('are the ones the shell’s web view takes, with no inset added and nothing painted under it', () => {
    const app = readFileSync(join(__dirname, '../App.tsx'), 'utf8')
    expect([
      app.includes("<SafeAreaView style={styles.root} edges={['top']}>"),
      app.includes('contentInsetAdjustmentBehavior="never"'),
      app.includes("web: { flex: 1, backgroundColor: 'transparent' },"),
    ]).toEqual([true, true, true])
  })

  it('say Android’s three buttons from the bottom inset, never the gesture bar nor an iPhone', () => {
    phone.OS = 'android'
    const android = [pageNav(48), pageNav(40), pageNav(24), pageNav(undefined)]
    phone.OS = 'ios'
    // Unknown on Android: the band, never the page under the buttons.
    expect([...android, pageNav(48), pageNav(undefined)]).toEqual([
      'buttons',
      'buttons',
      null,
      'buttons',
      null,
      null,
    ])
  })

  it('are told to the page, and the keyboard with them, by the events of each system', () => {
    const app = readFileSync(join(__dirname, '../App.tsx'), 'utf8')
    expect(
      [
        'const systemBottom = initialWindowMetrics?.insets.bottom',
        'const nav = pageNav(systemBottom)',
        'const edges = pageEdges(PORTAL, pageSafeBottom(systemBottom, nav), nav)',
        'injectedJavaScriptBeforeContentLoaded={edges}',
        'loaded.current = true\n                web.current?.injectJavaScript(edges)',
        'keyboardEvents().map(({ event, open }) =>',
        'Keyboard.addListener(event, () => web.current?.injectJavaScript(keyboardTo(PORTAL, open))),',
      ].map((part) => app.includes(part)),
    ).toEqual([true, true, true, true, true, true, true])
    expect(keyboardEvents()).toEqual([
      { event: 'keyboardWillShow', open: true },
      { event: 'keyboardWillHide', open: false },
    ])
    phone.OS = 'android'
    expect(keyboardEvents()).toEqual([
      { event: 'keyboardDidShow', open: true },
      { event: 'keyboardDidHide', open: false },
    ])
  })
})

describe('the web view’s scroll deceleration', () => {
  it('is iOS’s « normal » on the iPhone, and nothing on Android, whose web view takes a number', () => {
    phone.OS = 'ios'
    const ios = webDeceleration()
    phone.OS = 'android'
    expect([ios, webDeceleration()]).toEqual(['normal', undefined])
  })

  it('is what the shell gives its web view, never a string of its own', () => {
    const app = readFileSync(join(__dirname, '../App.tsx'), 'utf8')
    expect(app.includes('decelerationRate={webDeceleration()}')).toBe(true)
    expect(/decelerationRate="/.test(app)).toBe(false)
  })
})
