import {afterEach, describe, expect, it, vi} from 'vitest';
import {applyTheme, parseTheme, savedTheme} from '../../src/lib/theme';

afterEach(() => vi.unstubAllGlobals());

function fakePage() {
    const attributes = new Map<string, string>();
    const saved = new Map<string, string>();
    vi.stubGlobal('document', {
        documentElement: {
            setAttribute: (k: string, v: string) => attributes.set(k, v),
            removeAttribute: (k: string) => attributes.delete(k),
        },
    });
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => saved.get(k) ?? null,
        setItem: (k: string, v: string) => saved.set(k, v),
    });
    return attributes;
}

describe('theme', () => {
    it('keeps a known theme and falls back to following the phone', () => {
        expect(parseTheme('dark')).toBe('dark');
        expect(parseTheme('light')).toBe('light');
        expect(parseTheme(null)).toBe('system');
        expect(parseTheme('neon')).toBe('system');
    });

    it('is applied, and kept only when asked', () => {
        const attributes = fakePage();
        applyTheme('dark');
        expect(attributes.get('data-theme')).toBe('dark');
        expect(savedTheme()).toBe('system');
        applyTheme('light', true);
        expect(savedTheme()).toBe('light');
        applyTheme('system', true);
        expect(attributes.has('data-theme')).toBe(false);
        expect(savedTheme()).toBe('system');
    });

    it('still works when storage is blocked', () => {
        const attributes = fakePage();
        const blocked = () => {
            throw new Error('blocked');
        };
        vi.stubGlobal('localStorage', {getItem: blocked, setItem: blocked});
        applyTheme('dark', true);
        expect(attributes.get('data-theme')).toBe('dark');
        expect(savedTheme()).toBe('system');
    });
});
