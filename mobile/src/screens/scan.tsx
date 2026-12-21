// MOB-03, the scan of a document (D1 `MScan`; investor PRD 11.1): the phone's own scanner (VisionKit)
// detects the edges and takes the photo by itself; several pages, each one retaken at will. The
// images go back to the step that asked (`scan.result`), which sends them like a dropped file, read
// by `core`'s automatic reading.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { ScanPage } from '../generated/grammar'
import { scanOnePage } from '../native/scanner'
import { say } from '../texts'
import { colour, font, radius, space } from '../theme'
import { Button, DemoBanner, FileRow, Icon, Illustration } from './parts'

const pageName = (i: number, total: number) =>
  total === 2
    ? say(i === 0 ? 'mob.scan.front' : 'mob.scan.back')
    : say('mob.scan.page', { n: i + 1 })

const status = (i: number, total: number) =>
  total === 2
    ? say(i === 0 ? 'mob.scan.status.front' : 'mob.scan.status.back')
    : say('mob.scan.status.page', { n: i + 1, total })

export function Scan({
  pages: total,
  step,
  onDone,
  onCancel,
}: {
  pages: number
  /** The step that asked (« Identité »), in the portal's language. */
  step: string
  onDone: (pages: ScanPage[]) => void
  onCancel: () => void
}) {
  const insets = useSafeAreaInsets()
  const [pages, setPages] = useState<(string | null)[]>(() => Array(total).fill(null))
  const [busy, setBusy] = useState(false)
  const current = pages.indexOf(null)
  const done = current === -1
  const shown = done ? total - 1 : current

  // One page per call, so that each can be retaken (ADR); after a first take, the scanner opens
  // again on the next page left, until a page is cancelled or all are taken.
  const take = useCallback(async (index: number, next: boolean) => {
    setBusy(true)
    let after: (string | null)[] | null = null
    try {
      const image = await scanOnePage()
      if (image)
        setPages((all) => {
          after = all.map((p, i) => (i === index ? image : p))
          return after
        })
    } finally {
      setBusy(false)
    }
    const left = (after as (string | null)[] | null)?.indexOf(null) ?? -1
    if (next && left !== -1) void take(left, true)
  }, [])

  // The scanner opens at once on the first page: its photo is taken by itself.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    void take(0, true)
  }, [take])

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <DemoBanner />
      <View style={styles.navbar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={say('mob.scan.cancel')}
          onPress={onCancel}
          style={styles.iconButton}
        >
          <Icon name="close" tint={colour['text-on-inverse']} />
        </Pressable>
        <Text style={styles.navTitle} accessibilityRole="header" numberOfLines={1}>
          {say('mob.scan.title')}
        </Text>
        <View style={styles.iconButton} />
      </View>
      <View style={styles.camera}>
        <Text style={styles.onInverse} accessibilityLiveRegion="polite">
          {status(shown, total)}
        </Text>
        <View style={styles.frame} accessibilityElementsHidden>
          <Icon name="id-card" size={48} tint={colour['text-on-inverse']} />
        </View>
        <Text style={[styles.onInverse, styles.center]}>
          {say(total === 2 ? 'mob.scan.hint' : 'mob.scan.hint_page')}
        </Text>
      </View>
      <ScrollView
        style={styles.sheet}
        contentContainerStyle={[
          styles.sheetInside,
          { paddingBottom: space['space-24'] + insets.bottom },
        ]}
      >
        <View style={styles.sheetHead}>
          <Illustration small />
          <View style={styles.sheetHeadText}>
            <Text style={styles.headline} accessibilityRole="header">
              {say('mob.scan.pages')}
            </Text>
            <Text style={styles.muted}>{say('mob.scan.to', { step })}</Text>
          </View>
        </View>
        {pages.map((image, i) =>
          image ? (
            <FileRow
              // biome-ignore lint/suspicious/noArrayIndexKey: the pages of one scan, in their order
              key={i}
              name={pageName(i, total)}
              meta={say('mob.scan.taken')}
              ok
              action={
                <Button
                  label={say('mob.scan.retake')}
                  variant="secondary"
                  onPress={() => void take(i, false)}
                  disabled={busy}
                />
              }
            />
          ) : i === current && busy ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: the pages of one scan, in their order
            <FileRow key={i} name={pageName(i, total)} meta={say('mob.scan.searching')} reading />
          ) : null,
        )}
        <View style={styles.actions}>
          <Button
            label={say('mob.scan.manual')}
            icon="camera"
            large
            block
            disabled={done}
            busy={busy}
            onPress={() => void take(current, true)}
          />
          <Button
            label={say('mob.scan.finish')}
            variant="tertiary"
            block
            disabled={!done || busy}
            onPress={() =>
              onDone(pages.map((base64) => ({ mimeType: 'image/jpeg', base64: base64 ?? '' })))
            }
          />
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, backgroundColor: colour['surface-inverse'] },
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space['space-4'],
    minHeight: 56,
    padding: space['space-4'],
    backgroundColor: colour['surface-inverse'],
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  navTitle: {
    flex: 1,
    color: colour['text-on-inverse'],
    fontFamily: font.textStrong,
    fontSize: 17,
    lineHeight: 22,
    textAlign: 'center',
  },
  camera: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space['space-16'],
    padding: space['space-24'],
  },
  frame: {
    width: '100%',
    aspectRatio: 856 / 540,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: colour['text-on-inverse'],
    borderRadius: radius['radius-12'],
  },
  onInverse: {
    color: colour['text-on-inverse'],
    fontFamily: font.text,
    fontSize: 13,
    lineHeight: 18,
  },
  center: { textAlign: 'center' },
  sheet: {
    flexGrow: 0,
    borderTopLeftRadius: radius['radius-12'],
    borderTopRightRadius: radius['radius-12'],
    backgroundColor: colour.surface,
  },
  sheetInside: { gap: space['space-16'], padding: space['space-16'] },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space['space-12'] },
  sheetHeadText: { flex: 1, minWidth: 0 },
  headline: { color: colour.text, fontFamily: font.textStrong, fontSize: 17, lineHeight: 22 },
  muted: { color: colour['text-muted'], fontFamily: font.text, fontSize: 13, lineHeight: 18 },
  actions: { gap: space['space-8'] },
})
