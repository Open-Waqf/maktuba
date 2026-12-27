# Maktuba (مكتوبة)

A private record of what you owe, what others owe you, and what you keep for other people (amanah).
No account, no server, no internet permission.

**State: not an app yet.** This folder holds a throwaway test build, "Maktuba Dev". It answers four
questions on a real phone before any real screen is built. It holds invented data only.

## The four tests

| # | Question | Buttons |
|---|---|---|
| 1 | Can the app write an encrypted copy into a folder the owner chose once (for example Google Drive), later and without asking again? | Choose the folder, Write a copy now, Write a copy in 20 seconds, Show the folder |
| 2 | Can a random key be locked in the phone's key store and opened only with the fingerprint or the screen lock? | Make a key and lock it, Unlock the key |
| 3 | Does Android's own backup carry the encrypted record file, and only that file, to a fresh install? | Write the record file, Read the record file |
| 4 | Does the phone print a page with English and Arabic correctly, or save it as PDF? | Print the sample page |
| 5 | Is a copy still written later, when the app is closed? | Plan copies with the app closed |

## Results (27 December 2026, Moto G75 5G, Android 16)

| # | Result | What was seen |
|---|---|---|
| 1 | Passed | A folder in Google Drive was chosen once. Two copies were written with no screen from the app, one of them 20 seconds later while the app was in the background. Each took about one second. Drive accepted "write a new file, rename the old one, rename the new one", with no double file. The right on the folder was still there when read again. |
| 2 | Passed | A 256-bit key was locked by a key kept in the phone's trusted hardware. It came back the same after the fingerprint, in about two seconds including the touch. |
| 3 | Passed | After a forced backup, the app was removed and installed again. The record file came back with the same content. The locked key and the folder right did not come back, as intended. |
| 4 | Passed | The phone's print screen opened with the page and saved it as PDF. The owner checked the Arabic half: letters joined, right to left, amounts in the right order. No PDF library and no font file were needed. |
| 5 | Passed, but late | Copies planned with Android's scheduled work, then the app closed. The one due after 15 minutes was written 28 minutes late, while the phone was in deep sleep. The one due after 2 hours was written 10 minutes late. Both worked with no app process running. |

What test 5 means: a copy can be written with the app closed, but Android chooses the moment. The copy written right
after each change, while the app is open, stays the main way. Scheduled work is a second chance only. It also adds four
permissions (keep awake, network state, start after a reboot, foreground service). None of them is internet access.

What these tests do not show yet:

- A restore on a second phone, and a backup made by Android on its own schedule (test 3 forced it on the same phone).
- Phones other than this one, and Android older than 16.
- After a restore, the file's date is wrong (it shows 1970). The date of a copy must be stored inside the file.
- While a file is being written, Drive reports its size as 0. The app cannot check a copy by its size right after writing.

## Build

Needs Node 24, a JDK 21 and the Android SDK.

```
npm install
npm run android:build
```

The test build has the id `org.openwaqf.maktuba.dev` and installs next to any other app.

## Where things are

- `src/main.ts`, `index.html`: the test page.
- `android/app/src/main/java/org/openwaqf/maktuba/SpikePlugin.java`: the Android side of the four tests.
- `android/app/src/main/res/xml/backup_rules.xml`, `data_extraction_rules.xml`: what Android's backup may carry.
