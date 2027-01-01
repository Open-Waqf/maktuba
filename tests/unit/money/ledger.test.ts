import {describe, expect, it} from 'vitest';
import {formatMoney, type Money, parseAmount} from '../../../src/lib/money/amount';
import type {Entry, Forgiveness, Movement} from '../../../src/lib/money/entry';
import {type Balance, canCorrect, ledger, problemWith, totals} from '../../../src/lib/money/ledger';

// The numbers in the test names are those of the table the owner approved on 27 December 2026.

let next = 1;
/** "500 EUR" */
const money = (text: string): Money => {
    const [, amount, currency] = /^(.*) ([A-Z]{3})$/.exec(text)!;
    return parseAmount(amount!, currency!)!;
};
const move = (way: Movement['way'], amount: string, more: Partial<Movement> = {}): Movement => ({
    type: 'movement',
    id: `e${next++}`,
    person: 'youssef',
    date: '2026-12-01',
    kind: 'debt',
    way,
    amount: money(amount),
    ...more,
});
const gave = (amount: string, more?: Partial<Movement>) => move('gave', amount, more);
const received = (amount: string, more?: Partial<Movement>) => move('received', amount, more);
const forgive = (amount: string, more: Partial<Forgiveness> = {}): Forgiveness => ({
    type: 'forgiveness',
    id: `e${next++}`,
    person: 'youssef',
    date: '2026-12-01',
    by: 'me',
    amount: money(amount),
    ...more,
});

const plain = (m: Money) => formatMoney(m).replaceAll('\u00a0', ' ');
const say = (b: Balance) => {
    const words = b.kind === 'debt' ? ['they owe', 'I owe'] : ['they keep', 'I keep'];
    return `${words[b.minor > 0 ? 0 : 1]} ${plain(b)}`;
};
const balances = (...entries: Entry[]) => ledger(entries).balances.map(say);
const words = (...entries: Entry[]) =>
    ledger(entries).lines.map((l) =>
        l.struck ? 'struck' : l.parts.map((p) => `${p.word} ${plain(p.money)}`).join(' + '),
    );

describe('debts', () => {
    it('case 1: I gave, nothing open', () => {
        const all = [gave('500 EUR')];
        expect(balances(...all)).toEqual(['they owe 500 EUR']);
        expect(words(...all)).toEqual(['lent 500 EUR']);
    });
    it('case 2: a part is paid back', () => {
        const all = [gave('500 EUR'), received('200 EUR')];
        expect(balances(...all)).toEqual(['they owe 300 EUR']);
        expect(words(...all)[1]).toBe('repayment_received 200 EUR');
    });
    it('case 3: more than the debt is paid back, both ways', () => {
        const all = [gave('300 EUR'), received('400 EUR')];
        expect(balances(...all)).toEqual(['I owe 100 EUR']);
        expect(words(...all)[1]).toBe('repayment_received 300 EUR + borrowed 100 EUR');
        const other = [received('300 EUR'), gave('400 EUR')];
        expect(balances(...other)).toEqual(['they owe 100 EUR']);
        expect(words(...other)[1]).toBe('repayment 300 EUR + lent 100 EUR');
    });
    it('case 4: I borrow, then pay all back', () => {
        const all = [received('1500 EUR'), gave('1500 EUR')];
        expect(balances(...all)).toEqual([]);
        expect(words(...all)).toEqual(['borrowed 1 500 EUR', 'repayment 1 500 EUR']);
    });
});

describe('amanah', () => {
    it('case 5: kept, then returned', () => {
        const kept = received('400 USD', {kind: 'amanah'});
        expect(balances(kept)).toEqual(['I keep 400 USD']);
        const all = [kept, gave('400 USD', {kind: 'amanah'})];
        expect(balances(...all)).toEqual([]);
        expect(words(...all)).toEqual(['received_to_keep 400 USD', 'returned 400 USD']);
    });
    it('case 6: someone keeps something of mine', () => {
        const all = [gave('100 EUR', {kind: 'amanah'}), received('40 EUR', {kind: 'amanah'})];
        expect(balances(...all)).toEqual(['they keep 60 EUR']);
        expect(words(...all)).toEqual(['left_with_them 100 EUR', 'got_back 40 EUR']);
    });
    it('case 7: a debt and an amanah are never merged', () => {
        expect(balances(gave('500 EUR'), received('500 EUR', {kind: 'amanah'}))).toEqual([
            'they owe 500 EUR',
            'I keep 500 EUR',
        ]);
    });
});

describe('corrections', () => {
    it('case 8: the new line counts, the old one stays struck through', () => {
        const wrong = received('250 EUR');
        const all = [gave('500 EUR'), wrong, received('200 EUR', {replaces: wrong.id})];
        expect(balances(...all)).toEqual(['they owe 300 EUR']);
        expect(words(...all)).toEqual(['lent 500 EUR', 'struck', 'repayment_received 200 EUR']);
    });
    it('a correction of a correction: only the last counts', () => {
        const a = gave('100 EUR');
        const b = gave('200 EUR', {replaces: a.id});
        const c = gave('300 EUR', {replaces: b.id});
        expect(balances(a, b, c)).toEqual(['they owe 300 EUR']);
        expect(problemWith([a, b], gave('9 EUR', {replaces: a.id}))).toBe('cannot_correct');
        expect(problemWith([a, b], c)).toBeNull();
    });
    it('two corrections of one entry in a damaged file: never counted twice', () => {
        const a = gave('100 EUR');
        const b = gave('200 EUR', {replaces: a.id});
        const c = gave('250 EUR', {replaces: b.id});
        const d = gave('300 EUR', {replaces: a.id});
        expect(balances(a, b, c, d)).toEqual(['they owe 300 EUR']);
    });
    it('keeps the place of the old entry on that day', () => {
        const a = gave('100 EUR');
        const all = [a, received('100 EUR'), gave('150 EUR', {replaces: a.id})];
        expect(words(...all)).toEqual(['struck', 'lent 150 EUR', 'repayment_received 100 EUR']);
    });
    it('can move an entry to the right person', () => {
        const a = gave('100 EUR');
        const all = [a, gave('100 EUR', {person: 'samir', replaces: a.id})];
        expect(ledger(all).balances.map((b) => b.person)).toEqual(['samir']);
    });
    it('refuses an unknown entry, and a forgiven line: that one is cancelled, never corrected', () => {
        const done = [gave('100 EUR'), forgive('100 EUR')];
        expect(problemWith(done, gave('5 EUR', {replaces: 'nothing'}))).toBe('cannot_correct');
        const attempt = gave('5 EUR', {replaces: done[1]!.id});
        expect(problemWith(done, attempt)).toBe('cannot_correct');
        // Even in a damaged file, the forgiven line still counts.
        expect(words(...done, attempt)[1]).toBe('forgiven_by_me 100 EUR');
    });
});

describe('paid back in another currency', () => {
    const open = [gave('300 EUR'), gave('2000 MAD')];
    it('case 9: settles only the debt it was agreed for', () => {
        const pay = received('1080 MAD', {settles: money('100 EUR')});
        expect(problemWith(open, pay)).toBeNull();
        expect(balances(...open, pay)).toEqual(['they owe 200 EUR', 'they owe 2 000 MAD']);
        expect(words(...open, pay)[2]).toBe('repayment_received 100 EUR');
    });
    it('works the other way too', () => {
        const owe = received('300 EUR');
        const pay = gave('1080 MAD', {settles: money('100 EUR')});
        expect(problemWith([owe], pay)).toBeNull();
        expect(balances(owe, pay)).toEqual(['I owe 200 EUR']);
    });
    it('case 10: cannot settle more than is owed, or a debt that is not there', () => {
        const pay = (s: string) => received('1080 MAD', {settles: money(s)});
        expect(problemWith(open, pay('300 EUR'))).toBeNull();
        expect(problemWith(open, pay('300.01 EUR'))).toBe('settles_too_much');
        expect(problemWith(open, pay('10 USD'))).toBe('settles_too_much');
        expect(problemWith([received('300 EUR')], pay('100 EUR'))).toBe('settles_too_much');
        expect(problemWith(open, pay('100 MAD'))).toBe('settles_wrongly');
        expect(problemWith(open, {...pay('100 EUR'), kind: 'amanah'})).toBe('settles_wrongly');
    });
});

describe('forgiving', () => {
    const loan = gave('3000 MAD');
    it('case 11: all, or a part', () => {
        expect(problemWith([loan], forgive('3000 MAD'))).toBeNull();
        expect(balances(loan, forgive('3000 MAD'))).toEqual([]);
        expect(balances(loan, forgive('1000 MAD'))).toEqual(['they owe 2 000 MAD']);
        expect(totals(ledger([loan, forgive('1000 MAD')]).balances, new Set()).owedToMe.map(plain)).toEqual([
            '2 000 MAD',
        ]);
    });
    it('case 12: not more than is owed, nor what is not owed', () => {
        expect(problemWith([loan], forgive('3000.01 MAD'))).toBe('forgives_too_much');
        expect(problemWith([loan], forgive('1 EUR'))).toBe('forgives_too_much');
        expect(problemWith([received('100 MAD')], forgive('100 MAD'))).toBe('forgives_too_much');
        expect(problemWith([gave('100 MAD', {kind: 'amanah'})], forgive('100 MAD'))).toBe(
            'forgives_too_much',
        );
    });
    it('cannot be dated before a repayment to forgive what was already paid', () => {
        const paid = [loan, received('3000 MAD', {date: '2026-12-10'})];
        expect(problemWith(paid, forgive('3000 MAD', {date: '2026-12-05'}))).toBe('forgives_too_much');
        expect(problemWith([loan], forgive('3000 MAD', {date: '2026-11-01'}))).toBe('forgives_too_much');
        const partly = [loan, received('2000 MAD', {date: '2026-12-10'})];
        expect(problemWith(partly, forgive('3000 MAD', {date: '2026-12-05'}))).toBe('forgives_too_much');
        expect(problemWith(partly, forgive('1000 MAD', {date: '2026-12-05'}))).toBeNull();
    });
    it('case 13: they forgive what I owe', () => {
        const owe = received('500 EUR');
        const let_go = forgive('200 EUR', {by: 'them'});
        expect(problemWith([owe], let_go)).toBeNull();
        expect(balances(owe, let_go)).toEqual(['I owe 300 EUR']);
        expect(words(owe, let_go)[1]).toBe('forgiven_by_them 200 EUR');
        expect(problemWith([owe], forgive('600 EUR', {by: 'them'}))).toBe('forgives_too_much');
        expect(problemWith([loan], forgive('5 MAD', {by: 'them'}))).toBe('forgives_too_much');
    });
    it('case 14: a smaller loan after forgiving never turns into "I owe"', () => {
        const all = [loan, forgive('3000 MAD'), gave('2500 MAD', {replaces: loan.id})];
        expect(balances(...all)).toEqual([]);
        expect(words(...all)[2]).toBe('forgiven_by_me 2 500 MAD');
    });
    it('a repayment found later lowers what was forgiven', () => {
        const all = [
            loan,
            forgive('3000 MAD', {date: '2026-12-10'}),
            received('500 MAD', {date: '2026-12-05'}),
        ];
        expect(balances(...all)).toEqual([]);
        expect(words(...all)[2]).toBe('forgiven_by_me 2 500 MAD');
    });
});

describe('dates and people', () => {
    it('case 15: an old entry added late takes its place, and the words follow', () => {
        const paid = received('200 EUR', {date: '2026-12-20'});
        expect(words(paid)).toEqual(['borrowed 200 EUR']);
        const late = gave('500 EUR', {date: '2026-10-12'});
        expect(words(paid, late)).toEqual(['lent 500 EUR', 'repayment_received 200 EUR']);
    });
    it('keeps people apart', () => {
        const all = ledger([gave('5 EUR'), received('5 EUR', {person: 'samir'})]).balances;
        expect(all.map((b) => `${b.person} ${say(b)}`)).toEqual([
            'youssef they owe 5 EUR',
            'samir I owe 5 EUR',
        ]);
    });
    it('case 16: doubtful moves only what is owed to me', () => {
        const all = [
            gave('3000 MAD', {person: 'samir'}),
            received('50 EUR', {person: 'samir'}),
            received('20 USD', {person: 'samir', kind: 'amanah'}),
            gave('7 USD', {person: 'samir', kind: 'amanah'}),
            gave('10 USD', {person: 'samir', kind: 'amanah', amount: money('30 GBP')}),
            gave('2000 MAD'),
            gave('300 EUR'),
        ];
        const t = totals(ledger(all).balances, new Set(['samir']));
        const shown = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map(plain)]));
        expect(shown).toEqual({
            iOwe: ['50 EUR'],
            iKeep: ['13 USD'],
            owedToMe: ['300 EUR', '2 000 MAD'],
            doubtful: ['3 000 MAD'],
            keptForMe: ['30 GBP'],
        });
    });
    it('adds the same currency over several people', () => {
        const t = totals(ledger([gave('1 EUR'), gave('2.50 EUR', {person: 'samir'})]).balances, new Set());
        expect(t.owedToMe.map(plain)).toEqual(['3.50 EUR']);
    });
});

describe('before saving', () => {
    it('case 20 and more: refuses bad amounts, dates and a number used twice', () => {
        const ok = gave('5 EUR');
        const amount = (m: Partial<Money>) => problemWith([], {...ok, amount: {...ok.amount, ...m}});
        for (const m of [
            {minor: 0},
            {minor: -5},
            {minor: 1.5},
            {minor: NaN},
            {decimals: 3},
            {currency: 'XXX'},
        ])
            expect(amount(m)).toBe('amount');
        for (const date of ['', '2026-02-30', '2026-13-01', '27/12/2026', '2026-1-1'])
            expect(problemWith([], {...ok, date})).toBe('date');
        const bad = received('5 MAD', {settles: {...money('5 EUR'), minor: 0}});
        expect(problemWith([ok], bad)).toBe('amount');
        expect(problemWith([ok], ok)).toBe('duplicate');
        expect(problemWith([], ok)).toBeNull();
    });
    it('reads an old entry saved with fewer decimals than today', () => {
        const old = gave('5 EUR', {amount: {minor: 5, currency: 'EUR', decimals: 0}});
        expect(balances(old, gave('0.50 EUR'))).toEqual(['they owe 5.50 EUR']);
    });
});

describe('thousands of random histories', () => {
    /** The same numbers on every run, so a failure can be repeated. */
    function random(seed: number) {
        let s = seed;
        return (n: number) => {
            s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
            return Math.floor((s / 0x80000000) * n);
        };
    }
    it('balances are the sum of the lines that count, whatever the order written', () => {
        for (let seed = 1; seed <= 3000; seed++) {
            const pick = random(seed);
            const all: Entry[] = [];
            /** Worked out apart from the library: every accepted entry without forgiving. */
            const sums = new Map<string, number>();
            const effect = (e: Movement, sign: 1 | -1) => {
                const m = e.settles ?? e.amount;
                const key = `${e.person} ${e.kind} ${m.currency}`;
                sums.set(key, (sums.get(key) ?? 0) + sign * (e.way === 'gave' ? m.minor : -m.minor));
            };
            let forgave = false;
            const gone = new Set<string>();
            for (let i = 0; i < 14; i++) {
                const cut = pick(8) === 0 ? all[pick(all.length || 1)] : undefined;
                if (cut?.type === 'movement' && canCorrect(all, cut, gone)) {
                    gone.add(cut.id);
                    effect(cut, -1);
                }
                if (cut?.type === 'forgiveness') gone.add(cut.id);
                const currency = ['EUR', 'MAD', 'JPY'][pick(3)]!;
                const person = ['a', 'b'][pick(2)]!;
                const date = `2026-12-${String(1 + pick(9)).padStart(2, '0')}`;
                const what = `${1 + pick(500)} ${currency}`;
                const old = pick(5) === 0 ? all[pick(all.length || 1)] : undefined;
                const other = currency === 'EUR' ? 'MAD' : 'EUR';
                const entry: Entry =
                    seed % 2 && pick(6) === 0
                        ? forgive(what, {person, date, by: pick(2) ? 'me' : 'them'})
                        : move(pick(2) ? 'gave' : 'received', what, {
                              person,
                              date,
                              kind: pick(4) ? 'debt' : 'amanah',
                              ...(old && {replaces: old.id}),
                              ...(pick(5) === 0 && {settles: money(`${1 + pick(50)} ${other}`)}),
                          });
                if (problemWith(all, entry, gone)) continue;
                all.push(entry);
                if (entry.type === 'forgiveness') forgave = true;
                else {
                    if (old?.type === 'movement') effect(old, -1);
                    effect(entry, 1);
                }
            }
            const result = ledger(all, gone);
            const found = new Map(
                result.balances.map((b) => [`${b.person} ${b.kind} ${b.currency}`, b.minor]),
            );
            const added = new Map<string, number>();
            for (const l of result.lines) {
                const kind = l.entry.type === 'movement' ? l.entry.kind : 'debt';
                const key = `${l.entry.person} ${kind} ${l.currency}`;
                added.set(key, (added.get(key) ?? 0) + l.change);
                const parts = l.parts.reduce((n, p) => n + p.money.minor, 0);
                // A struck line says what it was, and changes nothing.
                if (l.struck) expect(l.change).toBe(0);
                else expect(parts).toBe(Math.abs(l.change));
            }
            const open = (m: Map<string, number>) => new Map([...m].filter(([, n]) => n !== 0).sort());
            expect(open(added), `seed ${seed}`).toEqual(open(found));
            if (!forgave) expect(open(sums), `seed ${seed}`).toEqual(open(found));
        }
    });
    it('5 000 entries are quick to work out', () => {
        const pick = random(7);
        const all = Array.from({length: 5000}, () =>
            move(pick(2) ? 'gave' : 'received', `${1 + pick(900)} EUR`, {
                person: `p${pick(40)}`,
                date: `2026-0${1 + pick(9)}-1${pick(10)}`,
            }),
        );
        const start = performance.now();
        ledger(all);
        const ms = performance.now() - start;
        console.log(`5 000 entries: ${Math.round(ms)} ms`);
        expect(ms).toBeLessThan(500);
    });
});

describe('cancelling', () => {
    const cut = (all: Entry[], ...gone: Entry[]) => {
        const cancelled = new Set(gone.map((e) => e.id));
        const {balances, lines} = ledger(all, cancelled);
        return {
            cancelled,
            balances: balances.map(say),
            lines: lines.map((l) => [l.struck, l.cancelled, l.parts.map((p) => p.word).join()].join(' ')),
        };
    };
    it('a repayment written twice: the second no longer counts, and still says what it was', () => {
        const all = [gave('500 EUR'), received('200 EUR'), received('200 EUR')];
        const after = cut(all, all[2]!);
        expect(after.balances).toEqual(['they owe 300 EUR']);
        expect(after.lines).toEqual([
            'false false lent',
            'false false repayment_received',
            'true true repayment_received',
        ]);
        expect(ledger(all, after.cancelled).lines[2]!.change).toBe(0);
    });
    it('cannot be done twice, and a cancelled entry cannot be corrected', () => {
        const a = gave('100 EUR');
        const none = new Set<string>();
        const gone = new Set([a.id]);
        expect(canCorrect([a], a, none)).toBe(true);
        expect(canCorrect([a], a, gone)).toBe(false);
        const fix = gave('5 EUR', {replaces: a.id});
        expect(problemWith([a], fix, none)).toBeNull();
        expect(problemWith([a], fix, gone)).toBe('cannot_correct');
    });
    it('a corrected entry: cancelling the correction does not bring the first one back', () => {
        const a = gave('100 EUR');
        const b = gave('150 EUR', {replaces: a.id});
        expect(cut([a, b], b).balances).toEqual([]);
        expect(cut([a, b], b).lines).toEqual(['true false lent', 'true true lent']);
        expect(canCorrect([a, b], a, new Set())).toBe(false);
    });
    it('a damaged file that cancels an entry already corrected: the correction still counts', () => {
        const a = gave('100 EUR');
        const b = gave('150 EUR', {replaces: a.id});
        expect(cut([a, b], a).balances).toEqual(['they owe 150 EUR']);
    });
    it('a repayment before a forgiveness: what it paid is owed again, what was forgiven is not', () => {
        const all = [gave('500 EUR'), received('300 EUR'), forgive('200 EUR')];
        expect(cut(all).balances).toEqual([]);
        expect(cut(all, all[1]!).balances).toEqual(['they owe 300 EUR']);
    });
    it('the debt that was forgiven: nothing is left, and never the other way round', () => {
        const all = [gave('500 EUR'), forgive('200 EUR')];
        expect(cut(all, all[0]!).balances).toEqual([]);
    });
    it('a debt I forgave by mistake can be cancelled: the line stays, and the debt is back', () => {
        const all = [gave('500 EUR'), forgive('200 EUR')];
        expect(canCorrect(all, all[1]!, new Set())).toBe(false);
        const after = cut(all, all[1]!);
        expect(after.balances).toEqual(['they owe 500 EUR']);
        expect(after.lines[1]).toBe('true true forgiven_by_me');
        // The right amount can then be forgiven.
        const again = forgive('50 EUR');
        expect(problemWith(all, again, after.cancelled)).toBeNull();
        expect(ledger([...all, again], after.cancelled).balances.map(say)).toEqual(['they owe 450 EUR']);
    });
    it('forgiven by them is only my note of it: it can be cancelled, not corrected', () => {
        const all = [received('500 EUR'), forgive('200 EUR', {by: 'them'})];
        expect(canCorrect(all, all[1]!, new Set())).toBe(false);
        const after = cut(all, all[1]!);
        expect(after.balances).toEqual(['I owe 500 EUR']);
        expect(after.lines[1]).toBe('true true forgiven_by_them');
        // What was taken back can be forgiven again, all of it and no more.
        expect(problemWith(all, forgive('500 EUR', {by: 'them'}))).toBe('forgives_too_much');
        expect(problemWith(all, forgive('500 EUR', {by: 'them'}), after.cancelled)).toBeNull();
    });
    it('forgiving looks at what is owed without the cancelled entries', () => {
        const all = [gave('100 EUR'), gave('100 EUR')];
        const gone = new Set([all[1]!.id]);
        expect(problemWith(all, forgive('150 EUR'))).toBeNull();
        expect(problemWith(all, forgive('150 EUR'), gone)).toBe('forgives_too_much');
        expect(problemWith(all, forgive('100 EUR'), gone)).toBeNull();
    });
    it('forgiving with an old date looks at what is still owed today, without the cancelled entries', () => {
        const all = [
            gave('100 EUR', {date: '2026-12-01'}),
            received('50 EUR', {date: '2026-12-03'}),
            gave('100 EUR', {date: '2026-12-05'}),
        ];
        const early = forgive('100 EUR', {date: '2026-12-01'});
        expect(problemWith(all, early)).toBeNull();
        expect(problemWith(all, early, new Set([all[2]!.id]))).toBe('forgives_too_much');
    });
    it('paying in another currency looks at it too', () => {
        const all = [gave('100 EUR'), gave('100 EUR')];
        const pay = received('1500 MAD', {settles: money('150 EUR')});
        expect(problemWith(all, pay)).toBeNull();
        expect(problemWith(all, pay, new Set([all[1]!.id]))).toBe('settles_too_much');
    });
});
