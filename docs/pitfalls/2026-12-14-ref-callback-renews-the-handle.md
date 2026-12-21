# An inline ref callback renews a component's handle at every render

Measured on 2026-12-14 with React 19: the symptom on phones (builds 8 and 10), the cause read in
react-native-webview 14.0.1's source and reproduced in a render test of `mobile/App.tsx`
(react-dom 19.3.0); the fix not yet seen on a phone that day. `useImperativeHandle` adds the ref to its dependencies: a ref
callback written inline is a new function at each render, so the component builds a new handle
and React calls the callback again with it. The shell compared handles to spot a new web view,
took every render for one, and kept its launch screen up forever.

**Conduct:** keep a ref callback stable (`useCallback`), and never tell a new native view by its
handle: tell it by the key that mounts it. `mobile/src/app.render.test.ts` sees the old code red.
