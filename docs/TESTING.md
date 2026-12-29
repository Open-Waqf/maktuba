# Testing

| Folder             | Runner            | What                                                                 |
| ------------------ | ----------------- | -------------------------------------------------------------------- |
| `tests/unit/`      | Vitest (Node)     | Pure logic in `src/lib`. Coverage threshold 90%.                     |
| `tests/e2e/`       | Playwright        | The real app, built (`dist/`), in Chromium.                          |
| `android/app/src/test/` | JUnit        | The Android side, without a phone (`npm run android:build` runs it). |
| `maestro/android/` | Maestro           | What only a real phone can show (`npm run test:android`).            |

## Browser test rules

- Tests run against the production build, on their own port (5187), with a fresh server every time.
- Three projects: `phone` (Pixel 5), `phone-ar` (Pixel 5 in Arabic, only tests tagged `@rtl` or `@rtl-only`) and
  `desktop` (not tests tagged `@phone`).
- Find elements by `data-testid`, never by translated text (except to check a translation). Tested elements carry
  the same value as HTML `id`, which the phone flows use.
- Import `test` and `expect` from `tests/e2e/support/test.ts`, not from Playwright. It adds the **network guard**:
  any request to another host, or any Content Security Policy violation, fails the test.
- `expectAccessible(page)` runs axe (WCAG 2.1 AA, contrast included) on what is on screen.
- `tests/e2e/support/native-fake.ts` runs the app with a fake Android bridge.
- Every fix gets a test that fails on the old code.

## Startup time

`tests/e2e/startup.spec.ts` prints the time to the first screen on every run. It fails only above 2 s, because
machines are noisy. When a change touches startup, compare the number before and after.

## Seen on the phone (27 December 2026, Moto G75 5G, Android 16)

- The launch screen has the app's colour in all four cases: phone light or dark, app theme the same or the
  opposite. Filmed as cold starts.
- A setting written to `localStorage` was lost when the app was stopped less than a second later. It was kept when the
  app was stopped after 6 seconds. So `localStorage` is for looks only (language, theme), never for the record.
- The first screen was drawn with its button too high, then jumped into place. Capacitor's
  `initialViewportFitValueHint` fixed it: three cold starts filmed, no jump.
- On a new entry the number keyboard opens by itself and Save stays above it. Android Back closes the keyboard first,
  then goes one step back.
- The same loss happens to entries while they are in the temporary storage: a cancellation was gone when the app was
  stopped at once, and kept after 7 seconds. The encrypted record file must be on disk before the app says "saved".

## Seen on the phone (29 December 2026, Moto G75 5G, Android 16)

- Printing: Android reports a saved PDF as "completed" as soon as the file is written, and "cancelled" when the print
  screen is left. Only "completed" resets the count of changes since the last export.
- Not tested: a paper printer. It may finish after the app is closed, and then the count is not reset.
