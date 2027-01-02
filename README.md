# Maktuba (مكتوبة)

A private record of what you owe, what others owe you, and what you keep for other people (amanah), with a page
for what your family must find. No account, no server, no internet permission.

"Maktuba" is Arabic for "written".

## Why

A debt should be written down. A person can die before a debt is paid, or before something kept for someone else
is given back. Then the family does not know what is owed, to whom, or where anything is. Maktuba keeps that
record private on the phone, and lets the family find it when it is needed.

**Amanah** (Arabic: أمانة, a trust) is money or a thing that someone left with you, to keep or to pass on to
someone else. It stays theirs. Example: your aunt gives you 500 to hand to her son when he marries. The app never
counts an amanah as yours, and never adds it to what you owe.

## What it does

- Write what you gave or received, as a debt or an amanah (the button says "Safekeeping (amanah)"), in any
  currency. Open a person, correct, cancel or repeat an entry, take a repayment in another currency, note what you
  both agreed and the day to pay by.
- Forgive a debt, all of it or a part. A forgiveness written by mistake can be cancelled: it stays in the history,
  crossed out.
- Send one person their entries as text, read the totals, and print the page to sign with two witnesses, or save
  it as PDF.
- Dates can be shown in the Hijri calendar (Umm al-Qura), with a correction of one day when the moon was seen on
  another day. The record always keeps the Gregorian day; a statement and the printed page carry both.
- **For my family**: a second page with what the family must find if something happens to you. It has four parts:
  who to call first, where the papers are, where the money is, and what you have not fulfilled yet (a missed
  fast, a vow, zakat not yet paid). These lines are part of the same encrypted record, and of the page you print and
  sign. The app gives no ruling on them: it says to ask a scholar.
- Bring in old records from a notebook, a sheet or another app, as lines of text. An AI app can prepare the lines
  from a ready request. The app shows what it read before it writes anything.
- Save the whole record as an Excel file, to read it elsewhere. That file is not encrypted: the app warns, and the phone
  asks for the fingerprint or the screen lock, each time. It cannot bring the record back.
- Everything is kept in one **encrypted file**. Its key is locked by the phone and opens with the fingerprint or the
  screen lock. It can be printed and checked.
- After each change, an encrypted copy is written into a folder you choose, for example in Google Drive. On a new
  phone, the record comes back from that copy, or from Android's own backup, with the printed key.

How it is used:

1. Write the first entry.
2. Choose a folder for the encrypted copy.
3. Print the key, keep the paper at home, and check it in the app.
4. Fill "For my family", then print the whole record and sign it with two witnesses.
5. On a new phone, bring the record back with the copy and the printed key.

## What it is not

Maktuba moves no money, lends nothing and charges nothing. It adds no interest and no late fee, and suggests no
exchange rate. It does not work out zakat. It is not a will and does not share out an estate. It gives no
religious ruling: the printed page says so too.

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

On GitHub, every push and pull request to `develop` runs that command, builds the Android app with its unit
tests, and runs `npm run check:android` (`.github/workflows/ci.yml`). Nothing is published from there.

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
| `npm run android:release` | Build the signed bundle for Google Play and check it (`android/keystore.properties`, not in git) |
| `npm run release`       | Set the version, run every check, commit, tag, push, then build the signed bundle                  |
| `npm run play:screenshots -- <folder>` | The Google Play screenshots, banners and icon, from the built app (`npm run build` first) |

Maktuba Dev has its own id (`org.openwaqf.maktuba.dev`) and its own data. Tests erase that data: never put
real entries in it.

A release: `npm run release -- --dry-run` shows what would happen, `npm run release` does it. The first release
keeps `versionCode 1`; give the version (`npm run release -- 0.1.0`). The signing key is not in the repo:
`android/keystore.properties` points to it.

## Where things are

- `src/lib/money/`: amounts, balances and the rules for corrections and forgiving. No screen, nothing saved.
- `src/app/app-root.ts`: which screen is open, and saving.
- `src/lib/record.ts`: everything the screens show, worked out from the list of changes.
- `src/lib/`: other logic without a screen. `sentences.ts` says a balance in words, `statement.ts` writes the text
  sent to one person, `page.ts` the page to print and sign.
- `src/lib/import.ts`: reads old records pasted as text, and works out what they would add.
- `src/lib/readable.ts`: the whole record as three tables, and `xlsx.ts` writes them as an Excel file.
- `src/app/`: the screens, and `native.ts` for everything Android.
- `src/lib/record-file.ts`: the encrypted record file ([docs/RECORD-FILE.md](docs/RECORD-FILE.md)).
- `src/app/record-store.ts`: reads and writes that file. "Saved" is said only when the new file is on the disk.
- `android/app/src/main/java/org/openwaqf/maktuba/`: the small Android side. `SafeFile.java` swaps a new file in.
- `android/app/src/main/res/xml/`: what Android's own backup may carry. Only the encrypted record.
- [docs/TESTING.md](docs/TESTING.md), [docs/TRANSLATIONS.md](docs/TRANSLATIONS.md),
  [docs/PRIVACY.md](docs/PRIVACY.md).

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE). Free to use, change and share. You may not sell it, or use the code for business.
