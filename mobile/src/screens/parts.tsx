// The kit's pieces the native screens need, in React Native with the kit's tokens: the
// demonstration banner (`DemoBanner`, R10), the logo, an icon, the buttons (`Button` primary,
// secondary, tertiary) and a file row (`iv-file`).
import type { ComponentRef, ReactNode, Ref } from 'react'
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { say } from '../texts'
import { colour, control, font, radius, space } from '../theme'

export const ICONS = {
  face: require('../../assets/icons/face.png'),
  lock: require('../../assets/icons/lock.png'),
  notifications: require('../../assets/icons/notifications.png'),
  download: require('../../assets/icons/download.png'),
  'wifi-off': require('../../assets/icons/wifi-off.png'),
  refresh: require('../../assets/icons/refresh.png'),
  close: require('../../assets/icons/close.png'),
  camera: require('../../assets/icons/camera.png'),
  'id-card': require('../../assets/icons/id-card.png'),
  'check-circle': require('../../assets/icons/check-circle.png'),
} satisfies Record<string, ImageSourcePropType>

export type IconName = keyof typeof ICONS

export function Icon({
  name,
  size = 24,
  tint = colour.text,
}: {
  name: IconName
  size?: number
  tint?: string
}) {
  return (
    <Image
      source={ICONS[name]}
      style={{ width: size, height: size, tintColor: tint }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  )
}

/** The document illustration (`iv-illu`, at rest), 120 px or 40 px. */
export function Illustration({ small }: { small?: boolean }) {
  const size = small ? 40 : 120
  return (
    <Image
      source={
        small
          ? require('../../assets/illustration-document-sm.png')
          : require('../../assets/illustration-document.png')
      }
      style={{ width: size, height: size, tintColor: colour.text }}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  )
}

export function Logo({ height = 28 }: { height?: number }) {
  return (
    <Image
      source={require('../../assets/logo.png')}
      style={{ height, width: height * (239.08 / 55.2) }}
      accessibilityRole="image"
      accessibilityLabel={say('ui.logo.alt')}
    />
  )
}

/** R10 at the top of every screen: its first sentence in bold. */
export function DemoBanner() {
  const text = say('demo.banner')
  const cut = text.indexOf('. ')
  const lead = cut > 0 ? text.slice(0, cut + 1) : text
  const rest = cut > 0 ? text.slice(cut + 1) : ''
  return (
    <View
      style={styles.banner}
      accessibilityRole="text"
      accessibilityLabel={`${say('ui.demo.label')}. ${text}`}
    >
      <Text style={styles.bannerText}>
        <Text style={styles.bannerLead}>{lead}</Text>
        {rest}
      </Text>
    </View>
  )
}

type Variant = 'primary' | 'secondary' | 'tertiary'

export function Button({
  label,
  onPress,
  variant = 'primary',
  large,
  block,
  icon,
  disabled,
  busy,
  busyLabel,
  inverse,
  buttonRef,
}: {
  label: string
  onPress?: () => void
  variant?: Variant
  large?: boolean
  block?: boolean
  icon?: IconName
  disabled?: boolean
  busy?: boolean
  /** Said instead of the spinner while busy (« Nouvel essai… », D1 (suite) v49). */
  busyLabel?: string
  /** The pressable itself, for the screen reader's focus. */
  buttonRef?: Ref<ComponentRef<typeof Pressable>>
  /** On a ink ground (the secondary button of the scan's list stays on white). */
  inverse?: boolean
}) {
  const ink =
    variant === 'primary'
      ? colour['on-action-primary']
      : inverse
        ? colour['text-on-inverse']
        : colour['action-secondary']
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(busy) }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        large && styles.buttonLarge,
        block && styles.block,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && [styles.secondary, { borderColor: ink }],
        variant === 'tertiary' && styles.tertiary,
        (disabled || pressed) && styles.dim,
      ]}
    >
      {busy && busyLabel ? (
        <Text style={[styles.buttonText, large && styles.buttonTextLarge, { color: ink }]}>
          {busyLabel}
        </Text>
      ) : busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <View style={styles.buttonInside}>
          {icon && <Icon name={icon} size={18} tint={ink} />}
          <Text
            style={[
              styles.buttonText,
              large && styles.buttonTextLarge,
              { color: ink },
              variant === 'tertiary' && styles.underline,
            ]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  )
}

/** A file row (`iv-file`): the thumbnail, the name and its line, and an action at the end. */
export function FileRow({
  name,
  meta,
  ok,
  reading,
  action,
}: {
  name: string
  meta: ReactNode
  ok?: boolean
  reading?: boolean
  action?: ReactNode
}) {
  return (
    <View style={styles.file}>
      <View style={styles.thumb}>
        {reading && <View style={styles.thumbReading} />}
        <Icon name="id-card" size={22} />
      </View>
      <View style={styles.fileText}>
        <Text style={styles.fileName} numberOfLines={1}>
          {name}
        </Text>
        <View style={styles.fileMeta}>
          {ok && <Icon name="check-circle" size={16} tint={colour['status-success']} />}
          <Text
            style={[styles.footnote, ok ? { color: colour.text } : { color: colour['text-muted'] }]}
          >
            {meta}
          </Text>
        </View>
      </View>
      {action}
    </View>
  )
}

export const styles = StyleSheet.create({
  banner: {
    width: '100%',
    minHeight: 36,
    paddingVertical: space['space-8'],
    paddingHorizontal: space['space-16'],
    backgroundColor: colour['surface-inverse'],
    borderBottomWidth: 1,
    borderBottomColor: colour.border,
  },
  bannerText: {
    color: colour['text-on-inverse'],
    fontFamily: font.text,
    fontSize: 13,
    lineHeight: 18,
  },
  bannerLead: { fontFamily: font.textStrong },
  button: {
    minHeight: control.md,
    paddingVertical: space['space-8'],
    paddingHorizontal: space['space-20'],
    borderRadius: radius['radius-4'],
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLarge: { minHeight: control.lg, paddingVertical: 0, paddingHorizontal: space['space-24'] },
  block: { alignSelf: 'stretch' },
  primary: { backgroundColor: colour['action-primary'] },
  secondary: { backgroundColor: 'transparent' },
  tertiary: { paddingHorizontal: space['space-4'] },
  dim: { opacity: 0.6 },
  buttonInside: { flexDirection: 'row', alignItems: 'center', gap: space['space-8'] },
  buttonText: { fontFamily: font.textStrong, fontSize: 15, lineHeight: 18, textAlign: 'center' },
  buttonTextLarge: { fontSize: 16 },
  underline: {
    textDecorationLine: 'underline',
    textDecorationColor: colour.accent,
  },
  file: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space['space-12'],
    minHeight: 72,
    paddingVertical: space['space-10'],
    paddingLeft: space['space-16'],
    paddingRight: space['space-8'],
    borderWidth: 1,
    borderColor: colour.border,
    borderRadius: radius['radius-8'],
    backgroundColor: colour.surface,
  },
  thumb: {
    width: 40,
    height: 48,
    borderWidth: 1,
    borderColor: colour['border-strong'],
    borderRadius: radius['radius-4'],
    borderTopRightRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbReading: {
    position: 'absolute',
    top: 4,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: colour['state-selected-indicator'],
  },
  fileText: { flex: 1, minWidth: 0 },
  fileName: { fontFamily: font.textStrong, fontSize: 15, lineHeight: 20, color: colour.text },
  fileMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  footnote: { fontFamily: font.text, fontSize: 13, lineHeight: 18 },
})
