// MOB-05, offline (D1 `MHorsLigne`; investor PRD 11.1): the state and the date of the last data,
// not the data (#375's reading of the design's open question). Nothing is editable offline.
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { dateAndTime, say } from '../texts'
import { colour, font, radius, space } from '../theme'
import { Button, DemoBanner, Icon, Illustration, Logo } from './parts'

export function Offline({ lastData, onRetry }: { lastData: Date | null; onRetry: () => void }) {
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <DemoBanner />
      <ScrollView contentContainerStyle={[styles.main, { paddingBottom: 32 + insets.bottom }]}>
        <Logo />
        <View style={styles.head}>
          <Illustration />
          <Text style={styles.title} accessibilityRole="header">
            {say('mob.offline.title')}
          </Text>
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {say('mob.offline.text')}
          </Text>
        </View>
        {lastData && (
          <View style={styles.banner} accessibilityRole="text">
            <Icon name="wifi-off" size={20} />
            <View style={styles.bannerBody}>
              <Text style={styles.bannerLead}>{say('mob.offline.last')}</Text>
              <Text style={styles.bannerText}>{say('mob.offline.at', dateAndTime(lastData))}</Text>
            </View>
          </View>
        )}
        <Button label={say('mob.offline.retry')} icon="refresh" onPress={onRetry} large block />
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
  title: { color: colour.text, fontFamily: font.displayStrong, fontSize: 22, lineHeight: 28 },
  text: {
    color: colour['text-muted'],
    fontFamily: font.text,
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space['space-12'],
    alignSelf: 'stretch',
    paddingVertical: space['space-12'],
    paddingLeft: space['space-16'],
    paddingRight: space['space-16'],
    borderWidth: 1,
    borderColor: colour['border-strong'],
    borderRadius: radius['radius-8'],
    backgroundColor: colour['surface-alt'],
  },
  bannerBody: { flex: 1 },
  bannerLead: { color: colour.text, fontFamily: font.textStrong, fontSize: 15, lineHeight: 21 },
  bannerText: { color: colour.text, fontFamily: font.text, fontSize: 15, lineHeight: 21 },
})
