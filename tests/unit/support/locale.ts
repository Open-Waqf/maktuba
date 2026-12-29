import {applyLocale, type Locale} from '../../../src/lib/i18n';

/** Switches the language without a page: only the two things applyLocale touches exist. */
export function useLocale(locale: Locale): void {
    Object.assign(globalThis, {
        document: {documentElement: {}},
        window: {dispatchEvent: () => true},
    });
    applyLocale(locale);
}
