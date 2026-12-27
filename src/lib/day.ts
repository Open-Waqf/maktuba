// day.ts: calendar days as YYYY-MM-DD, on the owner's own calendar. No time, no time zone.
import type {Locale} from './i18n';

export function toDay(d: Date): string {
    const two = (n: number) => String(n).padStart(2, '0');
    return `${String(d.getFullYear()).padStart(4, '0')}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export const today = (): string => toDay(new Date());

/** "27 December", with the year when it is not this year. Always 0-9, like the amounts. */
export function dayText(day: string, locale: Locale, now = today()): string {
    const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
    return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-u-ca-gregory-nu-latn' : 'en-GB', {
        day: 'numeric',
        month: 'long',
        ...(day.slice(0, 4) !== now.slice(0, 4) && {year: 'numeric'}),
        timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
}
