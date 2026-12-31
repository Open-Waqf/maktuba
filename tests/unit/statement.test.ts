import {describe, expect, it} from 'vitest';
import {parseAmount} from '../../src/lib/money/amount';
import type {Forgiveness, Movement} from '../../src/lib/money/entry';
import {type Change, type Person, view} from '../../src/lib/record';
import {hasNotes, type StatementOptions, statement} from '../../src/lib/statement';

let n = 0;
const money = (text: string) => {
    const [amount = '', currency = ''] = text.split(' ');
    return parseAmount(amount, currency)!;
};
const move = (
    way: Movement['way'],
    amount: string,
    date: string,
    more: Partial<Movement> = {},
): Movement => ({
    type: 'movement',
    id: `e${n++}`,
    person: 'y',
    date,
    kind: 'debt',
    way,
    amount: money(amount),
    ...more,
});
const forgive = (by: Forgiveness['by'], amount: string, date: string): Forgiveness => ({
    type: 'forgiveness',
    id: `e${n++}`,
    person: 'y',
    date,
    by,
    amount: money(amount),
});
const youssef: Person = {type: 'person', id: 'y', name: 'Youssef'};
const raw = (changes: Change[], options: Partial<StatementOptions> = {}, who = youssef) =>
    statement(
        view([who, ...changes]),
        who,
        {locale: 'en', notes: false, agreed: false, ...options},
        '2026-12-27',
    );
const text = (...args: Parameters<typeof raw>) =>
    raw(...args)
        .replaceAll('\u00a0', ' ')
        .replace(/[\u2066-\u2069\u200f]/g, '');

describe('statement', () => {
    const agreed: Person = {
        ...youssef,
        agreed: {text: 'after the harvest.', by: '2027-06-30'},
        doubtful: true,
    };
    const both = [
        move('gave', '2000 MAD', '2026-10-03', {means: 'cash'}),
        move('gave', '500 EUR', '2026-10-12', {means: 'transfer', note: 'for the car'}),
        move('received', '1080 MAD', '2026-12-20', {settles: money('100 EUR')}),
    ];

    it('what they owe me, as approved', () => {
        expect(text(both, {agreed: true}, agreed)).toBe(`Statement with Youssef
27 December 2026

• 3 Oct 2026: I lent Youssef 2 000 MAD, cash
• 12 Oct 2026: I lent Youssef 500 EUR, transfer
• 20 Dec 2026: Youssef repaid me 1 080 MAD, for 100 EUR of the debt

Youssef still owes me:
• 2 000 MAD
• 400 EUR

Agreed: after the harvest. Due by 30 June 2027`);
    });

    it('the same in Arabic', () => {
        const يوسف: Person = {...agreed, name: 'يوسف', agreed: {text: 'بعد الحصاد', by: '2027-06-30'}};
        expect(text(both, {locale: 'ar', agreed: true}, يوسف)).toBe(`كشف حساب مع يوسف
27 ديسمبر 2026

• 3 أكتوبر 2026: أقرضتُ يوسف 2 000 MAD، نقدًا
• 12 أكتوبر 2026: أقرضتُ يوسف 500 EUR، تحويل بنكي
• 20 ديسمبر 2026: استلمتُ من يوسف 1 080 MAD مقابل 100 EUR من الدَّين

الباقي لي عند يوسف:
• 2 000 MAD
• 400 EUR

الاتفاق: بعد الحصاد. موعد السداد: 30 يونيو 2027`);
    });

    it('what I owe, and amanahs both ways in their own part', () => {
        const amanah = {kind: 'amanah'} as const;
        const all = [
            move('received', '500 EUR', '2026-05-03'),
            move('gave', '200 EUR', '2026-06-01'),
            forgive('them', '100 EUR', '2026-06-09'),
            move('gave', '30 MAD', '2026-06-10', {settles: money('3 EUR')}),
            move('received', '400 USD', '2026-11-05', amanah),
            move('gave', '150 USD', '2026-12-02', amanah),
            move('gave', '70 GBP', '2026-12-03', amanah),
            move('received', '20 GBP', '2026-12-04', amanah),
        ];
        expect(text(all)).toBe(`Statement with Youssef
27 December 2026

• 3 May 2026: I borrowed 500 EUR from Youssef
• 1 Jun 2026: I repaid Youssef 200 EUR
• 9 Jun 2026: Youssef forgave me 100 EUR
• 10 Jun 2026: I repaid Youssef 30 MAD, for 3 EUR of the debt

I still owe Youssef:
• 197 EUR

Amanahs
• 5 Nov 2026: Youssef left 400 USD with me
• 2 Dec 2026: I returned 150 USD to Youssef
• 3 Dec 2026: I left 70 GBP with Youssef
• 4 Dec 2026: Youssef returned 20 GBP to me

I am still keeping for Youssef:
• 250 USD

Youssef is still keeping for me:
• 50 GBP`);
        const arabic = text(all, {locale: 'ar'});
        for (const said of [
            'اقترضتُ من Youssef 500 EUR',
            'سدّدتُ إلى Youssef 200 EUR',
            'تنازل من Youssef عن 100 EUR',
            'سدّدتُ إلى Youssef 30 MAD مقابل 3 EUR من الدَّين',
            'الباقي عليّ لصالح Youssef:',
            'استلمتُ أمانة من Youssef: 400 USD',
            'رددتُ أمانة إلى Youssef: 150 USD',
            'أودعتُ أمانة لدى Youssef: 70 GBP',
            'استرددتُ أمانة من Youssef: 20 GBP',
            'أمانات Youssef الباقية عندي:',
            'أماناتي الباقية عند Youssef:',
        ])
            expect(arabic).toContain(said);
    });

    it('nothing left, and the notes only when asked', () => {
        const all = [
            move('gave', '300 EUR', '2026-10-03', {note: 'for the car', means: 'cash'}),
            move('received', '200 EUR', '2026-12-20'),
            forgive('me', '100 EUR', '2026-12-27'),
        ];
        expect(hasNotes(view([youssef, ...all]), 'y')).toBe(true);
        expect(text(all)).not.toContain('car');
        expect(text(all, {notes: true})).toBe(`Statement with Youssef
27 December 2026

• 3 Oct 2026: I lent Youssef 300 EUR, cash
  Note: for the car
• 20 Dec 2026: Youssef repaid me 200 EUR
• 27 Dec 2026: I forgave Youssef 100 EUR

Nothing remains`);
    });

    it('never holds what was corrected or cancelled, another person, or "doubtful"', () => {
        const wrong = move('gave', '999 EUR', '2026-10-01', {note: 'secret'});
        const fixed = move('gave', '100 EUR', '2026-10-01', {replaces: wrong.id});
        const twice = move('gave', '777 EUR', '2026-10-02', {note: 'twice'});
        const all: Change[] = [
            wrong,
            fixed,
            twice,
            {type: 'cancellation', id: 'c', cancels: twice.id},
            {type: 'person', id: 's', name: 'Samir'},
            move('gave', '555 EUR', '2026-10-03', {person: 's', note: 'samir'}),
        ];
        const said = text(all, {notes: true, agreed: true}, agreed);
        for (const hidden of ['999', '777', '555', 'secret', 'twice', 'amir', 'oubtful'])
            expect(said).not.toContain(hidden);
        expect(said).toContain('• 100 EUR');
        // Hidden lines have no note to offer either.
        expect(hasNotes(view([youssef, ...all]), 'y')).toBe(false);
    });

    it('a payment above the debt says both things that happened', () => {
        const all = [
            move('gave', '5 EUR', '2026-10-01'),
            move('received', '8 EUR', '2026-10-02', {note: 'n'}),
        ];
        expect(text(all, {notes: true})).toContain(`• 2 Oct 2026: Youssef repaid me 5 EUR
• 2 Oct 2026: I borrowed 3 EUR from Youssef
  Note: n

I still owe Youssef:
• 3 EUR`);
    });

    it('is plain text, with marks only where the writing changes direction', () => {
        const all = [move('gave', '1500 EUR', '2026-10-01')];
        expect(raw(all)).not.toMatch(/[\u2066-\u2069\u200f]/);
        const arabic: Person = {...youssef, name: 'يوسف'};
        expect(raw(all, {}, arabic)).toContain('I lent \u2068يوسف\u2069 1\u00a0500\u00a0EUR');
        const said = raw(all, {locale: 'ar'}, arabic);
        expect(said).toContain('أقرضتُ يوسف \u20661\u00a0500\u00a0EUR\u2069');
        expect(said).toContain('\n\u200f• \u2066');
        expect(raw(all, {locale: 'ar'})).toContain('أقرضتُ \u2068Youssef\u2069');
    });

    it('only a date was agreed', () => {
        const who: Person = {...youssef, agreed: {by: '2027-06-30'}};
        expect(text([move('gave', '5 EUR', '2026-10-01')], {agreed: true}, who)).toMatch(
            /\nAgreed: Due by 30 June 2027$/,
        );
    });
});
