import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {clockText, dayInMonth, dayOf, dayText, monthText, toDay} from '../../src/lib/day';
import {applyLocale} from '../../src/lib/i18n';
import {parseAmount} from '../../src/lib/money/amount';
import type {Entry} from '../../src/lib/money/entry';
import {cleanName, fold, matches} from '../../src/lib/search';
import {
    balanceSentence,
    balanceShort,
    fullSentence,
    groupSentence,
    nothingSentence,
    sentenceAfter,
    unreadSentence,
} from '../../src/lib/sentences';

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
    it('gives the day and the time of a moment on the clock of the phone', () => {
        const moment = new Date(2026, 11, 31, 9, 5).toISOString();
        expect(dayOf(moment)).toBe('2026-12-31');
        expect(clockText(moment)).toBe('09:05');
        expect(clockText(new Date(2026, 0, 1, 23, 59).toISOString())).toBe('23:59');
    });
    it('writes the day in words, with the year only when it is another one', () => {
        expect(dayText('2026-12-27', 'en', '2026-12-28')).toBe('27 December');
        expect(dayText('2025-12-27', 'en', '2026-01-01')).toBe('27 December 2025');
        expect(dayText('2026-12-27', 'ar', '2026-12-28')).toBe('27 ديسمبر');
        expect(dayInMonth('2025-12-05', 'en')).toBe('5 Dec');
        expect(dayInMonth('2025-12-05', 'ar')).toBe('5 ديسمبر');
        expect(monthText('2026-12', 'en')).toBe('December 2026');
        expect(monthText('2026-12', 'ar')).toBe('ديسمبر 2026');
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
        expect(say('amanah', -1)).toEqual([
            'You are keeping 1 500 EUR for Aunt Khadija',
            'You keep 1 500 EUR',
        ]);
        expect(say('amanah', 1)).toEqual([
            'Aunt Khadija is keeping 1 500 EUR for you',
            'Keeps 1 500 EUR for you',
        ]);
        expect(bare(nothingSentence('debt', 'EUR'))).toBe('No debt between you in EUR');
    });
    it('says it in Arabic, as approved', () => {
        applyLocale('ar');
        expect(say('debt', 1)[0]).toBe('لك عند Aunt Khadija: 1 500 EUR');
        expect(say('debt', -1)[0]).toBe('عليك دَين لصالح Aunt Khadija: 1 500 EUR');
        expect(say('amanah', -1)[0]).toBe('عندك أمانة من Aunt Khadija: 1 500 EUR');
        expect(say('amanah', 1)[0]).toBe('لك أمانة عند Aunt Khadija: 1 500 EUR');
        expect(bare(nothingSentence('amanah', 'EUR'))).toBe('لا أمانة بينكما بعملة EUR');
        applyLocale('en');
    });
    it('says several balances in one sentence, and what closes each', () => {
        const eur = {...parseAmount('300', 'EUR')!, kind: 'debt' as const};
        const mad = {...parseAmount('2000', 'MAD')!, kind: 'debt' as const};
        const full = (kind: 'debt' | 'amanah', sign: 1 | -1) =>
            bare(fullSentence('Youssef', {...eur, kind, minor: eur.minor * sign}));
        const all = () => [full('debt', 1), full('debt', -1), full('amanah', -1), full('amanah', 1)];
        expect(bare(groupSentence('Youssef', [eur, mad]))).toBe('Youssef owes you 300 EUR and 2 000 MAD');
        expect(all()).toEqual([
            'Youssef pays you 300 EUR',
            'You pay Youssef 300 EUR',
            'You return 300 EUR to Youssef',
            'Youssef returns 300 EUR to you',
        ]);
        applyLocale('ar');
        expect(bare(groupSentence('Youssef', [eur, mad]))).toBe('لك عند Youssef: 300 EUR و 2 000 MAD');
        expect(all()).toEqual([
            'سداد من Youssef: 300 EUR',
            'سداد إلى Youssef: 300 EUR',
            'ردّ أمانة إلى Youssef: 300 EUR',
            'استرداد أمانة من Youssef: 300 EUR',
        ]);
        applyLocale('en');
    });
    it('a name typed with {{amount}} in it stays as typed', () => {
        const b = {...parseAmount('5', 'EUR')!, kind: 'debt' as const};
        expect(bare(balanceSentence('{{amount}}', b))).toBe('{{amount}} owes you 5 EUR');
    });
});

describe('sentenceAfter', () => {
    const owed: Entry = {
        type: 'forgiveness',
        id: 'f',
        person: 'p',
        date: '2026-12-02',
        by: 'them',
        amount: {minor: 20000, currency: 'EUR', decimals: 2},
    };
    const loan: Entry = {
        type: 'movement',
        id: 'l',
        person: 'p',
        date: '2026-12-01',
        way: 'received',
        kind: 'debt',
        amount: {minor: 20000, currency: 'EUR', decimals: 2},
    };
    const about = {person: 'p', kind: 'debt', currency: 'EUR'} as const;
    // Same person and currency, but an amanah: another balance.
    const kept: Entry = {...loan, id: 'k', kind: 'amanah'};
    const said = (gone: string[]) =>
        sentenceAfter('Samir', about, [kept, loan, owed], new Set(gone)).replace(/[\u2066-\u2069]/g, '');
    it('says what is open, or that nothing is', () => {
        applyLocale('en');
        expect(said([])).toBe('No debt between you in EUR');
        expect(said(['f'])).toBe('You owe Samir 200\u00a0EUR');
    });
});

describe('changes that could not be read', () => {
    it('counts in English and in the five Arabic forms', () => {
        applyLocale('en');
        expect(unreadSentence(1)).toBe('1 change could not be read. The rest is shown. Nothing was deleted.');
        expect(unreadSentence(3)).toMatch(/^3 changes could/);
        applyLocale('ar');
        expect(unreadSentence(1)).toMatch(/^تعذّرت قراءة تغيير واحد\./);
        expect(unreadSentence(2)).toMatch(/^تعذّرت قراءة تغييرين\./);
        expect(unreadSentence(4)).toMatch(/^تعذّرت قراءة 4 تغييرات\./);
        expect(unreadSentence(11)).toMatch(/^تعذّرت قراءة 11 تغييرًا\./);
        expect(unreadSentence(100)).toMatch(/^تعذّرت قراءة 100 تغيير\./);
        applyLocale('en');
    });
});
