import {describe, expect, it} from 'vitest';
import {
    IMPORT_COLUMNS,
    IMPORT_EXAMPLE,
    IMPORT_HEAD,
    IMPORT_MAX,
    IMPORT_REQUEST,
    planImport,
    readImport,
} from '../../src/lib/import';
import type {Movement} from '../../src/lib/money/entry';
import {type Change, view} from '../../src/lib/record';

const TODAY = '2026-12-31';
const text = (...lines: string[]) => [IMPORT_HEAD, IMPORT_COLUMNS, ...lines].join('\n');
const read = (...lines: string[]) => {
    const found = readImport(text(...lines), TODAY);
    if (!found) throw new Error('not read');
    return found;
};
const moves = (changes: readonly Change[]) => changes.filter((c): c is Movement => c.type === 'movement');

describe('reading a pasted text', () => {
    it('reads the example of the format', () => {
        const {good, bad} = read(IMPORT_EXAMPLE);
        expect(bad).toEqual([]);
        expect(good).toEqual([
            {
                line: 3,
                text: IMPORT_EXAMPLE,
                name: 'Karim',
                date: '2024-03-12',
                way: 'gave',
                kind: 'debt',
                amount: {minor: 120000, decimals: 2, currency: 'MAD'},
                note: 'for his car',
            },
        ]);
    });

    it('the request shows the same first lines as the reader expects', () => {
        expect(IMPORT_REQUEST).toContain(`${IMPORT_HEAD}\n${IMPORT_COLUMNS}`);
        expect(IMPORT_REQUEST).not.toContain('\u2014');
    });

    it('is not meant for Maktuba without its first line', () => {
        expect(readImport('Karim;2024-03-12;gave;debt;1200;MAD', TODAY)).toBeNull();
        expect(readImport('', TODAY)).toBeNull();
    });

    it('reads the answer of an AI app: talk before, a code block, talk after', () => {
        const answer = [
            'Here are your records:',
            '```',
            IMPORT_HEAD,
            IMPORT_COLUMNS,
            'Karim;2024-03-12;gave;debt;1200;MAD;',
            '```',
            'Unclear: Samir;?;gave;debt;10;MAD',
        ].join('\r\n');
        const found = readImport(answer, TODAY);
        expect(found?.good.map((l) => l.name)).toEqual(['Karim']);
        expect(found?.bad).toEqual([]);
    });

    it('reads commas and tabs when the line of column names uses them', () => {
        const commas = readImport(
            `${IMPORT_HEAD}\nname,date,way,kind,amount,currency,note\n"Alami, Karim",2024-03-12,gave,debt,1200.50,EUR,"said ""soon"", twice"`,
            TODAY,
        );
        expect(commas?.good[0]).toMatchObject({
            name: 'Alami, Karim',
            amount: {minor: 120050, currency: 'EUR'},
            note: 'said "soon", twice',
        });
        const tabs = readImport(
            `${IMPORT_HEAD}\nname\tdate\tway\tkind\tamount\tcurrency\tnote\nKarim\t2024-03-12\treceived\tamanah\t5\tmad\t`,
            TODAY,
        );
        expect(tabs?.good[0]).toMatchObject({way: 'received', kind: 'amanah', note: ''});
        expect(tabs?.good[0]?.amount.currency).toBe('MAD');
    });

    it('keeps a note that holds the separator, and reads without the line of column names', () => {
        const found = readImport(`${IMPORT_HEAD}\nKarim;2024-03-12;GAVE;Debt;7;MAD;rent; then food`, TODAY);
        expect(found?.good[0]).toMatchObject({way: 'gave', kind: 'debt', note: 'rent; then food'});
    });

    it('says what is wrong with a line, and reads the others', () => {
        const {good, bad} = read(
            'Karim;2024-03-12;gave;debt',
            ';2024-03-12;gave;debt;5;MAD',
            'Karim;2024-02-30;gave;debt;5;MAD',
            'Karim;12/03/2024;gave;debt;5;MAD',
            'Karim;2027-01-01;gave;debt;5;MAD',
            'Karim;2024-03-12;lent;debt;5;MAD',
            'Karim;2024-03-12;gave;gift;5;MAD',
            'Karim;2024-03-12;gave;debt;5;XXQ',
            'Karim;2024-03-12;gave;debt;five;MAD',
            'Karim;2024-03-12;gave;debt;0;MAD',
            'Karim;2024-03-12;gave;debt;-5;MAD',
            'Karim;2024-03-12;gave;debt;1,500;MAD',
            'Samir;2026-12-31;received;amanah;200;MAD',
        );
        expect(bad.map((b) => [b.line, b.problem])).toEqual([
            [3, 'columns'],
            [4, 'name'],
            [5, 'date'],
            [6, 'date'],
            [7, 'date'],
            [8, 'way'],
            [9, 'kind'],
            [10, 'currency'],
            [11, 'amount'],
            [12, 'amount'],
            [13, 'amount'],
            [14, 'amount'],
        ]);
        expect(good.map((l) => [l.line, l.name])).toEqual([[15, 'Samir']]);
    });

    it('never reads a comma in an amount, whatever the currency', () => {
        // With three decimals, "1,200" would be taken as 1.200: a thousand times too small.
        const {good, bad} = read(
            'Ali;2024-01-05;gave;debt;1,200;KWD',
            'Ali;2024-01-05;gave;debt;1,5;MAD',
            'Ali;2024-01-05;gave;debt;1 200;MAD',
            'Ali;2024-01-05;gave;debt;1.200;KWD',
            'Ali;2024-01-05;gave;debt;1200;KWD',
        );
        expect(bad.map((b) => [b.line, b.problem])).toEqual([
            [3, 'amount'],
            [4, 'amount'],
            [5, 'amount'],
        ]);
        expect(good.map((l) => l.amount.minor)).toEqual([1200, 1200000]);
    });

    it('takes the signs nobody sees out of names and notes', () => {
        const {good} = read(
            'Karim\u200b;2024-03-12;gave;debt;5;MAD;car\u202e',
            '\u2067Karim\u2069;2024-03-13;gave;debt;6;MAD',
            'مي\u200cخواهم;2024-03-14;gave;debt;7;MAD',
        );
        expect(good.map((l) => [l.name, l.note])).toEqual([
            ['Karim', 'car'],
            ['Karim', ''],
            // The joiner that Persian writing needs stays.
            ['مي\u200cخواهم', ''],
        ]);
    });

    it('reads Arabic names and Arabic digits in the amount', () => {
        const {good, bad} = read('كريم العلمي;2024-03-12;gave;debt;١٢٠٠;MAD;سيارة');
        expect(bad).toEqual([]);
        expect(good[0]).toMatchObject({name: 'كريم العلمي', amount: {minor: 120000}, note: 'سيارة'});
    });

    it('refuses a text longer than a person can look through', () => {
        const line = 'Karim;2024-03-12;gave;debt;5;MAD';
        expect(readImport(text(...Array<string>(IMPORT_MAX).fill(line)), TODAY)?.good).toHaveLength(
            IMPORT_MAX,
        );
        expect(readImport(text(...Array<string>(IMPORT_MAX + 1).fill(line)), TODAY)).toBeNull();
    });
});

describe('what a text would add to the record', () => {
    const lines = ['Karim;2024-03-12;gave;debt;1200;MAD;car', 'Samir;2024-04-01;received;amanah;200;MAD'];

    it('adds the new people, then the entries, in the order of the text', async () => {
        const plan = await planImport(view([]), read(...lines).good);
        expect(plan.changes.map((c) => c.type)).toEqual(['person', 'person', 'movement', 'movement']);
        expect(plan).toMatchObject({people: 2, known: 0});
        const [first, second] = moves(plan.changes);
        expect(first).toMatchObject({date: '2024-03-12', way: 'gave', kind: 'debt', note: 'car'});
        expect(second).not.toHaveProperty('note');
        const record = view(plan.changes);
        expect(record.entries).toHaveLength(2);
        expect([...record.people.values()].map((p) => p.name)).toEqual(['Karim', 'Samir']);
    });

    it('a name already in the record is that person, whatever its capitals', async () => {
        const record = view([{type: 'person', id: 'k', name: 'Karim'}]);
        const plan = await planImport(
            record,
            read('KARIM;2024-03-12;gave;debt;5;MAD', 'karim;2024-03-13;gave;debt;6;MAD').good,
        );
        expect(plan.changes.map((c) => c.type)).toEqual(['movement', 'movement']);
        expect(moves(plan.changes).map((m) => m.person)).toEqual(['k', 'k']);
        expect(plan.people).toBe(1);
    });

    it('leaves out a line whose name two people in the record share', async () => {
        const record = view([
            {type: 'person', id: 'k1', name: 'Karim'},
            {type: 'person', id: 'k2', name: 'karim'},
            {type: 'person', id: 's', name: 'Samir'},
        ]);
        const plan = await planImport(
            record,
            read(
                'Karim;2024-03-12;gave;debt;5;MAD',
                'Samir;2024-03-13;gave;debt;6;MAD',
                'KARIM;2024-03-14;gave;debt;7;MAD',
            ).good,
        );
        expect(plan.bad).toEqual([
            {line: 3, text: 'Karim;2024-03-12;gave;debt;5;MAD', problem: 'namesake'},
            {line: 5, text: 'KARIM;2024-03-14;gave;debt;7;MAD', problem: 'namesake'},
        ]);
        expect(moves(plan.changes).map((m) => m.person)).toEqual(['s']);
        expect(plan).toMatchObject({people: 1, known: 0});
    });

    it('the same text twice adds nothing the second time', async () => {
        const first = await planImport(view([]), read(...lines).good);
        const again = await planImport(view(first.changes), read(...lines).good);
        expect(again).toMatchObject({changes: [], lines: [], people: 0, known: 2, bad: []});
        // One more line in the text: only that one comes in.
        const more = await planImport(
            view(first.changes),
            read(...lines, 'Karim;2024-05-01;received;debt;200;MAD').good,
        );
        expect(more.known).toBe(2);
        expect(more.changes.map((c) => c.type)).toEqual(['movement']);
    });

    it('two lines that say the same are two entries, and stay two', async () => {
        const twice = ['Karim;2024-03-12;gave;debt;5;MAD', 'Karim;2024-03-12;gave;debt;5;MAD'];
        const plan = await planImport(view([]), read(...twice).good);
        const ids = moves(plan.changes).map((m) => m.id);
        expect(new Set(ids).size).toBe(2);
        expect((await planImport(view(plan.changes), read(...twice).good)).known).toBe(2);
    });

    it('an entry brought in and then cancelled does not come back', async () => {
        const first = await planImport(view([]), read(...lines).good);
        const id = moves(first.changes)[0]?.id ?? '';
        const record = view([...first.changes, {type: 'cancellation', id: 'c1', cancels: id}]);
        expect(record.cancelled.has(id)).toBe(true);
        expect((await planImport(record, read(...lines).good)).changes).toEqual([]);
    });
});
