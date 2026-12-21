// MOB-05 bis (D1 (suite) v49 `MEspaceNeRepondPas`): the phone is connected but the space does not
// answer (a server error, or a page not loaded in 20 s), after the third reload that failed
// (`src/revive.ts`). The variant of MOB-05 `MHorsLigne` without the date of the last data nor the
// offline icon. While a try runs (a tap, or the fourth automatic reload) the button waits with
// « Nouvel essai… », the illustration moves (the kit's `progress` state, as a slow pulse, still
// when the phone asks for less motion) and the screen reader hears it (the frame's `role="status"`
// zone, said by the system); a try that fails gives the focus back to « Réessayer ».
import { type ComponentRef, useEffect, useRef } from 'react'
import {
  AccessibilityInfo,
  Animated,
  findNodeHandle,
  type Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { say } from '../texts'
import { colour, font, space } from '../theme'
import { Button, DemoBanner, Illustration, Logo } from './parts'

export function Unresponsive({ trying, onRetry }: { trying: boolean; onRetry: () => void }) {
  const insets = useSafeAreaInsets()
  const retry = useRef<ComponentRef<typeof Pressable>>(null)
  const title = useRef<ComponentRef<typeof Text>>(null)
  // Shown: the focus on the title, read as such, once the launch screen over it has faded
  // (200 ms, D1 (suite) v53).
  useEffect(() => {
    const timer = setTimeout(() => {
      const node = findNodeHandle(title.current)
      if (node) AccessibilityInfo.setAccessibilityFocus(node)
    }, 250)
    return () => clearTimeout(timer)
  }, [])
  const wasTrying = useRef(trying)
  useEffect(() => {
    if (trying) AccessibilityInfo.announceForAccessibility(say('mob.unresponsive.announce'))
    else if (wasTrying.current) {
      const node = findNodeHandle(retry.current)
      if (node) AccessibilityInfo.setAccessibilityFocus(node)
    }
    wasTrying.current = trying
  }, [trying])
  const pulse = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!trying) return
    let loop: Animated.CompositeAnimation | null = null
    void AccessibilityInfo.isReduceMotionEnabled().then((still) => {
      if (still) return
      loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, { toValue: 0.35, duration: 700, useNativeDriver: true }),
          Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        ]),
      )
      loop.start()
    })
    return () => {
      loop?.stop()
      pulse.setValue(1)
    }
  }, [trying, pulse])
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <DemoBanner />
      <ScrollView contentContainerStyle={[styles.main, { paddingBottom: 32 + insets.bottom }]}>
        <Logo />
        <View style={styles.head}>
          <Animated.View style={{ opacity: pulse }}>
            <Illustration />
          </Animated.View>
          <Text ref={title} style={styles.title} accessibilityRole="header">
            {say('mob.unresponsive.title')}
          </Text>
          <Text style={styles.text}>{say('mob.unresponsive.text')}</Text>
        </View>
        <Button
          buttonRef={retry}
          label={say('mob.unresponsive.retry')}
          busyLabel={say('mob.unresponsive.trying')}
          icon="refresh"
          onPress={onRetry}
          busy={trying}
          large
          block
        />
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: colour.surface },
  main: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space['space-24'],
    paddingTop: 32,
    paddingHorizontal: space['space-24'],
  },
  head: { alignItems: 'center', gap: space['space-12'], width: '100%' },
  title: {
    color: colour.text,
    fontFamily: font.displayStrong,
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
  },
  text: {
    color: colour['text-muted'],
    fontFamily: font.text,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
})
