import {afterEach, describe, expect, it, vi} from 'vitest';
import {applyLocale, dirOf, getLocale, initialLocale, pickLocale, t} from '../../src/lib/i18n';

afterEach(() => vi.unstubAllGlobals());

describe('pickLocale', () => {
    it('uses the saved language first', () => {
        expect(pickLocale('ar', ['en-GB'])).toBe('ar');
    });
    it('then the first supported phone language, region ignored', () => {
        expect(pickLocale(null, ['de-DE', 'ar-MA', 'en'])).toBe('ar');
    });
    it('ignores a saved value it does not know', () => {
        expect(pickLocale('xx', ['ar'])).toBe('ar');
    });
    it('falls back to English', () => {
        expect(pickLocale(null, ['de', 'ja'])).toBe('en');
    });
});

describe('applyLocale', () => {
    it('sets the language and direction of the page, keeps the choice, and changes the texts', () => {
        const root = {lang: '', dir: ''};
        const saved = new Map<string, string>();
        const events: string[] = [];
        vi.stubGlobal('document', {documentElement: root});
        vi.stubGlobal('navigator', {languages: ['en-GB']});
        vi.stubGlobal('window', {dispatchEvent: (e: Event) => events.push(e.type)});
        vi.stubGlobal('localStorage', {
            getItem: (k: string) => saved.get(k) ?? null,
            setItem: (k: string, v: string) => saved.set(k, v),
        });
        expect(initialLocale()).toBe('en');
        applyLocale('ar', true);
        expect(root).toEqual({lang: 'ar', dir: 'rtl'});
        expect(getLocale()).toBe('ar');
        expect(initialLocale()).toBe('ar');
        expect(events).toEqual(['mk-locale']);
        expect(t('app.name')).toBe('مكتوبة');
        applyLocale('en');
        expect(root).toEqual({lang: 'en', dir: 'ltr'});
        expect(t('app.name')).toBe('Maktuba');
    });
});

describe('dirOf', () => {
    it('is right to left for Arabic only', () => {
        expect(dirOf('ar')).toBe('rtl');
        expect(dirOf('en')).toBe('ltr');
    });
});
