// day.ts: calendar days as YYYY-MM-DD, on the owner's own calendar. No time zone, and a time only for
// the moment a file was written.
import type {Locale} from './i18n';

export function toDay(d: Date): string {
    const two = (n: number) => String(n).padStart(2, '0');
    return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const today = (): string => toDay(new Date());

/** The day of a moment such as "2026-12-31T12:15:00.000Z", on the owner's calendar. */
export const dayOf = (moment: string): string => toDay(new Date(moment));

/** "13:15": the time of that moment on the owner's clock. Always 0-9, like the amounts. */
export function clockText(moment: string): string {
    const d = new Date(moment);
    const two = (n: number) => String(n).padStart(2, '0');
    return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

function write(day: string, locale: Locale, options: Intl.DateTimeFormatOptions): string {
    const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB', {
        ...options,
        timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** "27 December", with the year when it is not this year. Always 0-9, like the amounts. */
export const dayText = (day: string, locale: Locale, now = today()): string =>
    write(day, locale, {
        day: 'numeric',
        month: 'long',
        ...(day.slice(0, 4) !== now.slice(0, 4) && {year: 'numeric'}),
    });

/** "27 December 2026", or "27 Dec 2026": for a text that is read later, or by someone else. */
export const dayFull = (day: string, locale: Locale, month: 'long' | 'short'): string =>
    write(day, locale, {day: 'numeric', month, year: 'numeric'});

/** "27 Dec", for a line under the name of its month. */
export const dayInMonth = (day: string, locale: Locale): string =>
    write(day, locale, {day: 'numeric', month: 'short'});

/** "December 2026" from "2026-12" */
export const monthText = (month: string, locale: Locale): string =>
    write(month, locale, {month: 'long', year: 'numeric'});
