// day.ts: calendar days as YYYY-MM-DD, on the owner's own calendar. No time zone, and a time only for
// the moment a file was written.
//
// A day is always kept as a Gregorian day. The Hijri calendar is only a way to show it: worked out
// with Umm al-Qura, and moved by one day when the moon was seen on another day in the owner's country.
import type {Locale} from './i18n';

export type Calendar = 'gregorian' | 'hijri';
export const CALENDARS: readonly Calendar[] = ['gregorian', 'hijri'];
/** Days added before the Hijri day is worked out: the month started later (-1) or earlier (+1). */
export type Shift = -1 | 0 | 1;
export const SHIFTS: readonly Shift[] = [-1, 0, 1];
const CALENDAR_KEY = 'maktuba.calendar';
const SHIFT_KEY = 'maktuba.hijri_shift';

let calendar: Calendar = 'gregorian';
let shift: Shift = 0;

// Our own names: Android gives wrong ones for this calendar.
const HIJRI_MONTHS: Record<Locale, readonly string[]> = {
    en: [
        'Muharram',
        'Safar',
        'Rabi I',
        'Rabi II',
        'Jumada I',
        'Jumada II',
        'Rajab',
        'Shaban',
        'Ramadan',
        'Shawwal',
        'Dhul-Qadah',
        'Dhul-Hijjah',
    ],
    ar: [
        'محرم',
        'صفر',
        'ربيع الأول',
        'ربيع الآخر',
        'جمادى الأولى',
        'جمادى الآخرة',
        'رجب',
        'شعبان',
        'رمضان',
        'شوال',
        'ذو القعدة',
        'ذو الحجة',
    ],
};

export const parseCalendar = (value: string | null): Calendar => (value === 'hijri' ? 'hijri' : 'gregorian');
export const parseShift = (value: string | null): Shift => (value === '-1' ? -1 : value === '1' ? 1 : 0);

/** What was chosen on this phone. */
export function savedDates(): {calendar: Calendar; shift: Shift} {
    try {
        return {
            calendar: parseCalendar(localStorage.getItem(CALENDAR_KEY)),
            shift: parseShift(localStorage.getItem(SHIFT_KEY)),
        };
    } catch {
        return {calendar: 'gregorian', shift: 0};
    }
}

/** The calendar the dates are shown in now, and the correction of the Hijri day. */
export const shownDates = (): {calendar: Calendar; shift: Shift} => ({calendar, shift});

/** Sets how every date is shown from now on. The record does not change. */
export function showDates(next: {calendar: Calendar; shift: Shift}, save = false): void {
    ({calendar, shift} = next);
    if (!save) return;
    try {
        localStorage.setItem(CALENDAR_KEY, calendar);
        localStorage.setItem(SHIFT_KEY, String(shift));
    } catch {
        // Not saved; it still applies until the app closes.
    }
}

let umalqura: Intl.DateTimeFormat | null | undefined;

/** The phone's Umm al-Qura calendar, made once and only when asked for. Null when the phone has none. */
function hijriCalendar(): Intl.DateTimeFormat | null {
    if (umalqura === undefined) {
        try {
            const format = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
                day: 'numeric',
                month: 'numeric',
                year: 'numeric',
                timeZone: 'UTC',
            });
            umalqura = format.resolvedOptions().calendar === 'islamic-umalqura' ? format : null;
        } catch {
            umalqura = null;
        }
    }
    return umalqura;
}

/** This phone can work out Hijri days. Where it cannot, every date stays Gregorian. */
export const hasHijri = (): boolean => hijriCalendar() !== null;

type Hijri = {year: number; month: number; day: number};

/** The Hijri day of a Gregorian day, with the correction. Null when dates are shown in Gregorian. */
function hijri(day: string): Hijri | null {
    const format = calendar === 'hijri' ? hijriCalendar() : null;
    if (!format) return null;
    const [y = 0, m = 1, d = 1] = day.split('-').map(Number);
    const parts = format.formatToParts(new Date(Date.UTC(y, m - 1, d + shift)));
    const part = (type: string) => Number(parts.find((one) => one.type === type)?.value);
    const found = {year: part('year'), month: part('month'), day: part('day')};
    return found.year && found.day && HIJRI_MONTHS.en[found.month - 1] ? found : null;
}

/** "23 Rajab", or "23 Rajab 1448 AH". Always 0-9, like the amounts. */
function hijriText(h: Hijri, locale: Locale, year: boolean): string {
    const text = `${h.day} ${HIJRI_MONTHS[locale][h.month - 1]}`;
    return year ? `${text} ${h.year} ${locale === 'ar' ? 'هـ' : 'AH'}` : text;
}

/** "23 Rajab 1448 AH" when dates are shown in Hijri, and nothing when they are not. */
export function hijriDay(day: string, locale: Locale): string {
    const h = hijri(day);
    return h ? hijriText(h, locale, true) : '';
}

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
export function dayText(day: string, locale: Locale, now = today()): string {
    const h = hijri(day);
    if (h) return hijriText(h, locale, h.year !== hijri(now)?.year);
    return write(day, locale, {
        day: 'numeric',
        month: 'long',
        ...(day.slice(0, 4) !== now.slice(0, 4) && {year: 'numeric'}),
    });
}

/**
 * "27 December 2026", or "27 Dec 2026": for a text that is read later, or by someone else.
 * In Hijri it carries both days, "23 Rajab 1448 AH (1 January 2027)": the other reader may count the month
 * from another day.
 */
export function dayFull(day: string, locale: Locale, month: 'long' | 'short'): string {
    const gregorian = write(day, locale, {day: 'numeric', month, year: 'numeric'});
    const h = hijri(day);
    return h ? `${hijriText(h, locale, true)} (${gregorian})` : gregorian;
}

/** "27 Dec", for a line under the name of its month. */
export function dayInMonth(day: string, locale: Locale): string {
    const h = hijri(day);
    return h ? hijriText(h, locale, false) : write(day, locale, {day: 'numeric', month: 'short'});
}

/** The month a day is listed under: "2026-12", or "H1448-07" when dates are shown in Hijri. */
export function monthKey(day: string): string {
    const h = hijri(day);
    return h ? `H${h.year}-${String(h.month).padStart(2, '0')}` : day.slice(0, 7);
}

/** "December 2026" from "2026-12", "Rajab 1448" from "H1448-07". */
export function monthText(month: string, locale: Locale): string {
    if (!month.startsWith('H')) return write(month, locale, {month: 'long', year: 'numeric'});
    const [year = '', m = ''] = month.slice(1).split('-');
    return `${HIJRI_MONTHS[locale][Number(m) - 1] ?? ''} ${year}`;
}
