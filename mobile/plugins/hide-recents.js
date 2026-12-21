// MOB-01 on Android: the app switcher shows no page of the portal (#375). iOS takes its snapshot
// after `inactive`, when the shell's cover is drawn; Android takes it at pause, before React can
// draw, so the activity tells the system not to take one: Android 13 and later by its own call,
// earlier versions by marking the window secure while paused only (screenshots stay possible
// while the app is in use). Plain JavaScript:
// Expo's config loader compiles `app.config.ts` alone, not what it imports.
const { withMainActivity } = require('expo/config-plugins')

const LINE = 'if (android.os.Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)'

const SECURE = 'android.view.WindowManager.LayoutParams.FLAG_SECURE'
const PAUSED = `
  // Below Android 13: the window is secure while paused, so the switcher's snapshot is blank.
  override fun onPause() {
    if (android.os.Build.VERSION.SDK_INT < 33) window.addFlags(${SECURE})
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    if (android.os.Build.VERSION.SDK_INT < 33) window.clearFlags(${SECURE})
  }
`

/** `MainActivity.kt` refusing the switcher's snapshot, once; unchanged if already there. */
function hideFromRecents(source) {
  if (source.includes(LINE)) return source
  if (/fun onPause|fun onResume/.test(source))
    throw new Error('MainActivity.kt: onPause or onResume already defined')
  const at = /super\.onCreate\([^)]*\)\n/.exec(source)
  if (!at) throw new Error('MainActivity.kt: no super.onCreate to follow')
  const end = at.index + at[0].length
  const withLine = `${source.slice(0, end)}    ${LINE}\n${source.slice(end)}`
  const close = withLine.lastIndexOf('}')
  return `${withLine.slice(0, close).trimEnd()}\n${PAUSED}}\n`
}

const withHiddenRecents = (config) =>
  withMainActivity(config, (activity) => {
    if (activity.modResults.language !== 'kt') throw new Error('MainActivity is not Kotlin')
    activity.modResults.contents = hideFromRecents(activity.modResults.contents)
    return activity
  })

module.exports = withHiddenRecents
module.exports.hideFromRecents = hideFromRecents
