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

## The record file

- `tests/unit/record-file.test.ts`: the format. A file cut at any byte, a changed byte, a moved block, another key, a
  newer format. It also opens `tests/fixtures/record-1.mkt`, the first file of format 1, which must open forever.
  `MK_MAKE_SAMPLE=1 npx vitest run tests/unit/record-file.test.ts` makes it again: only until the format is reviewed.
- `tests/e2e/record-file.spec.ts`: the app is "killed" at five moments of a save (the fake Android bridge stops
  answering), for the first save and a later one. The record must open after each, and the next save must work. Also:
  a record that does not open is never written over, and nothing readable is left in storage.
- `android/app/src/test/.../SafeFileTest.java`: the swap of the new file, with a half-written file left behind.

## Seen on the phone (29 December 2026, Moto G75 5G, Android 16): the record file

- The app's process was killed around a save 54 times. The record was whole every time. A save takes about 30 ms
  from the tap to the disk, so most kills came after it. One came during the write: a half-written `.new` file was
  left, the record had its old content, whole, and the next save worked and left no leftover.
- The phone froze and restarted by itself during these tests, for a reason not found. The entry saved just before was
  whole after the restart.
- No file of the app holds a readable name (searched in the app's whole data folder).
- Speed, three runs each. 20 entries: 0.45 s from the page to the first screen, 30 ms for a save. 5,000 entries
  (1.3 MB): 1.2 s and 210 ms.
- Not tested: a full disk on a real phone (only with the fake bridge), and a power cut during a write.

## The key and the opening

- `tests/unit/key.test.ts`: the 40 digits. Every single wrong digit and every swap of two neighbours is refused.
- `tests/unit/qr.test.ts`: the QR code paints exactly the squares the library worked out, inside its white border.
- `tests/e2e/key.spec.ts`: with the fake Android bridge. The first save makes the key and the next opening locks it. A
  closed prompt leaves the record closed. After a minute away the phone asks again and what was being typed is still
  there; time in the print screen does not count. A phone with no screen lock opens without a prompt and says the risk
  in red. The key is shown, printed and checked by typing, Arabic digits included. The spare goes after the check.
  The phone's key lost before the check: the record still opens. Lost after it: only the printed key opens it, and a
  wrong one changes nothing. The app killed while the key is being locked: the record still opens.
- `android/app/src/test/.../MaktubaPluginTest.java`: which Android versions ask at each use, and that only a phone
  with no screen lock counts as "the key is lost".
- The photo of the key: `tests/unit/qr.test.ts` keeps `tests/fixtures/key-qr.pbm` equal to the code the app draws,
  and `MaktubaPluginTest.java` reads that code with the app's own reader, also small and turned in a big picture. So
  a sheet printed by the app is readable by the app. `tests/e2e/key.spec.ts`: no camera app, no photo taken, no code,
  a code that is no key, another key, the right key; time in the camera app does not lock.
- The fake bridge cannot show that the phone's hardware really refuses without the fingerprint. That is seen on a
  phone and on an Android 10 emulator, below.

## Seen on an Android 10 emulator (31 December 2026): the key

The emulator's WebView is too old for the app's screens (Chrome 74), so the key code was called directly, through a
throwaway build made only for this.

- With a PIN and no fingerprint: locking a key shows the phone's "confirm your PIN" screen. Opening it shows it again
  and gives the same key back.
- The prompt closed with Back: "cancelled", and the next try works.
- A damaged locked key, the PIN removed, and the PIN removed then set again: "lost" each time, as intended.
- Found and fixed: after the PIN was removed and set again, Android could not delete the dead key, and no new key
  could be locked. The new key now takes its place.
- The window is marked secure (no picture in the recent apps, no screenshot).
- Not tested: a fingerprint on Android 8 to 10, and face unlock. A weak face unlock passes the prompt but does not
  open the key on these versions: the app then stays on its closed screen.

## The copy in a folder

- `FolderCopyTest.java`: stopped at each step of a copy, a whole copy is still in the folder and the next run puts
  things right; a folder that refuses changes nothing; the copy of another record, and a copy of this record that this
  install did not write, are never touched.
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
  killed between the key and the record; no restore offered once something is written; the old phone that only shows
  the record and says why when the owner tries to write.
- `FolderCopyTest.java`: the numbers of the copies. The phone that takes a record over is not stopped by the copy it
  came from, and the old one is stopped by the new copy.
- The fake bridge has no file screen and no second phone. Both are seen on phones only.

## Phone flows and the fingerprint

From the second flow on, the phone asks for the fingerprint or the screen lock at each restart of the app: five times
in a full run. Touch the sensor when it asks. The flows wait one minute for it.

## Seen on the phone (31 December 2026, Moto G75 5G, Android 16): the key

- The ten flows passed. The phone asked for the fingerprint at each of the five restarts, and the record opened after it.
- A record written before the key was locked (step "encrypted record file") opened after the first prompt, and its
  key was locked then.
- The key was read from the screen, typed back and accepted. After the next opening by the phone, the phone's own file
  held the locked key and the day of the check, and no longer the key as it is.
- Not tested on the phone: printing the sheet, one minute away, a closed prompt, a removed screen lock.


## Seen on the phone (31 December 2026, Moto G75 5G, Android 16): the photo of the key

- The phone's camera app opened and never asked for a camera permission. The photo was taken and confirmed there, and
  the app answered with the right sentence.
- After it, the app's photo folder was empty, and the phone's picture folders held the same number of files as
  before: the camera app kept no copy.
- The camera app only takes the photo: the code is read after the photo is confirmed. The line under the button says
  so, because the first try waited for the camera to find the code by itself.
- Not tested on the phone: the release build of the reader, a photo of a sheet on paper, and the larger reading size
  (a photo a little over 4000 wide is now read about 2000 wide and no longer about 1000; only the Android unit test
  shows it).

## Seen on the phone (31 December 2026, Moto G75 5G, Android 16): the copy in a folder

- After the first entry the question came. A folder in Google Drive was chosen in Android's folder screen.
- After each entry, the file in Drive was the record on the phone, byte for byte (same SHA-256, the phone read over
  adb, Drive read from a computer). The copy before it was there as `.old`. Two files left in the folder by an earlier
  test were not touched.
- In airplane mode the copy did not fail: Drive took the file on the phone and sent it later by itself.
- With a throwaway build whose copy could be made to fail: the red line came with "Try again" and "Send the file",
  the share menu opened with the file, and Android had the job planned about 15 minutes ahead. With the failure
  switched off and the app's process closed, the job was run by hand (`cmd jobscheduler run`): the copy was written,
  the same as the record, and nothing was left waiting.
- Not tested on the phone: the job at the moment Android chooses by itself, a folder deleted in Drive, a folder that
  already holds a copy of the same record, a folder app other than Drive, the release build, Android 8 to 15.

## Seen on the phone (31 December 2026, Moto G75 5G, Android 16): bringing a record back

- The app's data was erased, after checking that the copy in Google Drive was the record on the phone, byte for byte.
- On the empty app, the line under the button opened the restore. A copy was chosen in Android's file screen, from the
  folder in Google Drive, and the key was given. The people and their entries came back.
- The record on the phone was then the chosen file, byte for byte (same SHA-256). The phone's own file held a new
  phone id, the key, and the day of the check.
- The folder was chosen again. The copy was written beside the old one, as `maktuba-<record id>-2.mkt`. The old copy
  and its `.old` were not touched.
- The owner chose the `.old` copy without seeing it: the screen showed only the day, the same for both files. It now
  shows the time too.
- Not tested on the phone: the photo of the key during a restore, the old phone that only shows the record (it needs
  two phones), Android's backup bringing the record back with this build, the time now shown on the screen.

## After the review of the record file (31 December 2026)

A second reader went through the format, the key and the restore. Each thing fixed has a test:

- Two phones that went on from one copy cannot be mixed: `tests/unit/record-file.test.ts`.
- A restore stopped between the key and the record leaves an empty app; a damaged record that came back is never
  replaced by a chosen copy: `tests/e2e/restore.spec.ts`.
- A key file that makes no sense shows the problem and nothing is written over: `tests/e2e/record-file.spec.ts`.
- No picture of the screen while the key is on it; a key typed with no record to open is not called checked:
  `tests/e2e/key.spec.ts`.
- A record is never replaced by a shorter one: `SafeFileTest.java`. The numbers of the copies and the phone that
  stops: `FolderCopyTest.java`.
- Not tested: all of this on a phone. The format changed, so the records and copies written by earlier test builds no
  longer open ("could not be read", and they are not written over).

## The settings

`tests/e2e/settings.spec.ts`: the language list (each language in its own words, kept, and back to the phone's
language), the three themes (kept, Android told), the copy row (folder name, day and time of the last copy, another
folder, a folder screen closed with no choice, no folder yet), the backup sent from the settings, and the names of the
three files in English and Arabic.

- Not tested: all of this on a phone. Whether every folder app gives a name for its folder is not known; without a
  name the row shows only the last copy.

## Upright only

The app is held upright on a phone (`android:screenOrientation="portrait"`). `npm run check:android` reads the built
app to prove it. Android ignores this on tablets and folded-out screens: there the app follows the device, and those
screens were not tested.

## What the family must find

`tests/unit/record.test.ts` and `tests/unit/page.test.ts`: the lines of each part, a changed and a removed line, the
guard against a full card or account number, and the page. `tests/e2e/family.spec.ts`: the tab, the four parts,
changing and removing a line, the guard, a person taken from the record, a save that fails, the whole record on one
page in English and Arabic, and a phone the record has left.
