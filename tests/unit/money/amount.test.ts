import {describe, expect, it} from 'vitest';
import {
    add,
    formatMoney,
    isUnclear,
    MAX_MINOR,
    parseAmount,
    withDecimals,
} from '../../../src/lib/money/amount';
import {CURRENCIES, currencyName, decimalsOf} from '../../../src/lib/money/currencies';

const minor = (typed: string, currency = 'EUR') => parseAmount(typed, currency)?.minor ?? null;
const shown = (typed: string, currency = 'EUR') => {
    const money = parseAmount(typed, currency);
    return money && formatMoney(money).replaceAll('\u00a0', ' ');
};

describe('typed amounts', () => {
    it('case 17: exact with 2, 0 and 3 decimals', () => {
        expect(add(minor('0.10')!, minor('0.20')!)).toBe(minor('0.30'));
        expect(minor('1000', 'JPY')).toBe(1000);
        expect(minor('1.250', 'KWD')).toBe(1250);
        expect(minor('1.25', 'KWD')).toBe(1250);
    });
    it('case 18: comma, point and Arabic digits are the same amount', () => {
        for (const typed of ['500,50', '500.50', '٥٠٠٫٥٠', '۵۰۰٫۵', ' 500.5 '])
            expect(minor(typed)).toBe(50050);
    });
    it('case 19: "1,500" in EUR is not guessed', () => {
        for (const typed of ['1,500', '1.500', '1,500.00', '1.500,00']) expect(minor(typed)).toBeNull();
        for (const typed of ['1500', '1 500', '1\u00a0500', '1\u202f500', '١٬٥٠٠'])
            expect(minor(typed)).toBe(150000);
        expect(minor('1,500', 'JPY')).toBeNull();
    });
    it('case 20: zero, negative or not a number is refused', () => {
        for (const typed of [
            '0',
            '0.00',
            '-5',
            '+5',
            '',
            ' ',
            'abc',
            '5 EUR',
            '1e3',
            '.5',
            '5.',
            '15 00',
            '1 5000',
        ])
            expect(minor(typed)).toBeNull();
    });
    it('refuses more decimals than the currency has, an unknown currency, and absurd amounts', () => {
        expect(minor('1.005')).toBeNull();
        expect(minor('1.5', 'JPY')).toBeNull();
        expect(minor('5', 'XXX')).toBeNull();
        expect(minor(String(MAX_MINOR / 100))).toBe(MAX_MINOR);
        expect(minor(String(MAX_MINOR / 100 + 1))).toBeNull();
        expect(minor('9'.repeat(400))).toBeNull();
    });
});

describe('shown amounts', () => {
    it('groups thousands and hides empty decimals', () => {
        expect(shown('1500')).toBe('1 500 EUR');
        expect(shown('1234567.5')).toBe('1 234 567.50 EUR');
        expect(shown('0.05')).toBe('0.05 EUR');
        expect(shown('999')).toBe('999 EUR');
        expect(shown('1000', 'JPY')).toBe('1 000 JPY');
        expect(shown('0.005', 'KWD')).toBe('0.005 KWD');
    });
    it('can be typed back and give the same amount', () => {
        for (const n of [1, 9, 10, 99, 100, 101, 99999, 100000, 123456789]) {
            const text = formatMoney({minor: n, currency: 'EUR', decimals: 2}).replace(/\sEUR$/, '');
            expect(minor(text)).toBe(n);
        }
    });
});

describe('exact sums', () => {
    it('stops rather than give a wrong sum', () => {
        expect(() => add(Number.MAX_SAFE_INTEGER, 1)).toThrow(RangeError);
        expect(() => withDecimals({minor: MAX_MINOR, currency: 'EUR', decimals: 0}, 4)).toThrow(RangeError);
        expect(() => withDecimals({minor: 100, currency: 'EUR', decimals: 2}, 0)).toThrow(RangeError);
    });
});

describe('currencies', () => {
    it('lists each code once, with its decimals', () => {
        expect(new Set(CURRENCIES).size).toBe(CURRENCIES.length);
        expect(CURRENCIES.every((c) => /^[A-Z]{3}$/.test(c))).toBe(true);
        expect([decimalsOf('MAD'), decimalsOf('XOF'), decimalsOf('TND')]).toEqual([2, 0, 3]);
        expect(decimalsOf('eur')).toBeNull();
    });
    it('has a name in English and Arabic for every one', () => {
        expect(currencyName('MAD', 'en')).toBe('Moroccan Dirham');
        expect(currencyName('MAD', 'ar')).toBe('درهم مغربي');
        expect(currencyName('??', 'en')).toBe('??');
    });
});

describe('isUnclear', () => {
    it('is quiet for an amount, and for one still being typed', () => {
        for (const text of ['', ' ', '0', '0.', '0,0', '12.', '12', '1 500', '\u0661\u0662\u066b\u0665'])
            expect(isUnclear(text, 'EUR'), text).toBe(false);
    });
    it('speaks for what can only be a mistake', () => {
        for (const text of ['1,500', 'abc', '1.234', '-5', '1..2'])
            expect(isUnclear(text, 'EUR'), text).toBe(true);
    });
});
