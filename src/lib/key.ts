// key.ts: the owner's key as it is printed. 128 bits, written as 40 digits: 39 for the number and
// one check digit (Damm), which catches any single wrong digit and any two neighbours swapped.
import {latinDigits} from './money/amount';

const BYTES = 16;
const DIGITS = 39;
/** In the QR code of the printed sheet, before the digits. */
export const QR_PREFIX = 'maktuba-key-1:';

// Damm's table: a row for what was read so far, a column for the next digit.
const DAMM = [
    '0317598642',
    '7092154863',
    '4206871359',
    '1750983426',
    '6123045978',
    '3674209581',
    '5869720134',
    '8945362017',
    '9438617205',
    '2581436790',
];

/** 0 when the digits and their check digit agree. */
const damm = (digits: string): number => [...digits].reduce((row, d) => Number(DAMM[row]?.[Number(d)]), 0);

/** The 40 digits of a key. */
export function digitsOf(secret: Uint8Array): string {
    if (secret.length !== BYTES) throw new RangeError('Not a key');
    const number = secret.reduce((n, byte) => (n << 8n) | BigInt(byte), 0n);
    const digits = number.toString().padStart(DIGITS, '0');
    return digits + damm(digits);
}

/** "4821 0937 5560 ...": ten groups of four, as printed. */
export const grouped = (digits: string): string => digits.replace(/(\d{4})(?=\d)/g, '$1 ');

/** Only the digits of what was typed or read from the QR code, as 0-9. */
export const typedDigits = (typed: string): string =>
    latinDigits(typed.startsWith(QR_PREFIX) ? typed.slice(QR_PREFIX.length) : typed).replace(/\D/g, '');

/**
 * The key that was typed, or why it is not one: "short" while digits are missing, "wrong" when a
 * digit is wrong. A wrong key is never guessed at.
 */
export function secretOf(typed: string): Uint8Array<ArrayBuffer> | 'short' | 'wrong' {
    const digits = typedDigits(typed);
    if (digits.length < DIGITS + 1) return 'short';
    if (digits.length > DIGITS + 1 || damm(digits) !== 0) return 'wrong';
    let number = BigInt(digits.slice(0, DIGITS));
    if (number >> 128n) return 'wrong';
    const secret = new Uint8Array(BYTES);
    for (let i = BYTES - 1; i >= 0; i--) {
        secret[i] = Number(number & 0xffn);
        number >>= 8n;
    }
    return secret;
}
