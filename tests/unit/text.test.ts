import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {dayText, toDay} from '../../src/lib/day';
import {applyLocale} from '../../src/lib/i18n';
import {parseAmount} from '../../src/lib/money/amount';
import {cleanName, fold, matches} from '../../src/lib/search';
import {balanceSentence, balanceShort, nothingSentence} from '../../src/lib/sentences';

beforeEach(() => {
    vi.stubGlobal('document', {documentElement: {}});
    vi.stubGlobal('window', {dispatchEvent: () => true});
});
afterEach(() => vi.unstubAllGlobals());

const bare = (s: string) => s.replace(/[\u2066-\u2069]/g, '').replaceAll('\u00a0', ' ');

describe('search', () => {
    it('ignores accents, capitals, Arabic vowels and letter forms', () => {
        expect(fold('  Éléonore  B ')).toBe('eleonore b');
        for (const typed of ['خا', 'خديجه', 'خَديجة', 'خالتى'])
            expect(matches('خالتي خديجة', typed)).toBe(true);
        expect(matches('أحمد', 'احمد')).toBe(true);
        expect(matches('كريم (الجار)', 'جار')).toBe(true);
    });
    it('finds the start of any word, in any order', () => {
        expect(matches('Youssef Benali', 'ben you')).toBe(true);
        expect(matches('Karim (neighbour)', 'nei')).toBe(true);
        expect(matches('Youssef Benali', 'ssef')).toBe(false);
        expect(matches('Youssef Benali', 'you x')).toBe(false);
    });
    it('cleans a typed name', () => {
        expect(cleanName('  Aunt   Khadija ')).toBe('Aunt Khadija');
        expect(cleanName('   ')).toBe('');
        expect(cleanName('a'.repeat(200))).toHaveLength(60);
    });
});

describe('days', () => {
    it('uses the calendar of the phone, not UTC', () => {
        expect(toDay(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
        expect(toDay(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
    });
    it('writes the day in words, with the year only when it is another one', () => {
        expect(dayText('2026-12-27', 'en', '2026-12-28')).toBe('27 December');
        expect(dayText('2025-12-27', 'en', '2026-01-01')).toBe('27 December 2025');
        expect(dayText('2026-12-27', 'ar', '2026-12-28')).toBe('27 ديسمبر');
    });
});

describe('sentences', () => {
    const say = (kind: 'debt' | 'amanah', sign: 1 | -1) => {
        const money = parseAmount('1500', 'EUR')!;
        const b = {...money, kind, minor: money.minor * sign};
        return [bare(balanceSentence('Aunt Khadija', b)), bare(balanceShort(b))];
    };
    it('says who owes or keeps, in English', () => {
        applyLocale('en');
        expect(say('debt', 1)).toEqual(['Aunt Khadija owes you 1 500 EUR', 'Owes you 1 500 EUR']);
        expect(say('debt', -1)).toEqual(['You owe Aunt Khadija 1 500 EUR', 'You owe 1 500 EUR']);
        expect(say('amanah', -1)).toEqual(['You keep 1 500 EUR for Aunt Khadija', 'You keep 1 500 EUR']);
        expect(say('amanah', 1)).toEqual(['Aunt Khadija keeps 1 500 EUR for you', 'Keeps 1 500 EUR for you']);
        expect(bare(nothingSentence('debt', 'EUR'))).toBe('No debt between you in EUR');
    });
    it('says it in Arabic, as approved', () => {
        applyLocale('ar');
        expect(say('debt', 1)[0]).toBe('لك على Aunt Khadija 1 500 EUR');
        expect(say('debt', -1)[0]).toBe('عليك دَين لصالح Aunt Khadija: 1 500 EUR');
        expect(say('amanah', -1)[0]).toBe('عندك أمانة من Aunt Khadija: 1 500 EUR');
        expect(say('amanah', 1)[0]).toBe('لك أمانة عند Aunt Khadija: 1 500 EUR');
        expect(bare(nothingSentence('amanah', 'EUR'))).toBe('لا أمانة بينكما بعملة EUR');
        applyLocale('en');
    });
    it('a name typed with {{amount}} in it stays as typed', () => {
        const b = {...parseAmount('5', 'EUR')!, kind: 'debt' as const};
        expect(bare(balanceSentence('{{amount}}', b))).toBe('{{amount}} owes you 5 EUR');
    });
});
