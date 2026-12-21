// MOB-01 on Android: no snapshot of the portal in the app switcher (#375).
import { describe, expect, it } from 'vitest'
import plugin from '../plugins/hide-recents.js'

const { hideFromRecents } = plugin as unknown as { hideFromRecents: (s: string) => string }

const ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`

describe('the app switcher on Android', () => {
  it('gets no snapshot, asked right after the activity is created, once', () => {
    const once = hideFromRecents(ACTIVITY)
    expect(once).toContain(
      'super.onCreate(null)\n    if (android.os.Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)\n',
    )
    expect(hideFromRecents(once)).toBe(once)
  })

  it('marks the window secure while paused below Android 13, inside the activity', () => {
    const once = hideFromRecents(ACTIVITY)
    expect(once).toContain(
      'if (android.os.Build.VERSION.SDK_INT < 33) window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)',
    )
    expect(once).toContain(
      'if (android.os.Build.VERSION.SDK_INT < 33) window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)',
    )
    // Both methods before the class's last brace.
    expect(once.trimEnd().endsWith('}\n}')).toBe(true)
    expect(once.indexOf('override fun onPause')).toBeGreaterThan(once.indexOf('super.onCreate'))
  })

  it('stops the build when the activity has changed shape', () => {
    expect(() => hideFromRecents('class MainActivity {}')).toThrow()
  })
})
