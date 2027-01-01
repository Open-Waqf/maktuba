import {afterEach, describe, expect, it, vi} from 'vitest';
import {
    dayFull,
    dayInMonth,
    dayText,
    hasHijri,
    hijriDay,
    monthKey,
    monthText,
    parseCalendar,
    parseShift,
    type Shift,
    savedDates,
    showDates,
    shownDates,
} from '../../src/lib/day';
import {parseAmount} from '../../src/lib/money/amount';
import type {Movement} from '../../src/lib/money/entry';
import {type Change, historyOf, type Person, view} from '../../src/lib/record';
import {statement} from '../../src/lib/statement';

const hijri = (shift: Shift = 0) => showDates({calendar: 'hijri', shift});

afterEach(() => {
    showDates({calendar: 'gregorian', shift: 0});
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('Hijri dates', () => {
    it('works out the day with the Umm al-Qura calendar, with our own month names', () => {
        hijri();
        expect(hasHijri()).toBe(true);
        expect(hijriDay('2027-01-01', 'en')).toBe('23 Rajab 1448 AH');
        expect(hijriDay('2026-12-01', 'en')).toBe('21 Jumada II 1448 AH');
        expect(hijriDay('2026-11-02', 'en')).toBe('22 Jumada I 1448 AH');
        expect(hijriDay('2024-03-12', 'en')).toBe('2 Ramadan 1445 AH');
        expect(hijriDay('2026-06-16', 'en')).toBe('1 Muharram 1448 AH');
        expect(hijriDay('2027-01-01', 'ar')).toBe('23 رجب 1448 هـ');
        expect(hijriDay('2026-12-01', 'ar')).toBe('21 جمادى الآخرة 1448 هـ');
    });

    it('moves by one day, across the end of a month too', () => {
        hijri(1);
        expect(hijriDay('2027-01-01', 'en')).toBe('24 Rajab 1448 AH');
        expect(hijriDay('2027-01-08', 'en')).toBe('1 Shaban 1448 AH');
        expect(hijriDay('2026-06-15', 'en')).toBe('1 Muharram 1448 AH');
        hijri(-1);
        expect(hijriDay('2027-01-01', 'en')).toBe('22 Rajab 1448 AH');
        expect(hijriDay('2026-12-10', 'en')).toBe('29 Jumada II 1448 AH');
        expect(hijriDay('2026-06-16', 'en')).toBe('29 Dhul-Hijjah 1447 AH');
    });

    it('says nothing while dates are shown in Gregorian, whatever the correction', () => {
        showDates({calendar: 'gregorian', shift: 1});
        expect(hijriDay('2027-01-01', 'en')).toBe('');
        expect(dayText('2027-01-01', 'en', '2027-01-01')).toBe('1 January');
        expect(dayFull('2027-01-01', 'en', 'long')).toBe('1 January 2027');
        expect(monthKey('2027-01-01')).toBe('2027-01');
        expect(monthText('2027-01', 'en')).toBe('January 2027');
    });

    it('writes a day for the screen, with the year only when it is another Hijri year', () => {
        hijri();
        expect(dayText('2027-01-01', 'en', '2027-01-01')).toBe('23 Rajab');
        expect(dayText('2027-01-01', 'ar', '2027-01-01')).toBe('23 رجب');
        // The same Gregorian year, but the Hijri year before.
        expect(dayText('2026-06-15', 'en', '2026-12-01')).toBe('29 Dhul-Hijjah 1447 AH');
        expect(dayText('2024-03-12', 'ar', '2027-01-01')).toBe('2 رمضان 1445 هـ');
        expect(dayInMonth('2026-12-01', 'en')).toBe('21 Jumada II');
        expect(dayInMonth('2026-12-01', 'ar')).toBe('21 جمادى الآخرة');
    });

    it('writes both days in a text that someone else reads', () => {
        hijri();
        expect(dayFull('2027-01-01', 'en', 'long')).toBe('23 Rajab 1448 AH (1 January 2027)');
        expect(dayFull('2026-12-01', 'en', 'short')).toBe('21 Jumada II 1448 AH (1 Dec 2026)');
        expect(dayFull('2027-01-01', 'ar', 'long')).toBe('23 رجب 1448 هـ (1 يناير 2027)');
        // The correction moves the Hijri day only.
        hijri(-1);
        expect(dayFull('2027-01-01', 'en', 'long')).toBe('22 Rajab 1448 AH (1 January 2027)');
    });

    it('names the month a day is listed under', () => {
        hijri();
        expect(monthKey('2027-01-01')).toBe('H1448-07');
        expect(monthKey('2026-12-09')).toBe('H1448-06');
        expect(monthText('H1448-07', 'en')).toBe('Rajab 1448');
        expect(monthText('H1448-06', 'ar')).toBe('جمادى الآخرة 1448');
        hijri(1);
        expect(monthKey('2026-12-09')).toBe('H1448-07');
    });

    it('lists the history of a person by Hijri month, in the same order', () => {
        const karim: Person = {type: 'person', id: 'k', name: 'Karim'};
        const lent = (id: string, date: string): Movement => ({
            type: 'movement',
            id,
            person: 'k',
            date,
            kind: 'debt',
            way: 'gave',
            amount: parseAmount('10', 'EUR')!,
        });
        // 9 December is 29 Jumada II, 10 December is 1 Rajab, 1 January is 23 Rajab.
        const all: Change[] = [
            karim,
            lent('a', '2026-12-09'),
            lent('b', '2026-12-10'),
            lent('c', '2027-01-01'),
        ];
        const shown = () =>
            historyOf(view(all), 'k').map(({month, lines}) => [month, ...lines.map((l) => l.entry.id)]);
        expect(shown()).toEqual([
            ['2027-01', 'c'],
            ['2026-12', 'b', 'a'],
        ]);
        hijri();
        expect(shown()).toEqual([
            ['H1448-07', 'c', 'b'],
            ['H1448-06', 'a'],
        ]);
    });

    it('puts both days in a statement', () => {
        const youssef: Person = {type: 'person', id: 'y', name: 'Youssef'};
        const lent: Movement = {
            type: 'movement',
            id: 'a',
            person: 'y',
            date: '2026-12-01',
            kind: 'debt',
            way: 'gave',
            amount: parseAmount('300', 'EUR')!,
        };
        hijri();
        const text = statement(
            view([youssef, lent]),
            youssef,
            {locale: 'en', notes: false, agreed: false},
            '2027-01-01',
        );
        expect(text).toContain('23 Rajab 1448 AH (1 January 2027)');
        expect(text).toContain('21 Jumada II 1448 AH (1 Dec 2026)');
    });

    it('is kept on this phone only when asked, and an unknown value means Gregorian with no correction', () => {
        expect(parseCalendar('hijri')).toBe('hijri');
        expect(parseCalendar('lunar')).toBe('gregorian');
        expect(parseCalendar(null)).toBe('gregorian');
        expect([
            parseShift('-1'),
            parseShift('1'),
            parseShift('0'),
            parseShift('2'),
            parseShift(null),
        ]).toEqual([-1, 1, 0, 0, 0]);
        // No storage at all: the default, and nothing breaks.
        expect(savedDates()).toEqual({calendar: 'gregorian', shift: 0});
        showDates({calendar: 'hijri', shift: 1}, true);
        expect(shownDates()).toEqual({calendar: 'hijri', shift: 1});

        const saved = new Map<string, string>();
        vi.stubGlobal('localStorage', {
            getItem: (k: string) => saved.get(k) ?? null,
            setItem: (k: string, v: string) => saved.set(k, v),
        });
        showDates({calendar: 'hijri', shift: -1});
        expect(savedDates()).toEqual({calendar: 'gregorian', shift: 0});
        showDates({calendar: 'hijri', shift: -1}, true);
        expect(savedDates()).toEqual({calendar: 'hijri', shift: -1});
    });

    it('stays Gregorian on a phone that does not know the calendar', async () => {
        const Real = Intl.DateTimeFormat;
        class NoHijri extends Real {
            resolvedOptions() {
                return {...super.resolvedOptions(), calendar: 'gregory'};
            }
        }
        vi.stubGlobal('Intl', {...Intl, DateTimeFormat: NoHijri});
        const day = await import('../../src/lib/day');
        day.showDates({calendar: 'hijri', shift: 0});
        expect(day.hasHijri()).toBe(false);
        expect(day.hijriDay('2027-01-01', 'en')).toBe('');
        expect(day.dayFull('2027-01-01', 'en', 'long')).toBe('1 January 2027');
        expect(day.monthKey('2027-01-01')).toBe('2027-01');
    });
});
