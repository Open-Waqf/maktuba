# The record file

Everything the owner writes is one file, `record/<record id>.mkt`, in the app's own folder. The code is
`src/lib/record-file.ts`. This is **format 1**. It may still change until the review planned before real data goes in.
After that, every later version must open it: `tests/fixtures/record-1.mkt` is kept for that, and a test opens it on
every run.

## What is in it

| Part | Bytes | Readable without the key |
|---|---|---|
| `MKTB` | 4 | yes |
| Format number | 2 | yes |
| Length of the head | 2 | yes |
| Head, as JSON: record id, phone id, when the record was started, when this file was written, number of changes | as said | yes |
| For each change: its length, then a nonce (12), then the change encrypted with its tag (16) | 4 + length | only the length |
| Seal: a nonce (12) and a tag (16) | 28 | no |

A change is one thing the owner did (a person, an entry, a cancellation, a forgiven debt, the owner's name, an export),
as JSON, together with the moment it was written. The list only grows: nothing in it is ever changed.

## How it is protected

- The owner's key is 128 bits, made at random by the app. The key that encrypts is made from it and from the record id
  (HKDF, SHA-256), so each record has its own.
- Each change is encrypted on its own with AES-256-GCM. It is tied to its record and to its place in the file: a block
  that was moved, or taken from another record, does not open.
- The seal ties the head, and so the number of changes, to the key. A file cut short, or with a changed head, is seen.

## What the app does with a file that is not right

| What is found | What the owner sees | Is the file written again? |
|---|---|---|
| Not a record, another key, cut short, a changed head, or no key on this phone | "The record on this phone could not be read" | Never |
| A newer format | "Written by a newer version of Maktuba" | Never |
| Some changes do not open (a changed byte), the rest is whole | The rest, and how many could not be read | Yes. The damaged blocks are carried along, byte for byte. |

Nothing is ever deleted because it could not be read.

## How it is written

Each save builds the whole new file. Changes already in the file keep their bytes; only the new ones are encrypted.
Android writes it as `<name>.new`, forces it to the disk, then puts it in place of the old file in one step
(`SafeFile.java`). The app says "saved" only after that. If the app is killed at any moment, the file is the old one or
the new one, whole. Saves wait their turn, so two at the same moment cannot lose one.

## The copy outside the phone

After each save, the record file is copied as it is, encrypted, into the folder the owner chose
(`CopyJob.java`, `FolderCopy.java`). The save does not wait for the copy.

- **Name.** `maktuba-<record id>.mkt`. The new copy is written as `<name>.new`, the copy before it becomes
  `<name>.old`, then the new one takes the name. Killed at any moment, a whole copy is still in the folder, under the
  name or as `.old`.
- **Never over someone else's copy.** Only a file this install wrote itself is replaced. A copy of this record that
  is already in the folder (from an earlier install, or from the phone the record came from) may hold more than the
  phone does: it keeps its name, and ours gets the next number, `maktuba-<record id>-2.mkt`, then `-3`. The same
  happens when the record on the phone is shorter than its last copy. The copy of another record has another name and
  is never touched; the owner is told once that it is there.
- **One phone writes.** A phone that finds a copy of its record with a higher number than its own, which it did not
  write, knows that another phone continues the record. It stops writing and says so. It looks at each start, each
  return to the app and before each copy. Only names are read. A folder that does not answer changes nothing, so a
  phone with no network learns it later; what it wrote meanwhile stays in its own file and never replaces the other.
- **Second chance.** Each copy first plans a job with Android (JobScheduler, about 15 minutes later, then with longer
  waits). It runs with no screen and no key, also when the app is closed, and is cancelled when the copy is written.
  It needs no permission, so it does not survive a phone restart: the app tries again when it is next opened.
- **When it fails.** After a failed try and a second one two seconds later, the home screen says so, with the day of
  the last copy, "Try again" and "Send the file". When the folder is gone or the right on it was taken away, it asks
  for a folder.
- **What Android remembers** (preferences `copy`, in no backup): the folder, the name of our copy, its size, the day of
  the last copy, and whether a change still waits. The right on a folder does not survive a new install.
- The app cannot check a copy by reading it back: a folder in the cloud reports a size of 0 while it is still sending.

## Bringing a record back

Offered only where nothing is written: an empty app, or a record that Android's backup brought back without its key
(`restore` in `src/app/record-store.ts`).

- The owner chooses a file in Android's file screen. Its head is read without the key, to show the day it was written.
- The key is typed or photographed. It is taken only when it opens the file whole. A file that is cut or changed is
  refused, because it could hide a loss: the copy before it is in the folder as `.old`.
- Only then is anything written: first the key (`local.json`, with a new phone id and the day as the day of the
  check), then the record file, exactly as it was in the copy. Killed between the two, the app is still empty and the
  copy can be brought back again.
- When Android brought the record back, the file is already there and only the key is written.
- When both exist, the record that came with the phone is used if it is the same record and holds more than the
  chosen copy.
- The new phone id means the next copy gets the next number in the folder, which is how the old phone learns that the
  record moved.

## The key

The key is made at the first save. It is kept in `local.json`, next to the record folder and outside what Android's
backup takes.

| In `local.json` | When |
|---|---|
| `secret`: the key as it is | From the first save. On a phone with no screen lock, always. |
| `locked`: the key locked by the phone | From the next opening on a phone with a screen lock |
| `checked`: a day | The owner typed the printed key and it was the right one |

- **Locked by the phone.** A second key lives in the phone's secure hardware (Android Keystore, AES-256-GCM) and never
  leaves it. It works only after the fingerprint or the screen lock. On Android 11 and newer each use asks by itself.
  Android 8 to 10 cannot do that with a PIN, so there the key works for 15 seconds after the prompt (`KeyVault.java`).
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
  page.
- **Opening.** The phone asks at each start, and after one minute away. Time in the print or share screen that the app
  opened does not count. The lock screen then covers what was open: nothing typed is lost, and the record stays in
  the app's memory until Android closes the app.

## Not yet

- A record that comes back from a backup has no key on the phone: it shows as "could not be read" until the owner's
  key can be typed there.
