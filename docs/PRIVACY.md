# Privacy

What Maktuba keeps, where, and what leaves the phone.

- **What is kept.** Your language, theme and calendar, on your phone, chosen in the settings. Your entries are in one encrypted file, in the app's own
  folder. Without the key, the file shows its format, two ids made at random, the moment the record was started
  and the moment the file was written, and the number and size of the changes. Never a name or an amount.
- **The key.** It is made on your phone and never leaves it, except on the sheet you print. The phone's secure
  hardware locks it: the app opens only after your fingerprint or your screen lock, at each start and after one minute
  away. Until you have checked your printed key, the phone also keeps the key unlocked in a private file of the app,
  so that removing the screen lock cannot lose your record. That spare is removed once the key is checked.
- **A phone with no screen lock** cannot protect the key. The app still works, and says so in red in the settings:
  anyone who holds the phone can open the record.
- **The printed sheet** holds the key as digits and as a QR code. It is made only when you tap, by your phone's own
  print screen. Whoever has the sheet and a copy of the record can read it.
- **The photo of the printed key.** To check your sheet, the app opens your phone's own camera app for one photo. The
  app has no camera permission. The photo is written into a private temporary file of the app, read on the phone, and
  deleted at once, and again at each start of the app. It is not sent anywhere.
- **The list of recent apps** shows no picture of the record. On Android 12 and older this also blocks screenshots
  inside the app. On every version, no screenshot or screen recording can be taken while your key is on the screen.
- **The copy outside the phone.** You choose a folder once, in Android's own folder screen, for example in Google
  Drive. After each change the app writes the same encrypted file there. That folder is the only place outside its own
  storage the app can write to. The app has no internet access: the app of the folder (Drive, for example) sends the
  copy, and whoever runs that service then holds an encrypted file that only your key opens. The copy before the last
  one is kept beside it. You can say "Not now": the app then keeps a line on the home screen. The settings show the
  folder's name, as its app gives it, and when the last copy was written. You can choose another folder there: the
  copies in the old one stay where they are, and the app gives up its right on the old folder.
- **"Send a backup of my record"** is in the settings, and on the home screen when the copy cannot be written. It opens your phone's own share menu with the
  encrypted file, and you choose where it goes.
- **Bringing a record back.** On an empty app you choose the file of your copy in Android's own file screen, then
  give the key, by a photo of your sheet or by typing. The app reads that one file and nothing else. Nothing is written
  before the key has opened the copy. A record that Android's backup brought back by itself only needs the key; a copy can still be chosen, because that
  backup may be older than the copy in your folder.
- **The phone the record came from** sees in the folder that another phone continues the record, by the name of the new
  copy. It then only shows the record and no longer writes.
- **What is for your family** (who to call first, where the papers are, where the money is, what you have not
  fulfilled yet) is typed by you and kept in the same encrypted record. Nothing in it is counted or sent. Where the
  money is, the app refuses a long run of digits, such as a full card or account number. It cannot know a password
  from another word: do not write one. These lines are on the page you print, which is not encrypted.
- **Phone numbers** are typed by you. The app does not read your contacts, and never calls: the phone button opens
  your phone's own dialler with the number, and you decide.
- **A statement** is sent only by you: the app shows the text, then opens your phone's own share menu, where you choose
  the app and the person. It holds one person's entries. Notes are left out unless you add them, and cancelled entries
  or the "doubtful" mark are never in it. After that, the app you chose has the text.
- **The exported page** holds every open balance, with names, phone numbers, what was agreed, the notes of what is still
  kept, and the "doubtful" mark. It is made only when you tap, by your phone's own print screen, where you choose a
  printer or a place for the PDF. The PDF is **not encrypted**: who has it can read it. Your name is typed by you, for
  this page only.
- **The Excel file** (in the settings, under "Advanced") holds the whole record: every entry with its note, also those
  corrected or cancelled, every person with the phone number and what was agreed, and what you wrote for your family
  (a line you removed from that page is not in it). It is **not encrypted**: who has it can read it. It is made only
  when you tap, after a warning and after the phone asked for your fingerprint or screen lock again. A phone with no
  screen lock has nothing to ask. You choose where it goes, and the app keeps no copy.
- **Old records brought in.** The app can read old records pasted as text. It offers a request to copy into an AI app
  of your choice, which can prepare that text from a photo or a sheet. That AI app, and the company behind it, then
  see the records you give it. Maktuba sends it nothing: you copy the request out and paste the answer in. The lines
  can also be typed by hand, with no other app.
- **What is read from the phone.** The country in its settings, to suggest the first currency. It is not kept.
- **No internet.** The app does not have the internet permission, so it cannot send anything by itself.
- **No tracking.** No analytics, crash reporting or advertising library is inside. `npm run check:android` reads
  the built app to prove it.
- **Android's own backup** is allowed to carry one folder, the one with the encrypted record. The key is outside it and never
  goes with it.
