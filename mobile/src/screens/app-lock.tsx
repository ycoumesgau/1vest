// AppLock (D0 v23; D1 frames MOB-01 `MVerrou`, MOB-02 `MActivation`): the full screens that show no
// data. The lock (Face ID, or a code), after three failures (the code by e-mail only), the two
// requests (Face ID after the first sign-in, notifications after the first file sent), the version
// too old, and `Cover`, the logo alone in the app switcher. One question per screen.
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { onPlatform, say } from '../texts'
import { colour, font, radius, space } from '../theme'
import { Button, DemoBanner, Icon, type IconName, Logo } from './parts'

export type AppLockKind = 'lock' | 'failures' | 'faceid' | 'notifications' | 'update'

const SCREENS: Record<
  AppLockKind,
  { icon: IconName; secondary?: 'ui.applock.lock.code' | 'ui.applock.later'; profile?: boolean }
> = {
  lock: { icon: 'face', secondary: 'ui.applock.lock.code' },
  failures: { icon: 'lock' },
  faceid: { icon: 'face', secondary: 'ui.applock.later', profile: true },
  notifications: { icon: 'notifications', secondary: 'ui.applock.later', profile: true },
  update: { icon: 'download' },
}

export function AppLock({
  kind,
  onAction,
  onSecondary,
  busy,
}: {
  kind: AppLockKind
  onAction: () => void
  /** « Se connecter avec un code » on the lock, « Plus tard » on a request. */
  onSecondary?: () => void
  busy?: boolean
}) {
  const insets = useSafeAreaInsets()
  const screen = SCREENS[kind]
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <DemoBanner />
      <ScrollView
        contentContainerStyle={[styles.lock, { paddingBottom: space['space-24'] + insets.bottom }]}
      >
        <Logo />
        <View style={styles.main}>
          <View style={styles.icon}>
            <Icon name={screen.icon} size={40} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {say(onPlatform(`ui.applock.${kind}.title`, Platform.OS))}
          </Text>
          <Text style={styles.text}>{say(onPlatform(`ui.applock.${kind}.text`, Platform.OS))}</Text>
          <View style={styles.actions}>
            <Button
              label={say(onPlatform(`ui.applock.${kind}.action`, Platform.OS))}
              onPress={onAction}
              large
              block
              busy={busy}
            />
            {screen.secondary && onSecondary && (
              <Button label={say(screen.secondary)} onPress={onSecondary} variant="tertiary" />
            )}
          </View>
          {screen.profile && <Text style={styles.footnote}>{say('ui.applock.profile')}</Text>}
        </View>
        {(kind === 'lock' || kind === 'failures') && (
          <Text style={styles.legal}>{say('ui.applock.legal')}</Text>
        )}
      </ScrollView>
    </View>
  )
}

/** The app switcher's cover: the logo alone, so that nothing of the space shows there. */
export function Cover() {
  return (
    <View style={[styles.root, styles.cover]}>
      <Logo height={36} />
    </View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: colour.bg },
  lock: {
    flexGrow: 1,
    alignItems: 'center',
    gap: space['space-24'],
    paddingTop: 32,
    paddingHorizontal: space['space-24'],
  },
  main: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space['space-12'],
    width: '100%',
    maxWidth: 340,
  },
  icon: {
    width: 72,
    height: 72,
    marginBottom: space['space-4'],
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colour['border-strong'],
    borderRadius: radius['radius-16'],
  },
  title: {
    color: colour.text,
    fontFamily: font.display,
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
  actions: {
    alignItems: 'center',
    gap: space['space-8'],
    width: '100%',
    marginTop: space['space-12'],
  },
  footnote: {
    color: colour.text,
    fontFamily: font.text,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  legal: {
    maxWidth: 340,
    color: colour['text-muted'],
    fontFamily: font.text,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
  },
  cover: { alignItems: 'center', justifyContent: 'center' },
})
