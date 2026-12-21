# happy-dom reads a descendant inside `:has()` as anywhere in the page

Measured: 2026-12-09, happy-dom 20.14.6, against Chromium.

## Symptom

`body:has(.open .ack:not(.done)) button` matched in happy-dom on a page where the `.open` row's
`.ack` was `.done` and another row, not `.open`, had an `.ack` that was not. Chromium matched
nothing. A test of a guide selector stayed green on markup the browser reads the other way.

## Cause

Probed with `new Window()` from happy-dom, then with Playwright's Chromium on the same markup:
inside `:has()`, happy-dom matches `.open .ack` as soon as both exist, wherever they are. The
descendant relation is ignored. `body:has(.nothere .ack)` is false, as it should be.

## Remedy

Do not put a descendant combinator inside `:has()` in a selector that a happy-dom test proves.
Mark the state on the element itself, for example `data-seen` on BO-21's « Marquer comme vu »
(`button[form="bo21-vu"]:not([data-seen])`). Check such a selector once in a real browser.
