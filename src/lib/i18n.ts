// All texts of the app, in every language, in one file.
// scripts/check-i18n.mjs checks that every language has every text and every text is used.

export type Locale = 'en' | 'ar';
export const LOCALES: readonly Locale[] = ['en', 'ar'];
const STORAGE_KEY = 'maktuba.locale';

const EN_MESSAGES = {
    'app.name': 'Maktuba',
    'home.empty_title': 'Nothing written yet',
    'home.empty_hint': 'Start with the first thing you owe, or the first thing you keep for someone.',
};

export type MessageKey = keyof typeof EN_MESSAGES;
type Messages = Record<MessageKey, string>;

const AR_MESSAGES: Messages = {
    'app.name': 'مكتوبة',
    'home.empty_title': 'لم يُكتب شيء بعد',
    'home.empty_hint': 'ابدأ بأول دَين عليك، أو بأول أمانة عندك.',
};

const MESSAGES: Record<Locale, Messages> = {en: EN_MESSAGES, ar: AR_MESSAGES};
let current: Locale = 'en';

/** The text in the current language. {{name}} is replaced by vars.name. */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
    return MESSAGES[current][key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ''));
}

export const getLocale = (): Locale => current;
export const dirOf = (locale: Locale): 'rtl' | 'ltr' => (locale === 'ar' ? 'rtl' : 'ltr');

/** First supported language from the saved choice, then the phone's languages, else English. */
export function pickLocale(saved: string | null, preferred: readonly string[]): Locale {
    const ok = (code: string) => LOCALES.find((l) => l === code.toLowerCase().split('-')[0]);
    for (const code of saved ? [saved, ...preferred] : preferred) {
        const found = ok(code);
        if (found) return found;
    }
    return 'en';
}

export function initialLocale(): Locale {
    let saved: string | null = null;
    try {
        saved = localStorage.getItem(STORAGE_KEY);
    } catch {
        // Storage can be blocked; the phone's language is still used.
    }
    return pickLocale(saved, navigator.languages ?? [navigator.language]);
}

/** Switches the language, sets lang and dir on <html>, and tells the app to redraw. */
export function applyLocale(locale: Locale, save = false): void {
    current = locale;
    document.documentElement.lang = locale;
    document.documentElement.dir = dirOf(locale);
    if (save) {
        try {
            localStorage.setItem(STORAGE_KEY, locale);
        } catch {
            // Not saved; the choice still applies until the app closes.
        }
    }
    window.dispatchEvent(new CustomEvent('mk-locale'));
}
