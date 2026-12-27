import {describe, expect, it} from 'vitest';
import {parseAmount} from '../../src/lib/money/amount';
import type {Movement} from '../../src/lib/money/entry';
import {type Change, currenciesUsed, GROUPS, rowsOf, view} from '../../src/lib/record';

let n = 0;
const person = (id: string, name = id): Change => ({type: 'person', id, name});
const move = (
    who: string,
    way: Movement['way'],
    amount: string,
    currency: string,
    more: Partial<Movement> = {},
) =>
    ({
        type: 'movement',
        id: `e${n++}`,
        person: who,
        date: '2026-12-01',
        kind: 'debt',
        way,
        amount: parseAmount(amount, currency)!,
        ...more,
    }) satisfies Movement;

describe('home rows', () => {
    const all: Change[] = [
        person('k'),
        move('k', 'received', '1500', 'EUR', {date: '2026-11-02'}),
        person('y'),
        move('y', 'gave', '300', 'EUR'),
        move('y', 'gave', '2000', 'MAD', {date: '2026-12-20'}),
        move('y', 'received', '400', 'USD', {kind: 'amanah', date: '2026-12-25'}),
        person('s'),
        move('s', 'gave', '3000', 'MAD', {date: '2026-08-14'}),
        move('s', 'gave', '9', 'EUR', {kind: 'amanah'}),
        person('z'),
        move('z', 'gave', '5', 'EUR'),
        move('z', 'received', '5', 'EUR'),
    ];
    const rows = Object.fromEntries(
        GROUPS.map((g) => [
            g,
            rowsOf(view(all), g).map(
                (r) =>
                    `${r.person.id} ${r.balances.map((b) => b.minor / 100 + b.currency).join('+')} ${r.date}`,
            ),
        ]),
    );
    it('puts each person in the right groups, newest entry first, with the day of that kind', () => {
        expect(rows).toEqual({
            iOwe: ['k -1500EUR 2026-11-02'],
            iKeep: ['y -400USD 2026-12-25'],
            owedToMe: ['s 3000MAD 2026-08-14', 'y 300EUR+2000MAD 2026-12-20'],
            keptForMe: ['s 9EUR 2026-12-01'],
        });
    });
    it('keeps settled people in the list of people, and out of every group', () => {
        expect(view(all).recent.map((p) => p.id)).toEqual(['z', 's', 'y', 'k']);
        expect(JSON.stringify(rows)).not.toContain('z ');
    });
    it('uses the last name written for a person', () => {
        expect(view([person('k', 'Karim'), person('k', 'Karim (work)')]).recent.map((p) => p.name)).toEqual([
            'Karim (work)',
        ]);
    });
    it('lists the currencies used, the latest first', () => {
        expect(currenciesUsed(view(all).entries)).toEqual(['EUR', 'MAD', 'USD']);
    });
});
