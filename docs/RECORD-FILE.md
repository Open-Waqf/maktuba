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

## Not yet

- The key is in `local.json`, next to the record folder and outside what Android's backup takes. It is not locked
  behind the fingerprint yet, so only the test app saves.
- A record that comes back from a backup has no key on the phone: it shows as "could not be read" until the owner's
  key can be typed.
