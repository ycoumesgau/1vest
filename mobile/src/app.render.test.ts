// @vitest-environment happy-dom
// The shell rendered whole (`App.tsx`), its native parts replaced by plain stand-ins: what the pure
// modules cannot see is the glue between React and them. Build 8 (iOS) and 10 (Android) kept the
// launch screen forever: each render renewed the web view's handle, the shell took it for a new
// view and set the page back to « not drawn » right after the probe's answer.
import { createElement, type ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => ({
  url: 'https://investor.1vest.app/',
  views: 0,
  probes: 0,
  /** Ends the page's process of the view on screen, as the system does. */
  end: () => {},
}))

vi.mock('react-native', async () => {
  const { createElement: h, forwardRef } = await import('react')
  const host = (tag: string) =>
    forwardRef<unknown, { children?: ReactNode }>(function Host(props, ref) {
      return h('div', { 'data-tag': tag, ref }, props.children)
    })
  class Value {
    constructor(public v: number) {}
    setValue(v: number) {
      this.v = v
    }
    interpolate() {
      return this
    }
  }
  type Done = (r: { finished: boolean }) => void
  const timing = (value: Value, config: { toValue: number; duration?: number }) => {
    let timer: ReturnType<typeof setTimeout> | null = null
    return {
      start(done?: Done) {
        timer = setTimeout(() => {
          value.setValue(config.toValue)
          done?.({ finished: true })
        }, config.duration ?? 0)
      },
      stop() {
        if (timer) clearTimeout(timer)
      },
    }
  }
  const sequence = (steps: ReturnType<typeof timing>[]) => ({
    start(done?: Done) {
      const next = (i: number) => {
        const step = steps[i]
        if (!step) return done?.({ finished: true })
        step.start(() => next(i + 1))
      }
      next(0)
    },
    stop() {
      for (const step of steps) step.stop()
    },
  })
  const subscription = () => ({ remove() {} })
  return {
    View: host('View'),
    Text: host('Text'),
    Image: () => null,
    Animated: {
      View: host('Animated.View'),
      Text: host('Animated.Text'),
      Value,
      timing,
      sequence,
      loop: () => ({ start() {}, stop() {} }),
      multiply: (a: unknown) => a,
    },
    Easing: { out: (x: unknown) => x, inOut: (x: unknown) => x, ease: 0 },
    StyleSheet: { create: <T>(s: T) => s, absoluteFill: {} },
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => false,
      isScreenReaderEnabled: async () => false,
      addEventListener: subscription,
      announceForAccessibility() {},
    },
    AppState: { addEventListener: subscription, currentState: 'active' },
    BackHandler: { addEventListener: subscription },
    Keyboard: { addListener: subscription },
    Platform: { OS: 'ios', select: (o: { ios: unknown }) => o.ios },
  }
})

// The web view: its page loads in 100 ms and answers the probe as a drawn page does.
vi.mock('react-native-webview', async () => {
  const {
    createElement: h,
    forwardRef,
    useEffect,
    useImperativeHandle,
    useRef,
  } = await import('react')
  type Props = {
    onMessage?: (e: { nativeEvent: { data: string; url: string } }) => void
    onLoadStart?: (e: { nativeEvent: { url: string } }) => void
    onLoadEnd?: (e: { nativeEvent: { url: string } }) => void
    onContentProcessDidTerminate?: () => void
  }
  return {
    WebView: forwardRef<unknown, Props>(function WebView(props, ref) {
      const latest = useRef(props)
      latest.current = props
      // Rebuilt at every render (react-native-webview rebuilds it whenever React renews the ref):
      // only a view's key may tell a new view.
      useImperativeHandle(ref, () => ({
        injectJavaScript(script: string) {
          if (!script.includes('ivProbe')) return
          page.probes += 1
          setTimeout(() =>
            latest.current.onMessage?.({
              nativeEvent: { data: '{"ivProbe":"painted"}', url: page.url },
            }),
          )
        },
        goBack() {},
      }))
      useEffect(() => {
        page.views += 1
        page.end = () => latest.current.onContentProcessDidTerminate?.()
        latest.current.onLoadStart?.({ nativeEvent: { url: page.url } })
        const loaded = setTimeout(
          () => latest.current.onLoadEnd?.({ nativeEvent: { url: page.url } }),
          100,
        )
        return () => clearTimeout(loaded)
      }, [])
      return h('div', { 'data-tag': 'WebView' })
    }),
  }
})

vi.mock('react-native-safe-area-context', async () => {
  const { createElement: h } = await import('react')
  const pass = (props: { children?: ReactNode }) => h('div', null, props.children)
  return {
    SafeAreaProvider: pass,
    SafeAreaView: pass,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    initialWindowMetrics: { insets: { bottom: 34 } },
  }
})

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: { version: '0.2.0', extra: { portal: 'https://investor.1vest.app' } },
  },
}))
vi.mock('expo-secure-store', () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => {},
  deleteItemAsync: async () => {},
}))
vi.mock('expo-notifications', () => ({
  setNotificationHandler() {},
  getLastNotificationResponseAsync: async () => null,
  addNotificationResponseReceivedListener: () => ({ remove() {} }),
  getPermissionsAsync: async () => ({ status: 'undetermined' }),
}))
vi.mock('expo-linking', () => ({
  getInitialURL: async () => null,
  addEventListener: () => ({ remove() {} }),
  openURL: async () => {},
  openSettings: async () => {},
}))
vi.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove() {} }),
  getNetworkStateAsync: async () => ({ isConnected: true, isInternetReachable: true }),
}))
vi.mock('expo-navigation-bar', () => ({ NavigationBar: { setStyle() {} } }))
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }))
vi.mock('expo-device', () => ({ modelName: 'iPhone' }))
vi.mock('expo-local-authentication', () => ({
  hasHardwareAsync: async () => false,
  isEnrolledAsync: async () => false,
  supportedAuthenticationTypesAsync: async () => [],
  getEnrolledLevelAsync: async () => 0,
  authenticateAsync: async () => ({ success: false }),
}))
vi.mock('expo-haptics', () => ({}))
vi.mock('expo-sharing', () => ({}))
vi.mock('expo-file-system', () => ({}))
vi.mock('expo-crypto', () => ({}))
vi.mock('react-native-document-scanner-plugin', () => ({ default: {} }))
vi.mock('./screens/app-lock', () => ({ AppLock: () => null, Cover: () => null }))
vi.mock('./screens/scan', () => ({ Scan: () => null }))
vi.mock('./screens/offline', () => ({ Offline: () => null }))
vi.mock('./screens/unresponsive', () => ({ Unresponsive: () => null }))

// Real time, outside `act`: the shell's clock, the page and the fade run as they do on a phone.
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
/** Waits until `done` holds, 5 s at most, then lets the shell run 1.5 s more. */
async function settle(done: () => boolean) {
  for (let waited = 0; !done() && waited < 5_000; waited += 50) await wait(50)
  await wait(1_500)
}

let cleanup: (() => void) | null = null
afterEach(() => {
  cleanup?.()
  cleanup = null
  Object.assign(page, { views: 0, probes: 0, end: () => {} })
})

describe('the shell at launch', () => {
  it('lifts the launch screen once each new view shows its page drawn, and keeps it lifted', async () => {
    // `require` of the launch image, as Metro resolves it.
    const before = (globalThis as { require?: unknown }).require
    Object.assign(globalThis, { require: () => 1 })
    const { createRoot } = await import('react-dom/client')
    const { say } = await import('./texts')
    const { default: App } = await import('../App')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    cleanup = () => {
      root.unmount()
      host.remove()
      if (before === undefined) delete (globalThis as { require?: unknown }).require
      else Object.assign(globalThis, { require: before })
    }
    const launch = say('mob.launch.demo')
    root.render(createElement(App))
    await wait(20)
    expect(host.textContent).toContain(launch)
    // The page loads, answers the probe, the screen fades (200 ms); then ticks and renders go on.
    await settle(() => !host.textContent?.includes(launch))
    expect(page.views).toBe(1)
    expect(page.probes).toBeGreaterThan(0)
    expect(host.textContent).not.toContain(launch)
    // The system ends the page's process: a new view at once, covered until its page draws.
    page.end()
    await wait(50)
    expect(page.views).toBe(2)
    expect(host.textContent).toContain(launch)
    await settle(() => !host.textContent?.includes(launch))
    expect(page.views).toBe(2)
    expect(host.textContent).not.toContain(launch)
  }, 15_000)
})
