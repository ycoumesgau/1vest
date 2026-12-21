# happy-dom keeps the focus on an element made inert

Measured on 2026-11-26 with happy-dom 20.14.6: setting `inert` on an ancestor of the focused
element leaves `document.activeElement` on it. A browser takes the focus away from an element
made inert. A test of a modal that reads `document.activeElement` after the page turned inert
stayed green when the opener was read too late, which a browser would have sent to `<body>`.

**Conduct:** where a test depends on the focus around `inert`, simulate the browser: spy on
`Element.prototype.setAttribute` and blur the focused element when an ancestor receives `inert`
(`packages/ui/src/modals.dom.test.tsx`, and in `packages/ui/src/flows.dom.test.tsx` the HelpPanel
tests and the Dialog's layer test). Check the behaviour once in a
real browser.
