// The launch screen (D1 v239 `MAppLancement`) and its wait (D1 (suite) v53
// `MAppLancementAttente`). It takes over from the system's launch screen with the same image at
// the same size and place (`expo-splash-screen` in `app.config.ts`), so nothing moves, and covers
// the web view until its page shows itself drawn (`src/revive.ts`): the white of a page not yet
// drawn is never seen, at launch nor after a reload. Its wait is the rule of `src/launch.ts`:
// - the kit's bar (ProgressBar, 96 × 3 pt, no figure), 36 pt under the logo, fading in at 2 s;
// - stalled, a light sheen runs over its filled part in 1.2 s; under « Réduire les animations »,
//   no sheen nor glide: its last 8 pt beat (35 % to 100 %, 1.2 s) and it moves by jumps;
// - at 10 s, « Le chargement est plus long que d'habitude. » 24 pt under it, faded in, said once;
// - drawn: the bar fills in 120 ms, then the screen fades in 200 ms; handed to MOB-05 bis: the
//   fade alone; under « Réduire les animations », gone at once. Nothing is said at the end.
// VoiceOver reads « 1vest », then « Chargement de votre espace », a progress bar, no figure.
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { advance, type LaunchClock, type LaunchEnd, launchClock, launchView } from '../launch'
import { say } from '../texts'
import { colour, font } from '../theme'

/** `imageWidth` of `expo-splash-screen`: the square image, drawn at this width, centred. */
export const SPLASH_SIZE = 200
/** The logo's lower edge in the square image (`assets/splash-icon.png`, rows 445 to 579 of 1024). */
const LOGO_BOTTOM = Math.round((579 / 1024) * SPLASH_SIZE)
const BAR = { width: 96, height: 3, gap: 36 } as const
const LINE = { gap: 24, width: 300 } as const
const FADE_MS = 200
const FILL_MS = 120
const GLIDE_MS = 450
const SHEEN_MS = 1_200
/** The tip's veil of `surface`: none, then 65 %, so its 8 pt beat from 100 % to 35 %. */
const TIP = { width: 8, veil: 0.65, periodMs: 1_200 } as const
const CLOCK_MS = 250

export function Launch({
  progress = 0,
  end = null,
  onGone,
}: {
  /** The web view's progress, 0 to 1. */
  progress?: number
  end?: LaunchEnd
  onGone?: () => void
}) {
  const insets = useSafeAreaInsets()
  // Unknown until read: taken as on, the careful side.
  const [still, setStill] = useState(true)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill)
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill)
    return () => listener.remove()
  }, [])

  const clock = useRef<LaunchClock>(launchClock(Date.now()))
  const [now, setNow] = useState(() => Date.now())
  clock.current = advance(clock.current, progress, now)
  useEffect(() => {
    if (end) return
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS)
    return () => clearInterval(timer)
  }, [end])
  const view = launchView(clock.current, now)

  const opacity = useRef(new Animated.Value(1)).current
  const barOpacity = useRef(new Animated.Value(0)).current
  const lineOpacity = useRef(new Animated.Value(0)).current
  const fill = useRef(new Animated.Value(0)).current
  const sheen = useRef(new Animated.Value(0)).current
  const tip = useRef(new Animated.Value(0)).current

  // The bar fades in at 2 s.
  useEffect(() => {
    if (!view.bar) return
    Animated.timing(barOpacity, {
      toValue: 1,
      duration: still ? 0 : FADE_MS,
      useNativeDriver: true,
    }).start()
  }, [view.bar, still, barOpacity])

  // The progress: a glide, or a jump.
  useEffect(() => {
    if (end) return
    Animated.timing(fill, {
      toValue: view.progress,
      duration: still ? 0 : GLIDE_MS,
      easing: Easing.out(Easing.ease),
      useNativeDriver: false,
    }).start()
  }, [view.progress, still, end, fill])

  // The line at 10 s, faded in and said once.
  const said = useRef(false)
  useEffect(() => {
    if (!view.slow || said.current) return
    said.current = true
    Animated.timing(lineOpacity, {
      toValue: 1,
      duration: still ? 0 : FADE_MS,
      useNativeDriver: true,
    }).start()
    AccessibilityInfo.announceForAccessibility(say('mob.launch.slow'))
  }, [view.slow, still, lineOpacity])

  // Stalled: the sheen, or the tip that beats.
  const stalled = view.stalled && !end
  useEffect(() => {
    if (!stalled) return
    const half = TIP.periodMs / 2
    const loop = still
      ? Animated.loop(
          Animated.sequence([
            Animated.timing(tip, { toValue: TIP.veil, duration: half, useNativeDriver: true }),
            Animated.timing(tip, { toValue: 0, duration: half, useNativeDriver: true }),
          ]),
        )
      : Animated.loop(
          Animated.timing(sheen, {
            toValue: 1,
            duration: SHEEN_MS,
            easing: Easing.inOut(Easing.ease),
            // Its width follows the filled part, a value of the JS driver.
            useNativeDriver: false,
          }),
        )
    sheen.setValue(0)
    tip.setValue(0)
    loop.start()
    return () => loop.stop()
  }, [stalled, still, sheen, tip])

  // The end: the bar fills (only if it showed), then the fade; MOB-05 bis gets the fade alone.
  const barShown = useRef(false)
  if (view.bar) barShown.current = true
  useEffect(() => {
    if (!end) {
      opacity.setValue(1)
      return
    }
    const steps: Animated.CompositeAnimation[] = []
    if (end === 'drawn' && barShown.current && !still)
      steps.push(Animated.timing(fill, { toValue: 1, duration: FILL_MS, useNativeDriver: false }))
    steps.push(
      Animated.timing(opacity, {
        toValue: 0,
        duration: still ? 0 : FADE_MS,
        easing: Easing.out(Easing.ease),
        useNativeDriver: false,
      }),
    )
    const animation = Animated.sequence(steps)
    animation.start(({ finished }) => {
      if (finished) onGone?.()
    })
    return () => animation.stop()
  }, [end, still, opacity, fill, onGone])

  const fillWidth = fill.interpolate({ inputRange: [0, 1], outputRange: [0, BAR.width] })
  const barTop = LOGO_BOTTOM + BAR.gap
  return (
    <Animated.View
      style={[styles.root, { opacity }]}
      pointerEvents={end ? 'none' : 'auto'}
      // Not modal: the lock, MOB-05 and the scan, drawn over it, stay reachable. Ending, it leaves
      // the screen reader at once, before its fade.
      accessibilityElementsHidden={end !== null}
      importantForAccessibility={end ? 'no-hide-descendants' : 'auto'}
    >
      <View style={styles.square}>
        <Image
          source={require('../../assets/splash-icon.png')}
          style={styles.logo}
          resizeMode="contain"
          accessible
          accessibilityLabel={say('ui.logo.alt')}
        />
        <Animated.View
          style={[styles.track, { top: barTop, opacity: barOpacity }]}
          accessible={view.bar}
          accessibilityRole="progressbar"
          accessibilityLabel={say('mob.launch.loading')}
          accessibilityElementsHidden={!view.bar}
          importantForAccessibility={view.bar ? 'yes' : 'no-hide-descendants'}
        >
          <Animated.View style={[styles.fill, { width: fillWidth }]}>
            {stalled && !still && (
              <Animated.View
                style={[
                  styles.sheen,
                  {
                    // The frame's sheen: the width of the filled part, from -100 % to 100 % of it.
                    width: fillWidth,
                    transform: [
                      {
                        translateX: Animated.multiply(
                          sheen.interpolate({ inputRange: [0, 1], outputRange: [-1, 1] }),
                          fillWidth,
                        ),
                      },
                    ],
                  },
                ]}
              />
            )}
            {stalled && still && <Animated.View style={[styles.tip, { opacity: tip }]} />}
          </Animated.View>
        </Animated.View>
        {view.slow && (
          <Animated.Text
            style={[styles.line, { top: barTop + BAR.height + LINE.gap, opacity: lineOpacity }]}
          >
            {say('mob.launch.slow')}
          </Animated.Text>
        )}
      </View>
      <Text style={[styles.caption, { bottom: 40 + insets.bottom }]}>{say('mob.launch.demo')}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colour.bg,
  },
  square: { width: SPLASH_SIZE, height: SPLASH_SIZE, alignItems: 'center' },
  logo: { width: SPLASH_SIZE, height: SPLASH_SIZE },
  track: {
    position: 'absolute',
    width: BAR.width,
    height: BAR.height,
    borderRadius: BAR.height / 2,
    backgroundColor: colour.border,
    overflow: 'hidden',
  },
  fill: {
    height: BAR.height,
    borderRadius: BAR.height / 2,
    backgroundColor: colour['action-primary'],
    overflow: 'hidden',
  },
  // The frame's gradient: transparent, white at 75 %, transparent, over the filled part.
  sheen: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundImage:
      'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.75) 50%, rgba(255,255,255,0) 100%)',
  },
  tip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: TIP.width,
    backgroundColor: colour.surface,
  },
  line: {
    position: 'absolute',
    width: LINE.width,
    textAlign: 'center',
    fontFamily: font.text,
    fontSize: 13,
    lineHeight: 18,
    color: colour['text-muted'],
  },
  caption: {
    position: 'absolute',
    fontFamily: font.text,
    fontSize: 12,
    lineHeight: 16,
    color: colour['text-muted'],
  },
})
