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

## The record file

- `tests/unit/record-file.test.ts`: the format. A file cut at any byte, a changed byte, a moved block, another key, a
  newer format. It also opens `tests/fixtures/record-1.mkt`, the first file of format 1, which must open forever.
  Never make it again: a real record of that format may exist.
- `tests/e2e/record-file.spec.ts`: the app is "killed" at five moments of a save (the fake Android bridge stops
  answering), for the first save and a later one. The record must open after each, and the next save must work. Also:
  a record that does not open is never written over, and nothing readable is left in storage.
- `android/app/src/test/.../SafeFileTest.java`: the swap of the new file, with a half-written file left behind; a file set aside keeps its
  bytes, under a name of its own.

## The key and the opening

- `tests/unit/key.test.ts`: the 40 digits. Every single wrong digit and every swap of two neighbours is refused.
- `tests/unit/qr.test.ts`: the QR code paints exactly the squares the library worked out, inside its white border.
- `tests/e2e/key.spec.ts`: with the fake Android bridge. The first save makes the key and the next opening locks it. A
  closed prompt leaves the record closed. After a minute away the phone asks again and what was being typed is still
  there; time in the print screen does not count. A phone with no screen lock opens without a prompt and says the risk
  in red. The key is shown, printed and checked by typing, Arabic digits included. The spare goes after the check.
  The phone's key lost before the check: the record still opens. Lost after it: only the printed key opens it, and a
  wrong one changes nothing. The app killed while the key is being locked: the record still opens. The key is shown
  only after the phone asked again, and not when that question is closed.
- `android/app/src/test/.../MaktubaPluginTest.java`: which Android versions ask at each use, and that only a phone
  with no screen lock counts as "the key is lost".
- The photo of the key: `tests/unit/qr.test.ts` keeps `tests/fixtures/key-qr.pbm` equal to the code the app draws,
  and `MaktubaPluginTest.java` reads that code with the app's own reader, also small and turned in a big picture. So
  a sheet printed by the app is readable by the app. `tests/e2e/key.spec.ts`: no camera app, no photo taken, no code,
  a code that is no key, another key, the right key; time in the camera app does not lock.
- The fake bridge cannot show that the phone's hardware really refuses without the fingerprint. That is seen on a
  phone and on an Android 10 emulator, below.

## The copy in a folder

- `FolderCopyTest.java`: stopped at each step of a copy, a whole copy is still in the folder and the next run puts
  things right; a folder that refuses changes nothing; the copy of another record, and a copy of this record that this
  install did not write, are never touched; a phone that comes back to a folder it used before is not stopped by
  its own copies there, and what it wrote in one folder says nothing about another.
- `tests/e2e/copy.spec.ts`: the question once after the first saved entry, "Not now" and the Back button, a folder
  screen closed or missing, every change copied, a failed copy (the entry is saved, the copy before is untouched, the
  next opening tries again), a folder that is gone, another copy in the folder said once, the app killed while copying,
  a folder that never answers, time in the folder screen does not lock.
- The fake bridge has no real folder. Android's folder screen, Google Drive, and the job that runs with the app closed
  are seen on a phone only.

## Bringing a record back

- `tests/e2e/restore.spec.ts`: a copy brought back with the typed key and with a photo of it; a key with digits
  missing, the key of another record, a file that is not a record, a copy cut short, a file screen closed or failing
  (nothing is written in any of them); the record that Android brought back, which has no way around the key; the app
  killed between the key and the record; a copy with one changed byte inside a change, refused; a record that came
  back damaged, set aside and never deleted when a whole copy is chosen; a wrong file chosen once, which does not
  stop the right key; no restore offered once something is written; the old phone that only shows
  the record and says why when the owner tries to write.
- `FolderCopyTest.java`: the numbers of the copies. The phone that takes a record over is not stopped by the copy it
  came from, and the old one is stopped by the new copy.
- The fake bridge has no file screen and no second phone. Both are seen on phones only.

## Phone flows and the fingerprint

From the second flow on, the phone asks for the fingerprint or the screen lock at each restart of the app: five times
in a full run. Touch the sensor when it asks. The flows wait one minute for it.

## The settings

`tests/e2e/settings.spec.ts`: the language list (each language in its own words, kept, and back to the phone's
language), the three themes (kept, Android told), the copy row (folder name, day and time of the last copy, another
folder, a folder screen closed with no choice, no folder yet), the backup sent from the settings, and the names of the
three files in English and Arabic.

`tests/unit/hijri.test.ts` and `tests/e2e/hijri.spec.ts`: dates shown in Hijri. Known Umm al-Qura days, the
correction of one day across the end of a month and of a year, both days in a statement and on the printed page,
a person's history by Hijri month, the Hijri day under the date of a new entry, the choice kept, and a phone
without this calendar, where dates stay Gregorian and the setting is hidden. The record keeps the Gregorian day.

- Not tested: all of this on a phone. Whether every folder app gives a name for its folder is not known; without a
  name the row shows only the last copy. No automated test compares the Hijri day of an Android WebView with the
  tests' browser.

## Forgiving a debt

`tests/unit/money/ledger.test.ts`: what is left after a forgiveness, a repayment found later, a forgiven line that
is cancelled and never corrected. `tests/e2e/forgive.spec.ts`: all of it or a part, more than the debt refused,
"Give more time instead", an amanah never offered, a forgiveness written by mistake cancelled and kept crossed out,
a failed save, a double tap.

- With the keyboard open, the sentence under the amount must stay in sight. The test runs at 393 and 320 px wide:
  the fonts on GitHub are wider than on a laptop, and only the narrow width shows the same wrapping here.

## Upright only

The app is held upright on a phone (`android:screenOrientation="portrait"`). `npm run check:android` reads the built
app to prove it. Android ignores this on tablets and folded-out screens: there the app follows the device, and those
screens were not tested.

## What the family must find

`tests/unit/record.test.ts` and `tests/unit/page.test.ts`: the lines of each part, a changed and a removed line, the
guard against a full card or account number, and the page. `tests/e2e/family.spec.ts`: the tab, the four parts,
changing and removing a line, the guard, a person taken from the record, a save that fails, the whole record on one
page in English and Arabic, and a phone the record has left.

## Bringing in old records

The format is two fixed lines (`maktuba-import-1`, then the column names) and one line per entry. `src/lib/import.ts`
reads it and never writes. Each entry's id is worked out from what its line says, so the same text twice adds nothing.

`tests/unit/import.test.ts`: the answer of an AI app with talk around a code block, commas, tabs and quoted fields,
every reason a line is refused (a comma in an amount is never read, whatever the currency), Arabic names and
digits, signs nobody sees taken out of names and notes, the limit of 5,000 lines, a name already in the record, a
name that two people in the record share (the line is left out, not guessed), the same text twice, two lines that
say the same, and an entry brought in and then cancelled. `tests/e2e/import.spec.ts`: the request copied, the list shown before anything is written, all
entries saved in one write or none, a text that is not in the format, bad lines with their reason, the format screen,
every line shown however many, a save that fails, Arabic, and a phone the record has left.

## Large text

`tests/e2e/large-text.spec.ts` runs at 320 px with the text at 200%, as on a phone with the largest text and display
size: no word cut in two on the home list and in a new entry, nothing off the side of the screen, and a name longer
than the screen still fits.

## The Excel file

`tests/unit/xlsx.test.ts`: the file is a whole ZIP (each checksum is compared with Node's own), a text is never a
number or a formula, amounts are exact to the last decimal, signs that XML refuses are left out.
`tests/unit/readable.test.ts`: the three tabs, two people with one name, a corrected and a cancelled entry, a repayment
in another currency, a removed family line left out, Arabic. `tests/e2e/readable.spec.ts`: the warning, the fingerprint
asked at each save, also just after the app was opened and before the key was ever locked; nothing made when the
question or the file screen is closed; a save that fails; a phone with no screen lock.

- The fake bridge has no file screen. Saving, and opening the file in a spreadsheet app, are seen on a phone only.

## What Android does, and the code relies on

Found on a real phone. A change to the code around these needs a phone to check it.

- `localStorage` written less than a second before the app is stopped can be lost. It is for looks only (language,
  theme, calendar). The record file is forced to the disk before the app says "saved".
- Android reports a page saved as PDF as "completed" as soon as the file is written, and "cancelled" when the print
  screen is left. Only "completed" resets the count of changes since the last export.
- A folder in the cloud reports a size of 0 for a file it is still sending, and accepts "write a new file, rename the
  old one, rename the new one". The folder's app queues a copy written with no network and sends it later.
- A job planned with JobScheduler runs when Android chooses, often much later than asked.
- Android's own backup brings the record folder back when the app is installed again, also over adb. A file's date
  is not kept by it, so the date of a record is inside the file.
- The phone's camera app takes the photo of the key and keeps no copy. The app needs no camera permission.
- An empty date field shows the browser's words for day, month and year, and in Arabic their letters are in the
  wrong order. The app hides them and shows its own hint. The field is drawn in the direction of the phone's
  language, also when the app is in another one (`tests/e2e/date-side.spec.ts`).
- The system text size enlarges letters only: a padding in `em` keeps its size. A browser with a bigger root font
  enlarges both, so a large-text layout that is right in the tests still needs a look on a phone.
- TalkBack ignores swipes sent over adb, and a tap sent over adb goes straight to the app. What it says has to be
  heard with a finger on the phone. `uiautomator dump` shows the names it is given, with TalkBack off.
- Capacitor's `initialViewportFitValueHint` keeps the first screen from jumping at a cold start.

## Not covered by tests

- `CopyJob`, the folder access and `KeyVault` run only on a phone or an emulator. They have no test without one.
- A full disk and a power cut during a write, on a real phone. The fake bridge covers the first.
- A paper printer, which may finish after the app is closed.
- A fingerprint on Android 8 to 10, face unlock, tablets and folded-out screens.
- Folder apps other than Google Drive.
- A restore on a second phone, and the first phone then going read-only.
