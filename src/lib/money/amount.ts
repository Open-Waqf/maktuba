// amount.ts: an amount of money, read from what was typed and written for the screen.
//
// Amounts are whole numbers of the smallest unit (cents), never fractions: 0.10 + 0.20 is
// exactly 0.30. The number of decimals is kept with each amount, so a saved entry keeps its
// meaning even if a later version of the app changes its currency list.
import {decimalsOf} from './currencies';

export interface Money {
    /** The amount in the smallest unit: 500.50 EUR is 50050. */
    readonly minor: number;
    readonly currency: string;
    readonly decimals: number;
}

/** Far above any real debt, and small enough that adding many stays exact. */
export const MAX_MINOR = 1e14;

/** Adds exactly, or stops: a wrong balance must never be shown. */
export function add(a: number, b: number): number {
    const sum = a + b;
    if (!Number.isSafeInteger(sum)) throw new RangeError('Amount too large to add exactly');
    return sum;
}

/** The same amount with more decimals (never fewer: that could lose cents). */
export function withDecimals(money: Money, decimals: number): Money {
    if (decimals < money.decimals) throw new RangeError('Decimals cannot be removed');
    const minor = money.minor * 10 ** (decimals - money.decimals);
    if (!Number.isSafeInteger(minor)) throw new RangeError('Amount too large');
    return {minor, currency: money.currency, decimals};
}

/** Arabic (٠-٩) and Persian (۰-۹) digits as 0-9. */
export const latinDigits = (text: string): string =>
    text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf));

/**
 * What was typed as money, or null when it is not a clear amount above zero.
 *
 * Point, comma and the Arabic comma (٫) all start the decimals. Thousands may be split by
 * spaces or the Arabic thousands mark (٬). "1,500" in EUR is refused: it could mean 1500 or
 * 1.5, and the app does not guess with money.
 */
export function parseAmount(typed: string, currency: string): Money | null {
    const decimals = decimalsOf(currency);
    if (decimals === null) return null;
    const text = latinDigits(typed.trim()).replace(/[\s\u066c]/g, ' ');
    const m = /^(\d+|\d{1,3}(?: \d{3})+)(?:[.,\u066b](\d+))?$/.exec(text);
    if (!m?.[1]) return null;
    const fraction = m[2] ?? '';
    if (fraction.length > decimals) return null;
    const minor = Number(m[1].replaceAll(' ', '') + fraction.padEnd(decimals, '0'));
    if (minor <= 0 || minor > MAX_MINOR) return null;
    return {minor, currency, decimals};
}

/** Typed something that is not an amount. Quiet while it can still become one ("0", "12."). */
export const isUnclear = (typed: string, currency: string): boolean =>
    !/^[0\u0660]*[.,\u066b]?[0\u0660]*$|^[^.,\u066b]*\d[.,\u066b]$/.test(typed.trim()) &&
    !parseAmount(typed, currency);

/** "1 500" or "1 500.50": spaces that do not break the line, decimals only when there are some. */
export function formatNumber({minor, decimals}: Pick<Money, 'minor' | 'decimals'>): string {
    const digits = String(Math.abs(minor)).padStart(decimals + 1, '0');
    const cut = digits.length - decimals;
    const whole = digits.slice(0, cut).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
    const fraction = digits.slice(cut);
    return /[1-9]/.test(fraction) ? `${whole}.${fraction}` : whole;
}

/** "1 500 EUR". The direction of the debt is said in words, so there is never a minus sign. */
export const formatMoney = (money: Money): string => `${formatNumber(money)}\u00a0${money.currency}`;
