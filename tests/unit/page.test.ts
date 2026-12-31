import {afterEach, describe, expect, it} from 'vitest';
import {parseAmount} from '../../src/lib/money/amount';
import type {Movement} from '../../src/lib/money/entry';
import {exportLine, pageFamily, pageGroups, printable} from '../../src/lib/page';
import {type Change, type Exported, type Note, type Person, settleDoubts, view} from '../../src/lib/record';
import {useLocale} from './support/locale';

let n = 0;
const move = (person: string, way: Movement['way'], text: string, more: Partial<Movement> = {}): Movement => {
    const [amount = '', currency = ''] = text.split(' ');
    return {
        type: 'movement',
        id: `m${n++}`,
        person,
        date: '2026-12-01',
        kind: 'debt',
        way,
        amount: parseAmount(amount, currency)!,
        ...more,
    };
};
const keep = (person: string, way: Movement['way'], text: string, note?: string) =>
    move(person, way, text, {kind: 'amanah', ...(note && {note})});
const person = (id: string, more: Partial<Person> = {}): Person => ({type: 'person', id, name: id, ...more});
const exported = (covers: number, date = '2026-12-03'): Exported => ({type: 'export', date, covers});
const bare = (s: string) => s.replace(/[\u2066-\u2069]/g, '').replaceAll('\u00a0', ' ');
const page = (changes: Change[]) =>
    pageGroups(view(changes)).map(({title, lines}) => [
        bare(title),
        ...lines.map((l) => `${bare(l.text)} | ${bare(l.amount)}`),
    ]);
const line = (changes: Change[]) => {
    const text = exportLine(view(changes), '2026-12-29');
    return text && bare(text);
};

afterEach(() => useLocale('en'));

describe('the page to sign', () => {
    it('says who, how to reach them, what was agreed and what an amanah is for', () => {
        expect(
            page([
                person('Karim', {about: 'neighbour', phone: '+212 6 61', agreed: {by: '2027-06-30'}}),
                move('Karim', 'received', '1500 EUR', {note: 'private'}),
                person('Khadija', {about: 'my aunt'}),
                keep('Khadija', 'received', '20000 MAD', 'For her son Hamza.'),
                person('Samir', {doubtful: true, agreed: {text: 'after the harvest'}}),
                move('Samir', 'gave', '300 EUR'),
                move('Samir', 'gave', '2000 MAD'),
            ]),
        ).toEqual([
            ['What I owe', 'Karim, neighbour, +212 6 61. By 30 June 2027. | 1 500 EUR'],
            ['What I keep for others (amanah)', 'Khadija, my aunt. For her son Hamza. | 20 000 MAD'],
            ['What I am owed', 'Samir (may not be paid back). after the harvest. | 300 EUR + 2 000 MAD'],
        ]);
    });

    it('keeps a phone number on one line, left to right', () => {
        const [group] = pageGroups(view([person('K', {phone: '+212 6 61'}), move('K', 'gave', '1 EUR')]));
        expect(group?.lines[0]?.text).toContain('\u2066+212\u00a06\u00a061\u2069');
    });

    it('shows what others keep for me only when there is some', () => {
        expect(page([person('Y'), keep('Y', 'gave', '5 EUR')])).toEqual([
            ['Kept for me by others', 'Y | 5 EUR'],
        ]);
        expect(page([person('Y'), keep('Y', 'gave', '5 EUR'), keep('Y', 'received', '5 EUR')])).toEqual([]);
    });

    it('leaves out notes of returns, of an amanah that was over, and of cancelled entries', () => {
        const wrong = keep('Y', 'received', '7 EUR', 'wrong');
        expect(
            page([
                person('Y'),
                keep('Y', 'received', '5 EUR', 'old'),
                keep('Y', 'gave', '5 EUR'),
                keep('Y', 'received', '9 EUR', 'new'),
                keep('Y', 'gave', '2 EUR', 'a part back'),
                wrong,
                {type: 'cancellation', id: 'c', cancels: wrong.id},
            ]),
        ).toEqual([['What I keep for others (amanah)', 'Y. new. | 7 EUR']]);
    });

    it('starts the notes again when an amanah turned the other way', () => {
        expect(
            page([person('Y'), keep('Y', 'received', '5 EUR', 'theirs'), keep('Y', 'gave', '8 EUR', 'mine')]),
        ).toEqual([['Kept for me by others', 'Y. mine. | 3 EUR']]);
    });

    it('says the agreement once, with the debt', () => {
        const y = person('Y', {agreed: {text: 'in June'}});
        expect(page([y, keep('Y', 'received', '5 EUR'), move('Y', 'gave', '1 EUR')])).toEqual([
            ['What I keep for others (amanah)', 'Y | 5 EUR'],
            ['What I am owed', 'Y. in June. | 1 EUR'],
        ]);
        expect(page([y, keep('Y', 'received', '5 EUR')])[0]?.[1]).toBe('Y. in June. | 5 EUR');
    });

    it('makes a document in the language of the app', () => {
        useLocale('ar');
        expect(printable('x', '.a{}', '<p>b</p>')).toMatch(
            /^<!doctype html><html lang="ar" dir="rtl">.*\.a\{\}<\/style><\/head><body><p>b<\/p>/,
        );
        useLocale('en');
        expect(printable('x', '', '')).toContain('lang="en" dir="ltr"');
    });
});

describe('the last export', () => {
    const y = person('Y');
    const start: Change[] = [y, move('Y', 'gave', '5 EUR')];

    it('asks for the first one only when something is open', () => {
        expect(line([])).toBeNull();
        expect(line([{type: 'owner', name: 'Ahmed'}, ...start])).toBe('Not exported yet');
        expect(line([...start, move('Y', 'received', '5 EUR')])).toBeNull();
    });

    it('is quiet after an export, then counts, even when everything is settled', () => {
        expect(line([...start, exported(2)])).toBeNull();
        expect(line([...start, exported(2), move('Y', 'received', '5 EUR')])).toBe(
            'Last export: 3 December · 1 change',
        );
    });

    it('counts an edit of a person, not a person made for a new entry', () => {
        const later = [...start, exported(2), person('Z'), move('Z', 'gave', '1 EUR')];
        expect(view(later).exported?.since).toBe(1);
        expect(view([...later, {...y, phone: '06'}]).exported?.since).toBe(2);
    });

    it('does not count "doubtful" going off by itself, but counts the owner taking it off', () => {
        const doubted: Change[] = [{...y, doubtful: true}, move('Y', 'gave', '5 EUR'), exported(2)];
        expect(view([...doubted, y]).exported?.since).toBe(1);
        const paid = settleDoubts(doubted, [move('Y', 'received', '5 EUR')]);
        expect(paid).toHaveLength(2);
        expect(view([...doubted, ...paid]).exported?.since).toBe(1);
    });

    it('counts what was written while the page was printing', () => {
        const late = [...start, move('Y', 'gave', '1 EUR'), exported(2)];
        expect(view(late).exported?.since).toBe(1);
        // An older page that finishes last changes nothing.
        expect(view([...late, exported(3, '2026-12-05'), exported(2)]).exported).toEqual({
            date: '2026-12-05',
            since: 0,
        });
    });

    it('has the right Arabic plural', () => {
        useLocale('ar');
        const said = (count: number) =>
            line([...start, exported(2), ...Array.from({length: count}, () => move('Y', 'gave', '1 EUR'))]);
        expect(said(1)).toBe('آخر تصدير: 3 ديسمبر · تغيير واحد');
        expect(said(2)).toContain('· تغييران');
        expect(said(4)).toContain('· 4 تغييرات');
        expect(said(11)).toContain('· 11 تغييرًا');
        expect(said(100)).toContain('· 100 تغيير');
    });
});

describe('what the family must find, on the page', () => {
    const note = (id: string, part: Note['part'], title: string, more: Partial<Note> = {}): Note => ({
        type: 'note',
        id,
        part,
        title,
        ...more,
    });
    const family = (changes: Change[]) =>
        pageFamily(view(changes)).map(({title, lines}) => [bare(title), ...lines.map((l) => bare(l.text))]);
    afterEach(() => useLocale('en'));

    it('writes each part that has something, in order, and leaves the others out', () => {
        useLocale('en');
        expect(
            family([
                note('p', 'papers', 'Deed of the house', {text: 'Grey folder, top shelf'}),
                note('c', 'call', 'Youssef', {text: 'My brother', phone: '06 12 34 56 78'}),
                note('d', 'dues', 'Fasting', {text: '12 days of Ramadan 2019'}),
                note('x', 'money', 'Old account', {gone: true}),
            ]),
        ).toEqual([
            ['Who to call first', 'Youssef, My brother, 06 12 34 56 78'],
            ['Where the papers are', 'Deed of the house: Grey folder, top shelf'],
            [
                'What I have not fulfilled yet',
                'Fasting: 12 days of Ramadan 2019',
                'A scholar should be asked what the family must do about these.',
            ],
        ]);
        expect(family([])).toEqual([]);
    });

    it('reads in Arabic, with the phone number left to right', () => {
        useLocale('ar');
        const [part] = pageFamily(view([note('c', 'call', 'يوسف', {text: 'أخي', phone: '06 12'})]));
        expect(part?.title).toBe('من يُتَّصل به أولًا');
        expect(part?.lines[0]?.text).toBe('\u2068يوسف\u2069، \u2068أخي\u2069، \u206606\u00a012\u2069');
    });
});
