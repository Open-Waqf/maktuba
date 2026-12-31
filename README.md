# Maktuba (مكتوبة)

A private record of what you owe, what others owe you, and what you keep for other people (amanah).
No account, no server, no internet permission.

What it does:

- Write what you gave or received, as a debt or an amanah, in any currency. Open a person, correct or cancel an
  entry, forgive a debt, take a repayment in another currency, note what was agreed.
- Send one person their entries as text, read the totals, and print the page to sign, or save it as PDF.
- Write what your family must find: who to call first, where the papers are, where the money is, what you have not
  fulfilled yet.
- Bring in old records from a notebook, a sheet or another app, as lines of text. An AI app can prepare the lines
  from a ready request. The app shows what it read before it writes anything.
- Everything is kept in one **encrypted file**. Its key is locked by the phone and opens with the fingerprint or the
  screen lock. It can be printed and checked.
- After each change, an encrypted copy is written into a folder you choose, for example in Google Drive. On a new
  phone, the record comes back from that copy, or from Android's own backup, with the printed key.

Only the test app (Maktuba Dev) saves entries. The store build refuses to save.

## Development

Needs Node 24 or newer. For Android: a JDK 21 and the Android SDK.

```sh
npm install
npm run dev          # http://localhost:5173
npm run check        # everything, before every commit
```

`npm run check` runs, in order, and stops at the first failure:

1. lint and format (Biome; `npm run format` fixes most problems)
2. typecheck (app, tests, configs)
3. translations (every language has every text, every text is used)
4. unit tests with coverage (90% of `src/lib` at least)
5. production build
6. size budget (300 KB of JavaScript and CSS)
7. browser tests on the build: phone and Arabic phone. Every test fails if the app tries to reach the
   network. Accessibility (axe) is checked in light and dark.

`npm run check -- --desktop` adds a wide screen.

On Ubuntu 26.04, Playwright needs `PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64` (`npm run check` sets it).

## Android app

Capacitor 9, Android 8 or newer. A phone whose WebView is older than Chrome 111 sees a short "please update
Android System WebView" page.

| Command                 | What it does                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `npm run android:run`   | Build **Maktuba Dev** and open it on the connected phone, for its main user only                    |
| `npm run android:build` | Android unit tests, then the test app and the release app (`android/app/build/outputs/apk/`)       |
| `npm run check:android` | Read both built apps: no internet, no permission but the fingerprint, no trackers, backup rules    |
| `npm run test:android`  | Install Maktuba Dev and run the Maestro flows in `maestro/android/` (keep the phone unlocked)      |

Maktuba Dev has its own id (`org.openwaqf.maktuba.dev`) and its own data. Tests erase that data: never put
real entries in it.

## Where things are

- `src/lib/money/`: amounts, balances and the rules for corrections and forgiving. No screen, nothing saved.
- `src/app/app-root.ts`: which screen is open, and saving.
- `src/lib/record.ts`: everything the screens show, worked out from the list of changes.
- `src/lib/`: other logic without a screen. `sentences.ts` says a balance in words, `statement.ts` writes the text
  sent to one person, `page.ts` the page to print and sign.
- `src/lib/import.ts`: reads old records pasted as text, and works out what they would add.
- `src/app/`: the screens, and `native.ts` for everything Android.
- `src/lib/record-file.ts`: the encrypted record file ([docs/RECORD-FILE.md](docs/RECORD-FILE.md)).
- `src/app/record-store.ts`: reads and writes that file. "Saved" is said only when the new file is on the disk.
- `android/app/src/main/java/org/openwaqf/maktuba/`: the small Android side. `SafeFile.java` swaps a new file in.
- `android/app/src/main/res/xml/`: what Android's own backup may carry. Only the encrypted record.
- [docs/TESTING.md](docs/TESTING.md), [docs/TRANSLATIONS.md](docs/TRANSLATIONS.md),
  [docs/PRIVACY.md](docs/PRIVACY.md).

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). Free to use, change and share. You may not sell it, or use the code for business.
