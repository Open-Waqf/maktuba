import {describe, expect, it} from 'vitest';
import {digitsOf, grouped, QR_PREFIX, secretOf, typedDigits} from '../../src/lib/key';
import {makeSecret} from '../../src/lib/record-file';

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (h) => Number.parseInt(h, 16));
const KEY = bytes('000102030405060708090a0b0c0d0e0f');

describe('the printed key', () => {
    it('is 40 digits, the same every time, in ten groups of four', () => {
        const digits = digitsOf(KEY);
        expect(digits).toBe('0000052331006062428060509553957313612958');
        expect(grouped(digits)).toBe('0000 0523 3100 6062 4280 6050 9553 9573 1361 2958');
        expect(digitsOf(new Uint8Array(16))).toBe('0'.repeat(40));
        expect(digitsOf(new Uint8Array(16).fill(255))).toMatch(/^340282366920938463463374607431768211455\d$/);
    });

    it('comes back from its digits, for any key', () => {
        for (const secret of [
            KEY,
            new Uint8Array(16),
            new Uint8Array(16).fill(255),
            makeSecret(),
            makeSecret(),
        ])
            expect(secretOf(digitsOf(secret))).toEqual(secret);
    });

    it('is read as typed: groups, Arabic digits, or the QR code', () => {
        const digits = digitsOf(KEY);
        expect(secretOf(` ${grouped(digits)}\n`)).toEqual(KEY);
        const arabic = digits.replace(/\d/g, (d) => String.fromCharCode(0x660 + Number(d)));
        expect(secretOf(arabic)).toEqual(KEY);
        expect(secretOf(QR_PREFIX + digits)).toEqual(KEY);
        expect(typedDigits('48-21 x')).toBe('4821');
    });

    it('waits while digits are missing', () => {
        expect(secretOf('')).toBe('short');
        expect(secretOf(digitsOf(KEY).slice(0, 39))).toBe('short');
    });

    it('catches every single wrong digit', () => {
        const digits = digitsOf(makeSecret());
        for (let i = 0; i < digits.length; i++)
            for (let d = 0; d < 10; d++) {
                if (String(d) === digits[i]) continue;
                expect(secretOf(digits.slice(0, i) + d + digits.slice(i + 1))).toBe('wrong');
            }
    });

    it('catches two neighbours swapped', () => {
        const digits = digitsOf(makeSecret());
        for (let i = 0; i + 1 < digits.length; i++) {
            if (digits[i] === digits[i + 1]) continue;
            const swapped = digits.slice(0, i) + digits[i + 1] + digits[i] + digits.slice(i + 2);
            expect(secretOf(swapped)).toBe('wrong');
        }
    });

    it('refuses a digit too many, and a number too large to be a key', () => {
        expect(secretOf(`${digitsOf(KEY)}0`)).toBe('wrong');
        // 2^128, with a right check digit, is one more than the largest key.
        const tooLarge = '340282366920938463463374607431768211456';
        const check = [...Array(10).keys()].filter((d) => secretOf(tooLarge + d) !== 'wrong');
        expect(check).toEqual([]);
    });

    it('refuses bytes that are not a key', () => {
        expect(() => digitsOf(new Uint8Array(8))).toThrow('Not a key');
    });
});
