# Translations

All texts are in `src/lib/i18n.ts`. `npm run check-i18n` (part of `npm run check`) makes sure every language has
every text and every text is used.

Languages: English (source) and Arabic. In Arabic, buttons are nouns, not orders, and no word changes with the
other person being a man or a woman.

The owner chooses the language in the settings, or lets the app follow the phone. A new language needs its texts,
its code in `LOCALES` and its own name in `LOCALE_NAMES`: the list in the settings then shows it.
