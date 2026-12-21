# happy-dom misses the first `change` of a media query that matched when subscribed

Measured on 2026-11-30 with happy-dom 20.14.6. Each `change` listener of a `MediaQueryList`
starts in the state « not matching » (`lib/match-media/MediaQueryList.js`, `addEventListener`:
`let matchesState = false`), whatever the query matches when the listener is added. On a resize
it fires only when `matches` differs from that state. So, for a query that matched when
subscribed:

- the first resize that keeps it matching fires a spurious `change` (`matches: true`);
- a first resize that stops it matching fires nothing: `matches` is false, as the state was.

Later resizes fire as a browser does. Subscribed at 390 px to `(max-width: 599.98px)`, a test
that widens to 1280 px therefore sees no `change`, and a component that reads the width through
`useSyncExternalStore` (`useMedia` in `packages/ui/src/layer.tsx`) keeps its narrow form until
something renders it again.

**Conduct:** a test of what happens when the window widens renders the tree again after
`setViewport` (`packages/ui/src/phone.dom.test.tsx`, « widened past 600 px while open »), or
fakes `matchMedia` and calls its listeners (`packages/ui/src/bar.dom.test.tsx`), and says so.
Check the behaviour once in a real browser.
