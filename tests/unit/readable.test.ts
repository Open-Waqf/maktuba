import {afterEach, describe, expect, it} from 'vitest';
import {parseAmount} from '../../src/lib/money/amount';
import type {Movement} from '../../src/lib/money/entry';
import {readableTabs} from '../../src/lib/readable';
import {type Change, view} from '../../src/lib/record';
import {useLocale} from './support/locale';

const money = (text: string) => {
    const [amount = '', currency = ''] = text.split(' ');
    return parseAmount(amount, currency)!;
};
const move = (
    id: string,
    person: string,
    way: Movement['way'],
    text: string,
    more: Partial<Movement> = {},
): Movement => ({
    type: 'movement',
    id,
    person,
    date: '2026-12-01',
    kind: 'debt',
    way,
    amount: money(text),
    ...more,
});
/** Each row in one line, amounts as plain numbers. */
const tabs = (changes: Change[]) =>
    readableTabs(view(changes)).map(({name, rows}) => [
        name,
        ...rows.map((r) =>
            r.map((c) => (typeof c === 'string' ? c : String(c.minor / 10 ** c.decimals))).join('|'),
        ),
    ]);

const RECORD: Change[] = [
    {
        type: 'person',
        id: 'k',
        name: 'Karim',
        about: 'neighbour',
        phone: '0600',
        doubtful: true,
        agreed: {text: 'After the harvest', by: '2027-06-30'},
    },
    {type: 'person', id: 'k2', name: 'karim', about: 'neighbour'},
    move('1', 'k', 'gave', '400 MAD'),
    move('2', 'k', 'gave', '500 MAD', {replaces: '1', means: 'cash', note: 'for his car'}),
    move('3', 'k', 'received', '500 MAD', {date: '2026-12-02'}),
    {type: 'cancellation', id: 'x', cancels: '3'},
    move('4', 'k', 'received', '20 KWD', {date: '2026-12-03', settles: money('150 MAD'), means: 'transfer'}),
    {type: 'forgiveness', id: '5', person: 'k', date: '2026-12-04', by: 'me', amount: money('100 MAD')},
    move('6', 'k2', 'received', '70.5 EUR', {date: '2026-12-05', kind: 'amanah'}),
    {type: 'note', id: 'n1', part: 'money', title: 'Bank', text: 'Ends in 1234'},
    {type: 'note', id: 'n2', part: 'papers', title: 'Old', gone: true},
    {type: 'note', id: 'n3', part: 'call', title: 'Samir', text: 'my brother', phone: '0611'},
];

afterEach(() => useLocale('en'));

describe('the whole record as tables', () => {
    it('holds every entry, the people and the family part', () => {
        expect(tabs(RECORD)).toEqual([
            [
                'Debts and amanahs',
                'Name|Date|What|Kind|Amount|Currency|Settles|Settles currency|How|Note|State',
                'Karim (neighbour)|2026-12-01|I gave|Debt|400|MAD|||||corrected',
                'Karim (neighbour)|2026-12-01|I gave|Debt|500|MAD|||Cash|for his car|',
                'Karim (neighbour)|2026-12-02|I received|Debt|500|MAD|||||cancelled',
                'Karim (neighbour)|2026-12-03|I received|Debt|20|KWD|150|MAD|Transfer||',
                'Karim (neighbour)|2026-12-04|Forgiven by me|Debt|100|MAD|||||',
                'karim (neighbour)|2026-12-05|I received|Safekeeping (amanah)|70.5|EUR|||||',
            ],
            [
                'People',
                'Name|Description|Phone number|What we agreed|Due by|Doubtful',
                'Karim (neighbour)|neighbour|0600|After the harvest|2027-06-30|Yes',
                'karim (neighbour)|neighbour||||',
            ],
            [
                'For my family',
                'Part|Title|Details|Phone number',
                'Who to call first|Samir|my brother|0611',
                'Where the money is|Bank|Ends in 1234|',
            ],
        ]);
    });

    it('gives two people with the same name two names', () => {
        const [, people] = tabs([
            {type: 'person', id: 'a', name: 'Ali'},
            {type: 'person', id: 'b', name: 'Ali'},
            {type: 'person', id: 'c', name: 'Sami', about: 'uncle'},
        ]);
        expect(people?.slice(2)).toEqual(['Ali|||||', 'Ali (2)|||||', 'Sami|uncle||||']);
    });

    it('is in Arabic when the app is', () => {
        useLocale('ar');
        const [debts, people, family] = tabs(RECORD);
        expect(debts?.[0]).toBe('الديون والأمانات');
        expect(debts?.[1]).toBe(
            'الاسم|التاريخ|المعاملة|النوع|المبلغ|العملة|يسدّد|عملة السداد|الطريقة|ملاحظة|الحالة',
        );
        expect(people?.[0]).toBe('الأشخاص');
        expect(family?.[2]).toBe('من يُتَّصل به أولًا|Samir|my brother|0611');
    });
});
