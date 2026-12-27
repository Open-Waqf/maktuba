# Privacy

Maktuba is being built. This page describes what the current version does, and grows with it.

- **What is kept.** Only your language and theme, on your phone. The app cannot save entries yet.
- **No internet.** The app does not have the internet permission, so it cannot send anything.
- **No tracking.** No analytics, crash reporting or advertising library is inside. `npm run check:android` reads
  the built app to prove it.
- **Android's own backup** is allowed to carry one folder, the one made for the encrypted record. It is empty today.
