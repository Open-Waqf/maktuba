import {describe, expect, it} from 'vitest';
import {type Money, parseAmount} from '../../src/lib/money/amount';
import type {Movement} from '../../src/lib/money/entry';
import {
    type Change,
    currenciesUsed,
    debtsPaidBy,
    dialable,
    GROUPS,
    historyOf,
    holdsSecret,
    type Note,
    namesakes,
    type Person,
    rowsOf,
    settleDoubts,
    settledOf,
    totalsOf,
    view,
} from '../../src/lib/record';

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

describe('one person', () => {
    const wrong = move('k', 'gave', '50', 'EUR', {date: '2026-12-20'});
    const twice = move('k', 'gave', '70', 'EUR', {date: '2026-11-03'});
    const all: Change[] = [
        person('k'),
        move('k', 'gave', '10', 'EUR', {date: '2026-11-02'}),
        twice,
        person('y'),
        move('y', 'gave', '5', 'EUR', {date: '2026-12-30'}),
        wrong,
        move('k', 'gave', '40', 'EUR', {date: '2026-12-20', replaces: wrong.id}),
        move('k', 'gave', '1', 'EUR', {date: '2025-12-31'}),
        {type: 'cancellation', id: 'c', cancels: twice.id},
    ];
    it('shows the history by month, the newest first, a correction above what it replaces', () => {
        const shown = historyOf(view(all), 'k').map(({month, lines}) => [
            month,
            ...lines.map(
                (l) =>
                    `${l.entry.amount.minor / 100}${l.cancelled ? ' cancelled' : l.struck ? ' corrected' : ''}`,
            ),
        ]);
        expect(shown).toEqual([
            ['2026-12', '40', '50 corrected'],
            ['2026-11', '70 cancelled', '10'],
            ['2025-12', '1'],
        ]);
        expect(historyOf(view(all), 'nobody')).toEqual([]);
    });
    it('is settled when nothing is open, also when the only entry was cancelled', () => {
        expect(settledOf(view(all))).toEqual([]);
        const only = move('z', 'gave', '5', 'EUR', {date: '2026-10-01'});
        const more: Change[] = [...all, person('z'), only, {type: 'cancellation', id: 'd', cancels: only.id}];
        expect(settledOf(view(more)).map((r) => `${r.person.id} ${r.date}`)).toEqual(['z 2026-10-01']);
    });
});

describe('doubtful', () => {
    const samir: Person = {type: 'person', id: 's', name: 'Samir', about: 'work', doubtful: true};
    const lent = move('s', 'gave', '100', 'EUR');
    const all: Change[] = [samir, lent, move('s', 'gave', '5', 'MAD')];
    const doubtful = (more: Change[]) => view([...all, ...settleDoubts(all, more)]).people.get('s')?.doubtful;
    it('stays while anything is still owed, in any currency', () => {
        const part = [move('s', 'received', '100', 'EUR')];
        expect(settleDoubts(all, part)).toEqual(part);
        expect(doubtful(part)).toBe(true);
    });
    it('goes off when nothing is owed any more, and nothing else about the person changes', () => {
        const paid = [move('s', 'received', '100', 'EUR'), move('s', 'received', '6', 'MAD')];
        expect(settleDoubts(all, paid).slice(2)).toEqual([
            {type: 'person', id: 's', name: 'Samir', about: 'work'},
        ]);
        expect(doubtful(paid)).toBeUndefined();
    });
    it('goes off when the debt is cancelled or moved to someone else', () => {
        const only: Change[] = [samir, lent, person('k')];
        const cut: Change[] = [{type: 'cancellation', id: 'c', cancels: lent.id}];
        const moved = [move('k', 'gave', '100', 'EUR', {replaces: lent.id})];
        for (const change of [cut, moved]) expect(settleDoubts(only, change)).toHaveLength(2);
    });
    it('an amanah they keep for me does not count as a debt', () => {
        const left = [samir, move('s', 'gave', '9', 'EUR', {kind: 'amanah'})];
        expect(settleDoubts(left, [])).toHaveLength(1);
    });
});

describe('telling people apart', () => {
    it('finds the same name written in another way', () => {
        const people = [person('a', 'Karim'), person('b', ' karim '), person('c', 'Karima')] as Person[];
        expect([...namesakes(people)]).toEqual(['a', 'b']);
        expect(namesakes([person('d', 'خديجة'), person('e', 'خديجه')] as Person[]).size).toBe(2);
    });
    it('dials digits only, never an order to the network', () => {
        expect(dialable('+212 6-00 (00) 11')).toBe('+21260000 11'.replace(' ', ''));
        expect(dialable('٠٦١٢')).toBe('0612');
        expect(dialable('*21*0600#')).toBe('210600');
        expect(dialable('ask his brother')).toBe('');
        expect(dialable()).toBe('');
    });
});

describe('debts that a payment can pay back', () => {
    const loan = move('k', 'gave', '300', 'EUR');
    const paid = move('k', 'received', '1080', 'MAD', {settles: parseAmount('100', 'EUR')!});
    const all: Change[] = [
        person('k'),
        person('s'),
        loan,
        move('k', 'received', '9', 'USD'),
        move('k', 'gave', '5', 'GBP', {kind: 'amanah'}),
        move('s', 'gave', '7', 'EUR'),
        paid,
    ];
    const list = (changes: Change[], way: Movement['way'], old?: Movement) =>
        debtsPaidBy(view(changes), 'k', way, old).map((b) => `${b.minor} ${b.currency}`);
    it('only debts, only of this person, only in the direction that pays back', () => {
        expect(list(all, 'received')).toEqual(['20000 EUR']);
        expect(list(all, 'gave')).toEqual(['-900 USD']);
    });
    it('correcting: the debt as it was without this payment', () => {
        expect(list(all, 'received', paid)).toEqual(['30000 EUR']);
    });
    it('correcting: the debt it paid stays in the list, even when the loan was cancelled', () => {
        const gone: Change[] = [...all, {type: 'cancellation', id: 'c', cancels: loan.id}];
        expect(list(gone, 'received', paid)).toEqual(['0 EUR']);
        expect(list(gone, 'gave', paid)).toEqual(['-900 USD']);
    });
});

describe('totals', () => {
    it('one sum per currency, amanahs and doubtful people apart', () => {
        const amanah = {kind: 'amanah'} as const;
        const doubted: Change = {type: 'person', id: 'd', name: 'd', doubtful: true};
        const found = totalsOf(
            view([
                person('k'),
                person('s'),
                doubted,
                move('k', 'gave', '300', 'EUR'),
                move('s', 'gave', '0.50', 'EUR'),
                move('s', 'received', '9', 'USD'),
                move('d', 'gave', '3000', 'MAD'),
                // What I owe someone doubtful is owed all the same.
                move('d', 'received', '1', 'USD'),
                move('k', 'received', '400', 'USD', amanah),
                move('s', 'gave', '7', 'USD', amanah),
            ]),
        );
        const plain = Object.entries<readonly Money[]>({...found}).map(([k, all]) => [
            k,
            all.map((m) => `${m.minor} ${m.currency}`).join(),
        ]);
        expect(Object.fromEntries(plain)).toEqual({
            iOwe: '1000 USD',
            iKeep: '40000 USD',
            owedToMe: '30050 EUR',
            doubtful: '300000 MAD',
            keptForMe: '700 USD',
        });
    });
});

describe('what the family must find', () => {
    const note = (id: string, part: Note['part'], title: string, more: Partial<Note> = {}): Note => ({
        type: 'note',
        id,
        part,
        title,
        ...more,
    });

    it('keeps each part in the order it was written, and a later change replaces the line', () => {
        const record = view([
            note('a', 'papers', 'Deed'),
            note('b', 'call', 'Youssef', {text: 'My brother', phone: '06 12'}),
            note('c', 'papers', 'Passport'),
            note('a', 'papers', 'Deed of the house', {text: 'Grey folder'}),
        ]);
        expect(record.family.papers.map((n) => n.title)).toEqual(['Deed of the house', 'Passport']);
        expect(record.family.call).toEqual([
            note('b', 'call', 'Youssef', {text: 'My brother', phone: '06 12'}),
        ]);
        expect(record.family.money).toEqual([]);
        expect(record.forFamily).toBe(true);
    });

    it('takes a removed line off, and says when nothing is left', () => {
        const record = view([note('a', 'dues', 'Fasting'), note('a', 'dues', 'Fasting', {gone: true})]);
        expect(record.family.dues).toEqual([]);
        expect(record.forFamily).toBe(false);
        expect(record.written).toBe(2);
    });

    it('is never counted as money, and counts as a change since the last export', () => {
        const record = view([
            person('k'),
            move('k', 'gave', '5', 'MAD'),
            {type: 'export', date: '2026-12-03', covers: 2},
            note('a', 'money', 'Bank'),
        ]);
        expect(record.entries).toHaveLength(1);
        expect(record.ledger.balances).toHaveLength(1);
        expect(record.exported?.since).toBe(1);
    });

    it('sees a full card or account number, however it is spaced, and lets short numbers be', () => {
        expect(holdsSecret('Card 4539 1488 0343 6467')).toBe(true);
        expect(holdsSecret('4539-1488-0343-6467')).toBe(true);
        expect(holdsSecret('RIB 011780000012345678901234')).toBe(true);
        expect(holdsSecret('بطاقة ٤٥٣٩١٤٨٨٠٣٤٣٦٤٦٧')).toBe(true);
        expect(holdsSecret('Account ending 4821')).toBe(false);
        expect(holdsSecret('Agdal branch, 05 37 00 00 00')).toBe(false);
        expect(holdsSecret('Opened in 2019, ending 4821, box 12')).toBe(false);
    });
});
