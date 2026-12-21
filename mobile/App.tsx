// The mobile shell (investor PRD 11): the investor portal at phone width in a web view, and what
// only the phone does: the Face ID lock (MOB-01), the two questions (MOB-02), the scan (MOB-03), the
// Face ID of a signature (MOB-04, its sheet drawn by the portal), offline (MOB-05), notifications,
// the share sheet and haptics. The shell never holds the session nor calls `core`: the portal does,
// from what the bridge tells it.

import * as Device from 'expo-device'
import * as Linking from 'expo-linking'
import { NavigationBar } from 'expo-navigation-bar'
import * as Network from 'expo-network'
import * as Notifications from 'expo-notifications'
import { StatusBar } from 'expo-status-bar'
import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  AppState,
  BackHandler,
  Keyboard,
  Platform,
  StyleSheet,
  View,
} from 'react-native'
import {
  initialWindowMetrics,
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import type {
  ShouldStartLoadRequest,
  WebViewNavigationEvent,
  WebViewOpenWindowEvent,
} from 'react-native-webview/lib/WebViewTypes'
import { onBack } from './src/back'
import { goTo, keyboardTo, pageEdges, received, sessionTheme, signOut, toPage } from './src/bridge'
import { PORTAL, VERSION } from './src/config'
import {
  answerBiometric,
  type FaceIdEffects,
  onSignedIn,
  turnOff,
  turnOn,
} from './src/face-id-flow'
import { away, uncovered as isUncovered, MEDIA, sayBackInFront } from './src/front'
import {
  type Act,
  challengeAct,
  SHELL_MARKER,
  type ShellMessage,
  type WebMessage,
} from './src/generated/grammar'
import type { TextKey } from './src/generated/texts'
import { FOCUS_HEADING, launchCovers, launchEnd } from './src/launch'
import { atSignIn, decide, decideFrame, linkedPath } from './src/links'
import { initial, type LockEvent, type LockState, lock } from './src/lock'
import { biometricsReady, confirm } from './src/native/biometrics'
import { haptic } from './src/native/haptics'
import {
  askPermission,
  notificationPath,
  permission,
  pushToken,
  showInForeground,
} from './src/native/push'
import { shareDocument } from './src/native/share'
import { dropSigningKey, newSigningKey, prove } from './src/native/signing'
import { type Choices, defaults, readChoices, writeChoices } from './src/native/store'
import {
  asksNotifications,
  bandColour,
  bandEdges,
  buttonsColour,
  keyboardEvents,
  type PageTheme,
  pageNav,
  pageSafeBottom,
  pushOffered,
  shellOver,
  webDeceleration,
} from './src/platform'
import {
  PROBE,
  type ReviveEvent,
  readProbe,
  reloadAt,
  revive,
  reviveInitial,
  serverFailed,
} from './src/revive'
import { AppLock, Cover } from './src/screens/app-lock'
import { Launch } from './src/screens/launch'
import { Offline } from './src/screens/offline'
import { Scan } from './src/screens/scan'
import { Unresponsive } from './src/screens/unresponsive'
import { secretToSend } from './src/secret'
import { colour } from './src/theme'

showInForeground()

type Ask = 'faceid' | 'notifications' | null
type ScanAsked = { id: string; pages: number; step: string } | null

export default function App() {
  const web = useRef<{ injectJavaScript: (script: string) => void; goBack: () => void } | null>(
    null,
  )
  // Whether the portal has a page to go back to (Android's back button, `src/back.ts`).
  const canGoBack = useRef(false)
  const [choices, setChoicesState] = useState<Choices | null>(null)
  const latest = useRef<Choices>(defaults)
  const [state, dispatch] = useReducer((s: LockState, e: LockEvent) => lock(s, e), initial)
  const [ask, setAsk] = useState<Ask>(null)
  const [scan, setScan] = useState<ScanAsked>(null)
  const [busy, setBusy] = useState(false)
  const [cover, setCover] = useState(false)
  const [offline, setOffline] = useState(false)
  /** MOB-05 bis, the space not answering (`src/revive.ts`): shown, or shown while a try runs. */
  const [unresponsive, setUnresponsive] = useState<'idle' | 'trying' | null>(null)
  // The launch screen, until the page of the view on screen shows itself drawn (`src/revive.ts`).
  const [launching, setLaunching] = useState(true)
  const launchingRef = useRef(true)
  launchingRef.current = launching
  // The launch screen on screen, its fade included; and the web view's progress for its bar.
  const [veil, setVeil] = useState(true)
  const [loadProgress, setLoadProgress] = useState(0)
  const veilGone = useCallback(() => setVeil(false), [])
  const [reload, setReload] = useState(0)
  /** The address the web view opens: the portal, or where the page was when it is loaded again. */
  const [start, setStart] = useState(PORTAL)
  const [pageTheme, setPageTheme] = useState<PageTheme>('light')
  const pending = useRef<string | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state
  const scanRef = useRef(scan)
  scanRef.current = scan
  const loadFailed = useRef(false)
  /** The first page has loaded: a link or a notification can open its screen. */
  const loaded = useRef(false)
  /** Whether a lock, a question, a scan, offline or the switcher's cover hides the page. */
  const coveredRef = useRef(true)
  /** The app left the front (the phone's settings, the switcher): say `app.active` on return. */
  const wasAway = useRef(false)
  // A blank page drawn again (`src/revive.ts`): its machine, the views mounted and where the page
  // was.
  const machine = useRef(reviveInitial)
  const views = useRef(0)
  /** The view the machine was last told of: a key, never the web view's handle, which a render renews. */
  const mounted = useRef(-1)
  const lastUrl = useRef<string | null>(null)
  const offlineRef = useRef(false)
  offlineRef.current = offline

  const setChoices = useCallback((change: Partial<Choices>) => {
    const next = { ...latest.current, ...change }
    latest.current = next
    setChoicesState(next)
    void writeChoices(next)
  }, [])

  const send = useCallback((message: ShellMessage) => {
    web.current?.injectJavaScript(toPage(message, PORTAL))
  }, [])

  /** What the shell knows of the phone; `signingKey` once, right after it is drawn. */
  const device = useCallback(
    async (signingKey?: string | null) => {
      const c = latest.current
      const ready = await biometricsReady()
      const allowed = await permission()
      const on = allowed === 'granted' && c.notifications
      const secret = secretToSend(signingKey, ready, c.faceId)
      send({
        type: 'device',
        version: VERSION,
        platform: Platform.OS === 'android' ? 'android' : 'ios',
        label: Device.modelName ?? null,
        faceId: !ready ? 'unavailable' : c.faceId ? 'on' : 'off',
        notifications: allowed === 'denied' ? 'denied' : on ? 'on' : 'off',
        pushToken: on ? await pushToken() : null,
        ...(secret ? { signingKey: secret } : {}),
      })
    },
    [send],
  )

  const open = useCallback((path: string) => {
    web.current?.injectJavaScript(goTo(PORTAL, path))
  }, [])

  /** A link or a notification names a path: opened now, or after the lock. */
  const follow = useCallback(
    (path: string | null) => {
      if (!path) return
      if (stateRef.current.phase === 'open' && loaded.current) open(path)
      else pending.current = path
    },
    [open],
  )
  /** A new web view, where the page was: whatever state the old one was in. */
  const remount = useCallback(() => {
    loaded.current = false
    setLoadProgress(0)
    views.current += 1
    setStart(reloadAt(lastUrl.current, PORTAL))
    setReload(views.current)
  }, [])

  /** An event for the machine of `src/revive.ts`, and its effect. */
  const watch = useCallback(
    (event: ReviveEvent) => {
      const step = revive(machine.current, event)
      machine.current = step.state
      setUnresponsive(step.state.screen)
      setLaunching(!step.state.shown)
      // A new view not yet drawn, neither MOB-05 bis nor MOB-05 shown: the launch screen covers it.
      if (launchCovers(step.state.shown, step.state.screen, offlineRef.current)) setVeil(true)
      if (step.effect === 'probe') web.current?.injectJavaScript(PROBE)
      else if (step.effect === 'reload') remount()
    },
    [remount],
  )

  /**
   * The web view's handle. React gives a new one whenever the callback or a render renews it, so a
   * new view is told by its key (`reload`, from `views`), never by the handle: told on every render,
   * the machine took each one for a new view not yet drawn, and the launch screen never lifted.
   */
  const attach = useCallback(
    (view: { injectJavaScript: (script: string) => void; goBack: () => void } | null) => {
      web.current = view
      // Each new view must show its page drawn (`src/revive.ts`).
      if (!view || mounted.current === views.current) return
      mounted.current = views.current
      watch({ type: 'mounted', view: views.current, at: Date.now() })
    },
    [watch],
  )

  // Its clock: every second while the app runs (timers rest in the background).
  useEffect(() => {
    const clock = setInterval(
      () => watch({ type: 'tick', at: Date.now(), offline: offlineRef.current }),
      1000,
    )
    return () => clearInterval(clock)
  }, [watch])

  /** The system ended the page's process of the view `view`: nothing can be sent to it any more. */
  const ended = useCallback(
    (view: number) => {
      if (view === views.current) loaded.current = false
      watch({ type: 'ended', view, at: Date.now() })
    },
    [watch],
  )

  // The choices, then the lock at launch.
  useEffect(() => {
    void readChoices().then((read) => {
      latest.current = read
      setChoicesState(read)
      dispatch({
        type: 'start',
        guard: {
          faceId: read.faceId,
          signedIn: read.signedIn,
          lockedOut: read.lockedOut,
          failures: read.failures,
        },
      })
    })
  }, [])

  // The app switcher shows the cover; five minutes away lock again.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (now) => {
      wasAway.current = away(wasAway.current, { app: now })
      const c = latest.current
      if (now === 'active') {
        setCover(false)
        dispatch({
          type: 'foreground',
          at: Date.now(),
          guard: { faceId: c.faceId, signedIn: c.signedIn },
        })
      } else {
        coveredRef.current = true
        setCover(true)
        if (now === 'background') dispatch({ type: 'background', at: Date.now() })
      }
    })
    return () => sub.remove()
  }, [])

  // Offline (MOB-05), and back when the connection is.
  useEffect(() => {
    const sub = Network.addNetworkStateListener((net) => {
      const down = net.isConnected === false || net.isInternetReachable === false
      // Back online: the page loaded again where it was.
      if (offlineRef.current && !down) remount()
      offlineRef.current = down
      setOffline(down)
    })
    return () => sub.remove()
  }, [remount])

  // Links to the app and notifications open their screen (rule 3).
  useEffect(() => {
    void Linking.getInitialURL().then((url) => follow(linkedPath(url, PORTAL)))
    void Notifications.getLastNotificationResponseAsync().then((r) =>
      follow(notificationPath(r, PORTAL)),
    )
    const links = Linking.addEventListener('url', ({ url }) => follow(linkedPath(url, PORTAL)))
    const taps = Notifications.addNotificationResponseReceivedListener((r) =>
      follow(notificationPath(r, PORTAL)),
    )
    return () => {
      links.remove()
      taps.remove()
    }
  }, [follow])

  const unlock = useCallback(async () => {
    setBusy(true)
    const outcome = await confirm('mob.system.unlock')
    setBusy(false)
    if (outcome === 'ok') {
      dispatch({ type: 'unlocked' })
      haptic('success')
      const path = pending.current
      pending.current = null
      if (path && loaded.current) open(path)
      else if (path) pending.current = path
    } else if (outcome === 'failed' || outcome === 'lockout') {
      dispatch({ type: 'failed', lockout: outcome === 'lockout' })
      haptic('error')
    } else if (outcome === 'unavailable') {
      // Face ID was removed from the phone, or its permission: the e-mail code, as after three
      // failures, and Face ID is no longer chosen (it could never be turned off otherwise).
      setChoices({ faceId: false })
      dispatch({ type: 'failed', lockout: true })
    }
  }, [open, setChoices])

  // The lock asks Face ID as soon as it shows, in the foreground.
  const asked = useRef(false)
  useEffect(() => {
    if (state.phase !== 'locked') {
      asked.current = false
      return
    }
    if (asked.current || cover || AppState.currentState !== 'active') return
    asked.current = true
    void unlock()
  }, [state.phase, cover, unlock])

  // The failures are kept on the phone: a relaunch gives no new tries.
  useEffect(() => {
    const c = latest.current
    const lockedOut = state.phase === 'failures' || (c.lockedOut && state.phase !== 'open')
    if (c.failures !== state.failures || c.lockedOut !== lockedOut)
      setChoices({ failures: state.failures, lockedOut })
  }, [state.phase, state.failures, setChoices])

  /**
   * « Se connecter avec un code », and after three failures: the portal's sign-out, then its
   * sign-in by e-mail. The lock stays until the sign-in page shows (`reached`), never on the
   * page's word.
   */
  const signInAgain = useCallback(() => {
    setChoices({ signedIn: false, lockedOut: true })
    web.current?.injectJavaScript(signOut(PORTAL))
  }, [setChoices])

  /**
   * A page of the top frame has loaded: on the portal's sign-in page, nothing is left to lock.
   * On a finished load, not a started one: the portal sends a signed-in viewer of `/connexion`
   * back to the space.
   */
  const reached = useCallback(
    (url: string) => {
      if (!atSignIn(url, PORTAL)) return
      // Signed out, the portal shows its light theme.
      setPageTheme('light')
      const c = latest.current
      if (c.lockedOut || c.signedIn) setChoices({ lockedOut: false, signedIn: false })
      if (stateRef.current.phase !== 'open') dispatch({ type: 'released' })
    },
    [setChoices],
  )

  /** The phone's effects of Face ID's decisions (`src/face-id-flow.ts`). */
  const faceIdEffects = useCallback(
    (prompt: TextKey, act: TextKey = 'mob.system.signature'): FaceIdEffects => ({
      confirm: () => confirm(prompt),
      ready: biometricsReady,
      draw: newSigningKey,
      drop: dropSigningKey,
      prove: (message) => prove(message, act),
      setFaceId: (on) => setChoices({ faceId: on }),
      sendDevice: (key) => device(key),
      haptic,
    }),
    [device, setChoices],
  )

  /** Busy while Face ID's own prompt is up. */
  const confirming = useCallback(
    (fx: FaceIdEffects): FaceIdEffects => ({
      ...fx,
      confirm: async () => {
        setBusy(true)
        const outcome = await fx.confirm()
        setBusy(false)
        return outcome
      },
    }),
    [],
  )

  /** Face ID is turned off only after a Face ID: a page cannot turn it off for someone else. */
  const turnFaceIdOff = useCallback(async () => {
    if (await turnOff(confirming(faceIdEffects('mob.system.disable'))))
      dispatch({ type: 'released' })
  }, [confirming, faceIdEffects])

  const turnFaceIdOn = useCallback(async () => {
    await turnOn({
      ...confirming(faceIdEffects('mob.system.enable')),
      setFaceId: (on) => {
        setChoices({ faceIdAsked: true, faceId: on })
        setAsk(null)
      },
    })
  }, [confirming, faceIdEffects, setChoices])

  const turnNotificationsOn = useCallback(async () => {
    // An Android build without Firebase asks nothing: a « yes » would bring no notification.
    if (!pushOffered()) {
      setChoices({ notificationsAsked: true, notifications: false })
      setAsk(null)
      await device()
      return
    }
    setBusy(true)
    const now = await permission()
    const allowed = now === 'undetermined' ? await askPermission() : now
    setBusy(false)
    if (now === 'denied') await Linking.openSettings()
    setChoices({ notificationsAsked: true, notifications: allowed === 'granted' })
    setAsk(null)
    await device()
  }, [device, setChoices])

  const route = useCallback((request: ShouldStartLoadRequest | { url: string }) => {
    const url = request.url
    // A frame inside the page (the fund's video) loads or not; it never opens the browser.
    if ('isTopFrame' in request && request.isTopFrame === false)
      return decideFrame(url, PORTAL) === 'load'
    const decision = decide(url, PORTAL)
    if (decision === 'load') return true
    if (decision === 'share') void shareDocument(url)
    // A scheme no app of the phone takes (`webcal:` on an Android without a calendar app) is
    // dropped: the page stays as it is.
    else if (decision === 'browser') Linking.openURL(url).catch(() => {})
    return false
  }, [])

  const onMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      // The probe's answer (`src/revive.ts`), read even under the lock: it is no act.
      const answer = readProbe(event.nativeEvent, PORTAL)
      if (answer) {
        watch({ type: 'answer', state: answer, at: Date.now() })
        return
      }
      // The page's theme, for the band under Android's buttons, even under the lock (D0 v112).
      const theme = sessionTheme(event.nativeEvent, PORTAL)
      if (theme) setPageTheme(theme)
      const message: WebMessage | null = received(event.nativeEvent, PORTAL, coveredRef.current)
      if (!message) return
      const c = latest.current
      switch (message.type) {
        case 'session':
          // The page can say it is signed in; only the sign-in page itself says it is not
          // (`reached`), so that no page can switch the lock off.
          if (!message.signedIn) return
          if (!c.signedIn) {
            setChoices({ signedIn: true })
            // A new session: `core` dropped the former secret with its session, so a new one.
            await onSignedIn(c.signedIn, c.faceId, faceIdEffects('mob.system.enable'))
          }
          if (!c.faceIdAsked && (await biometricsReady())) setAsk('faceid')
          return
        case 'scan.request':
          if (scanRef.current) send({ type: 'scan.cancelled', id: message.id })
          else setScan({ id: message.id, pages: message.pages, step: message.step })
          return
        case 'biometric.request': {
          // Reading the secret is the Face ID prompt; the proof is its HMAC over the message.
          const act = challengeAct(message.message)
          const fx = faceIdEffects('mob.system.signature', PROMPTS[act ?? 'sign'])
          send(await answerBiometric(message.id, message.message, c.faceId, fx))
          return
        }
        case 'push.ask':
          if (asksNotifications(c.notificationsAsked, await permission())) setAsk('notifications')
          else await device()
          return
        case 'device.ask':
          await device()
          return
        case 'settings':
          if (message.faceId === true && !c.faceId) await turnFaceIdOn()
          else if (message.faceId === false && c.faceId) await turnFaceIdOff()
          if (message.notifications === true) await turnNotificationsOn()
          else if (message.notifications === false) setChoices({ notifications: false })
          await device()
          return
        case 'link.open':
          // The same rules as a tap on a link: the portal stays in the view, a document is shared.
          if (route({ url: message.url })) follow(linkedPath(message.url, PORTAL))
          return
        case 'haptic':
          haptic(message.kind)
          return
        case 'settings.open':
          // « Ouvrir les réglages » (D1 v267): the app's page, where the microphone is allowed.
          await Linking.openSettings().catch(() => {})
          return
      }
    },
    [
      device,
      faceIdEffects,
      follow,
      route,
      send,
      setChoices,
      watch,
      turnFaceIdOff,
      turnFaceIdOn,
      turnNotificationsOn,
    ],
  )

  const later = () => {
    setChoices(ask === 'faceid' ? { faceIdAsked: true } : { notificationsAsked: true })
    setAsk(null)
    void device()
  }
  const cancelScan = () => {
    if (scan) send({ type: 'scan.cancelled', id: scan.id })
    setScan(null)
  }
  const backState = {
    later,
    cancelScan,
    scan: scan !== null,
    ask: ask !== null,
    phase: state.phase,
    offline: offline || unresponsive !== null,
    cover,
  }
  const backRef = useRef(backState)
  backRef.current = backState

  // Android's back button: the portal's previous page, a scan cancelled, a question for later.
  useEffect(() => {
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      const now = backRef.current
      const action = onBack({
        scan: now.scan,
        ask: now.ask,
        phase: now.phase,
        offline: now.offline,
        cover: now.cover,
        canGoBack: canGoBack.current,
      })
      if (action === 'scan') now.cancelScan()
      else if (action === 'ask') now.later()
      else if (action === 'web') web.current?.goBack()
      return action !== 'system'
    })
    return () => listener.remove()
  }, [])

  // The floating tab bar hides while the keyboard is open (D0 v107, #483).
  useEffect(() => {
    const listeners = keyboardEvents().map(({ event, open }) =>
      Keyboard.addListener(event, () => web.current?.injectJavaScript(keyboardTo(PORTAL, open))),
    )
    return () => {
      for (const listener of listeners) listener.remove()
    }
  }, [])

  // The system's bottom inset, read at launch: the app is held in portrait (`app.config.ts`).
  const systemBottom = initialWindowMetrics?.insets.bottom
  const nav = pageNav(systemBottom)
  const edges = pageEdges(PORTAL, pageSafeBottom(systemBottom, nav), nav)
  // What lies under Android's three buttons: a screen of the shell, else the band.
  const over = shellOver({
    cover,
    locked: state.phase !== 'open',
    asking: ask !== null,
    scanning: scan !== null,
    offline: offline || unresponsive !== null,
  })
  const buttons = buttonsColour(pageTheme, over)

  // Android's buttons, or its gesture bar, readable on it (D0 v112): with no system scrim
  // (`enforceContrast: false`), every Android phone gets its style.
  useEffect(() => {
    if (Platform.OS === 'android') NavigationBar.setStyle(buttons)
  }, [buttons])

  // Back in front and uncovered (past the lock): the page reads the microphone again (#714).
  const uncovered = isUncovered({
    phase: state.phase,
    ask,
    scan,
    offline: offline || unresponsive !== null,
    switcher: !!cover,
  })
  useEffect(() => {
    if (!sayBackInFront(wasAway.current, !uncovered)) return
    wasAway.current = false
    send({ type: 'app.active' })
    // Back in front, the page may have lost its process while away: it says it is drawn, or it is
    // loaded again (`src/revive.ts`).
    watch({ type: 'front', at: Date.now() })
  }, [uncovered, send, watch])

  // The page drawn, the launch screen gone: the screen reader's focus to its first heading, with
  // nothing said (D1 (suite) v53).
  useEffect(() => {
    if (launching) return
    void AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (on) web.current?.injectJavaScript(FOCUS_HEADING)
    })
  }, [launching])

  if (!choices)
    return (
      <SafeAreaProvider>
        <Launch />
      </SafeAreaProvider>
    )

  const locked = state.phase !== 'open'
  const covered =
    locked || ask !== null || scan !== null || offline || unresponsive !== null || cover
  coveredRef.current = covered

  return (
    <SafeAreaProvider>
      <StatusBar style={scan ? 'light' : 'dark'} />
      <SafeAreaView style={styles.root} edges={['top']}>
        <SafeAreaView
          style={[styles.fill, nav === 'buttons' && { backgroundColor: bandColour(pageTheme) }]}
          edges={bandEdges(nav)}
        >
          <View
            style={styles.root}
            accessibilityElementsHidden={covered || launching}
            importantForAccessibility={covered || launching ? 'no-hide-descendants' : 'auto'}
          >
            <WebView
              key={reload}
              ref={attach}
              source={{ uri: start }}
              applicationNameForUserAgent={`${SHELL_MARKER}/${VERSION}`}
              // The bottom safe area, before the page loads and again once loaded (#483).
              injectedJavaScriptBeforeContentLoaded={edges}
              // Every address reaches `route`, which alone decides (`links.ts`).
              originWhitelist={['*']}
              onShouldStartLoadWithRequest={(request: ShouldStartLoadRequest): boolean =>
                route(request)
              }
              onOpenWindow={(event: WebViewOpenWindowEvent): void => {
                const url = event.nativeEvent.targetUrl
                if (route({ url })) follow(linkedPath(url, PORTAL))
              }}
              onMessage={onMessage}
              onNavigationStateChange={(navigation) => {
                canGoBack.current = navigation.canGoBack
                if (navigation.url) lastUrl.current = navigation.url
              }}
              // The bar of the launch screen follows the load (D1 (suite) v53).
              onLoadProgress={(event) => {
                if (launchingRef.current) setLoadProgress(event.nativeEvent.progress)
              }}
              onLoadStart={() => {
                loadFailed.current = false
              }}
              onError={() => {
                const view = reload
                loadFailed.current = true
                // Offline, MOB-05; a connected phone whose server does not answer, a failure
                // (`src/revive.ts`), which MOB-05 bis may follow.
                void Network.getNetworkStateAsync().then((net) => {
                  if (net.isConnected === false || net.isInternetReachable === false) {
                    offlineRef.current = true
                    setOffline(true)
                  } else watch({ type: 'load-failed', view, at: Date.now() })
                })
              }}
              onHttpError={(event) => {
                // The top frame's server error (a cold start that failed): a failure. Both
                // platforms send this event for the main frame only.
                if (serverFailed(event.nativeEvent.statusCode))
                  watch({ type: 'load-failed', view: reload, at: Date.now() })
              }}
              // The system ended the page's process (memory, mostly in the background): the view
              // stays blank unless it is drawn again (`src/revive.ts`).
              onContentProcessDidTerminate={() => ended(reload)}
              onRenderProcessGone={() => ended(reload)}
              onLoadEnd={(event: WebViewNavigationEvent | { nativeEvent: { url: string } }) => {
                if (loadFailed.current) return
                lastUrl.current = event.nativeEvent.url
                reached(event.nativeEvent.url)
                setChoices({ lastData: Date.now() })
                loaded.current = true
                web.current?.injectJavaScript(edges)
                // Asked at once, the page lifts the launch screen without waiting for a tick.
                if (launchingRef.current) web.current?.injectJavaScript(PROBE)
                // A link or a notification of a cold start waits for the first page and the lock.
                const path = pending.current
                if (path && stateRef.current.phase === 'open') {
                  pending.current = null
                  open(path)
                }
              }}
              allowsBackForwardNavigationGestures
              // The portal's page takes the microphone once the phone allowed it (iOS asks the
              // system once, not the web view again); any other origin is refused (#714).
              {...MEDIA}
              sharedCookiesEnabled
              decelerationRate={webDeceleration()}
              // The page reaches the screen's bottom and handles the reserve itself: no inset added,
              // nothing painted under it (D0 v109, #483).
              contentInsetAdjustmentBehavior="never"
              style={styles.web}
            />
          </View>
        </SafeAreaView>
      </SafeAreaView>
      {unresponsive && (
        <Unresponsive
          trying={unresponsive === 'trying'}
          onRetry={() => watch({ type: 'retry', at: Date.now() })}
        />
      )}
      {/* Over MOB-05 bis, which it hands over to with a fade; under MOB-05 and the lock. */}
      {veil && (
        <Launch
          progress={loadProgress}
          end={launchEnd(!launching, unresponsive, offline)}
          onGone={veilGone}
        />
      )}
      {offline && (
        <Offline
          lastData={choices.lastData ? new Date(choices.lastData) : null}
          onRetry={() => {
            offlineRef.current = false
            setOffline(false)
            remount()
          }}
        />
      )}
      {scan && (
        <Scan
          pages={scan.pages}
          step={scan.step}
          onCancel={cancelScan}
          onDone={(pages) => {
            send({ type: 'scan.result', id: scan.id, pages })
            haptic('success')
            setScan(null)
          }}
        />
      )}
      {ask && (
        <AppLock
          kind={ask}
          busy={busy}
          onAction={() => void (ask === 'faceid' ? turnFaceIdOn() : turnNotificationsOn())}
          onSecondary={later}
        />
      )}
      {locked && (
        <AppLock
          kind={state.phase === 'failures' ? 'failures' : 'lock'}
          busy={busy}
          onAction={state.phase === 'failures' ? signInAgain : () => void unlock()}
          onSecondary={signInAgain}
        />
      )}
      {cover && <Cover />}
    </SafeAreaProvider>
  )
}

/** Face ID's prompt for each act (MOB-04). */
const PROMPTS: Record<Act, TextKey> = {
  sign: 'mob.system.signature',
  mandate: 'mob.system.mandate',
  file: 'mob.system.file',
  redemption: 'mob.system.redemption',
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colour.bg },
  fill: { flex: 1 },
  web: { flex: 1, backgroundColor: 'transparent' },
})
