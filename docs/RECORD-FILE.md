# The record file

Everything the owner writes is one file, `record/<record id>.mkt`, in the app's own folder. The code is
`src/lib/record-file.ts`. This is **format 1**. Every later version must open it: `tests/fixtures/record-1.mkt` is kept for that, and a test
opens it on every run.

## What is in it

| Part | Bytes | Readable without the key |
|---|---|---|
| `MKTB` | 4 | yes |
| Format number | 2 | yes |
| Length of the head | 2 | yes |
| Head, as JSON: record id, phone id, when the record was started, when this file was written, number of changes | as said | yes |
| For each change: its length, then a nonce (12), then the change encrypted with its tag (16) | 4 + length | only the length |
| Seal: a nonce (12) and a tag (16) | 28 | no |

A change is one thing the owner did (a person, an entry, a cancellation, a forgiven debt, the owner's name, an export,
a line of what the family must find),
as JSON, together with the moment it was written. The list only grows: nothing in it is ever changed. Numbers are
written with the high byte first.

A kind of change that a version does not know is kept in the file as it is and counted as not read. So a new kind
can be added without a new format number, and an older version never loses it.

## How it is protected

- The owner's key is 128 bits, made at random by the app. The key that encrypts is made from it and from the record id
  (HKDF, SHA-256), so each record has its own.
  The salt is the record id and the info is `maktuba record 1`.
- Each change is encrypted on its own with AES-256-GCM. It is tied to its record, to its place in the file and to the
  change before it: its associated data is `maktuba 1 block <record id> <place> ` followed by the tag of the block
  before (16 zero bytes for the first). A block that was moved, taken from another record, or written after a
  different past does not open.
- The seal ties the head, and so the number of changes, and the last change to the key: its associated data is
  `maktuba 1 seal `, the bytes of the head, then the tag of the last block. A file cut short, with a changed head, or
  whose last change was swapped for another one, is seen.
- So two phones that both went on from the same copy cannot be mixed into one file that looks whole.
- The price: a hit on the last 16 bytes of a change also hides the change after it. On the last change it makes the
  whole file unreadable. The copy before, kept as `.old`, is the way back.

## What the app does with a file that is not right

| What is found | What the owner sees | Is the file written again? |
|---|---|---|
| Not a record, another key, cut short, a changed head, a changed end of the last change, the file of another record, a key file that makes no sense, or no key on this phone | "The record on this phone could not be read" | Never |
| A newer format | "Written by a newer version of Maktuba" | Never |
| Some changes do not open (a changed byte), the rest is whole | The rest, and how many could not be read | Yes. The damaged blocks are carried along, byte for byte. |

Nothing is ever deleted because it could not be read.

## How it is written

Each save builds the whole new file. Changes already in the file keep their bytes; only the new ones are encrypted.
Android writes it as `<name>.new`, forces it to the disk, then puts it in place of the old file in one step
(`SafeFile.java`). The app says "saved" only after that. If the app is killed at any moment, the file is the old one or
the new one, whole. Saves wait their turn, so two at the same moment cannot lose one.

A record only grows, so Android refuses to put a file with fewer bytes in place of the record that is there
(`SafeFile.grow`). When the record folder is there but cannot be listed, the app says the record could not be read. It
does not take it for an empty app.

## The copy outside the phone

After each save, the record file is copied as it is, encrypted, into the folder the owner chose
(`CopyJob.java`, `FolderCopy.java`). The save does not wait for the copy.

- **Name.** `maktuba-<record id>.mkt`. The new copy is written as `<name>.new`, the copy before it becomes
  `<name>.old`, then the new one takes the name. Killed at any moment, a whole copy is still in the folder, under the
  name or as `.old`.
- **Never over someone else's copy.** Only a file this install wrote itself is replaced. A copy of this record that
  is already in the folder (from an earlier install, or from the phone the record came from) may hold more than the
  phone does: it keeps its name, and ours gets the number after the highest one in the folder,
  `maktuba-<record id>-2.mkt`, then `-3`. Files ending in `.old` and `.new` count too. The same happens when the
  record on the phone is shorter than its last copy. An install that brought the record back never takes the name
  without a number. The copy of another record has another name and
  is never touched; the owner is told once that it is there.
- **One phone writes.** A phone that finds a copy of its record with a higher number than its own, which it did not
  write, knows that another phone continues the record. It stops writing and says so. An install that started the
  record and has no copy in this folder yet stops when it finds a copy with a number: only a phone that took the
  record over writes one. The copy without a number is never a take-over, because a phone that takes a record over
  never uses that name. It is this phone's own, from an earlier time in the folder or put there by hand. An
  install that brought the record back is not stopped by the copies it came from.
- **A folder the owner comes back to.** The names this install wrote are remembered with their folder
  (`CopyJob.oursIn`), also after the owner changes the folder. Back in a folder it used before, the phone knows its
  own copies and goes on, under the next free name. Without this it would take them for another phone's and stop
  itself, with no way out. The mark `restored` reaches Android with the record itself and with each look, so a
  phone that chose its folder before bringing the record back is not stopped by the copy it came from. It looks at each start, each
  return to the app and before each copy. Only names are read. A folder that does not answer changes nothing, so a
  phone with no network learns it later; what it wrote meanwhile stays in its own file and never replaces the other.
- **Second chance.** Each save, also one made before the copy is tried, and each copy first plan a job with Android
  (JobScheduler, 15 minutes later at the earliest, then waits that start at 30 minutes and double). It runs with no screen and no key, also when the app is closed, and is cancelled when the copy is written.
  It needs no permission, so it does not survive a phone restart: the app tries again when it is next opened.
- **When it fails.** After a failed try and a second one two seconds later, the home screen says so, with the day of
  the last copy, "Try again" and "Send a backup of my record". When the folder is gone or the right on it was taken away, it asks
  for a folder.
- **What Android remembers** (preferences `copy`, in no backup): the folder, its name as its app gave it (only shown), the record id, the name of our copy, its
  size, the moment of the last copy, whether a change still waits, the last problem, whether the question was asked,
  whether this install wrote a copy, whether it brought the record back, whether another phone continues the record,
  and one note to show once. The right on a folder does not survive a new install.
- **Another folder.** Chosen in the settings. The right on the old folder is given back, what is in it stays, and the
  first copy in the new folder is written at once. Nothing in the new folder was written by this install, so the
  rules above apply as for a first folder.
- The app cannot check a copy by reading it back: a folder in the cloud reports a size of 0 while it is still sending.

## Bringing a record back

Offered only where nothing is written: an empty app, or a record that Android's backup brought back without its key
(`restore` in `src/app/record-store.ts`).

- The owner chooses a file in Android's file screen. Its head is read without the key, to show the day it was written.
- The key is typed or photographed. It is taken only when it opens the file whole and every change in it opens. A
  file that is cut, or has one changed byte in a change, is refused, because it could hide a loss: the copy before
  it may be in the folder as `.old`. The seal alone does not see a changed byte inside a change (it holds the end
  of each one), so `decode` counts those apart, as `damaged`. On the phone itself such a file is still read, see
  the table above. A copy to bring back is held to more.
- Only then is anything written: first the key (`local.json`, with a new phone id, the day as the day of the check,
  and the mark `restoring`), then the record file, exactly as it was in the copy, then `local.json` again without the
  mark. Killed between the first two, the next start finds the mark and no record file, and drops the key file: the
  app is empty again and the copy can be brought back again. Without the mark, a new entry would have started a second
  record with the same id and key.
- When Android brought the record back, the file is already there and only the key is written.
- When both exist and are the same record, and both are whole, one must hold the other, change for change. The
  longer one is kept. If they went two ways, the copy is refused and nothing is replaced.
- When the record that Android brought back is cut or changed and the chosen copy of the same record is whole, the
  copy is taken. The file that came back is not deleted: it is moved to `<name>.mkt.damaged` in the same folder
  (`SafeFile.aside`), after the key is written and before the copy is. Without this the app could never be used on
  that phone.
- When the key does not open the chosen file but opens the record that Android brought back, that record is the one
  of this key, and it is opened.
- `local.json` keeps `restored`. With it the next copy gets a number in the folder, which is how the old phone learns
  that the record moved.

## The key

The key is made at the first save, or when the owner opens the key screen before that. It is kept in `local.json`, next to the record folder and outside what Android's
backup takes.

| In `local.json` | When |
|---|---|
| `secret`: the key as it is | From the first save. On a phone with no screen lock, always. |
| `locked`: the key locked by the phone | From the next opening on a phone with a screen lock |
| `checked`: a day | The owner typed or photographed the printed key, and it was the right one. A key typed where there is no record to open is taken, but not called checked. |
| `restored` | This install brought the record back from a copy |
| `restoring` | Only between the two writes of a restore |

- **Locked by the phone.** A second key lives in the phone's secure hardware (Android Keystore, AES-256-GCM) and never
  leaves it. It works only after the fingerprint or the screen lock. On Android 11 and newer each use asks by itself.
  Android 8 to 10 cannot do that with a PIN, so there the key works for 15 seconds after the prompt (`KeyVault.java`).
- **Shown only after the phone asks again.** The key screen opens after a new fingerprint or screen lock, each time,
  even when the record is already open (`shownKey`). An open record lets someone read the entries. A photo of the
  key would let them open every copy, for good. A phone with no screen lock has nothing to ask.
- **A new fingerprint does not destroy it.** Removing the screen lock does: Android then deletes what the hardware keeps.
- **The spare.** `secret` stays next to `locked` until the key is checked, then goes at the next opening by the phone.
  Without it, someone who removes the screen lock before printing the key would lose the record for good. With it, a
  person who can read the app's private files on an unlocked phone can read the key during that time.
- **The phone lost its key.** With the spare, the record opens and the key is locked again. Without it, the app asks
  for the printed key. A typed key is taken only when it opens the record. Nothing on the disk changes before that.
- **Printed.** 40 digits: the 128 bits as a number of 39 digits, then one check digit (Damm), which catches any single
  wrong digit and any two neighbours swapped. The QR code holds `maktuba-key-1:` and the same 40 digits
  (`src/lib/key.ts`).
- **Checked.** The owner types the 40 digits, or photographs the QR code of the sheet with the phone's camera app
  (`QrPhoto.java`, ZXing). The key in the photo is compared with the key on the phone. The photo never enters the web
  page. It is deleted at once, and again at each start of the app in case the app was killed in between.
- **No picture of the key.** While the key, the sheet, the check or the restore is on the screen, Android refuses
  screenshots and screen recording (`shield`).
- **Opening.** The phone asks at each start, and after one minute away. Time in the print or share screen that the app
  opened does not count. The lock screen then covers what was open: nothing typed is lost, and the record stays in
  the app's memory until Android closes the app.

## Known and left open

- If the record folder ever held two record files, the app would open the first and say nothing about the other.
  The app never writes a second one.
- A file cut in the middle of its head gives the same "could not be read" as any other damage.
- On Android 8 to 10 a weak face unlock may open the key, because those versions cannot ask for a strong one with a PIN.
- A cloud folder can show an old list of names for a while. A copy may then get a number that is already taken; no
  file is lost, there are only two copies with close names.
- `CopyJob`, the folder access and `KeyVault` have no test that runs without a phone. They were checked by hand.
