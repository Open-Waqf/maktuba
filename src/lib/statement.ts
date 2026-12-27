// statement.ts: one person's history as plain text, for that person to read. The owner is the one
// speaking ("I lent Youssef..."), so no word changes with the other being a man or a woman.
//
// Only what counts is in it: never a cancelled or corrected entry, and never "doubtful".
import {dayFull, today} from './day';
import {type Locale, type MessageKey, tIn} from './i18n';
import {formatMoney, type Money} from './money/amount';
import type {Balance, Line, Word} from './money/ledger';
import {GROUPS, type Group, groupOf, type Person, type RecordView} from './record';

export interface StatementOptions {
    readonly locale: Locale;
    /** The notes of the entries. They may be private, so the owner chooses. */
    readonly notes: boolean;
    /** How it was agreed to come back. */
    readonly agreed: boolean;
}

const SAID: Record<Word, MessageKey> = {
    lent: 'statement.lent',
    borrowed: 'statement.borrowed',
    repayment: 'statement.repaid',
    repayment_received: 'statement.repaid_me',
    received_to_keep: 'statement.received_to_keep',
    returned: 'statement.returned',
    left_with_them: 'statement.left_with_them',
    got_back: 'statement.got_back',
    forgiven_by_me: 'statement.forgave',
    forgiven_by_them: 'statement.forgave_me',
};
const OPEN: Record<Group, MessageKey> = {
    iOwe: 'statement.i_owe',
    iKeep: 'statement.i_keep',
    owedToMe: 'statement.owes_me',
    keptForMe: 'statement.keeps_for_me',
};

const ARABIC = /\p{Script=Arabic}/u;
const LATIN = /\p{Script=Latin}/u;

/** What the person can be told. The lines the page would show as struck through are left out. */
export const statementLines = (record: RecordView, person: string): Line[] =>
    record.ledger.lines.filter((l) => l.entry.person === person && !l.struck);

export const hasNotes = (record: RecordView, person: string): boolean =>
    statementLines(record, person).some(({entry}) => entry.type === 'movement' && entry.note);

export function statement(
    record: RecordView,
    person: Person,
    {locale, notes, agreed}: StatementOptions,
    now = today(),
): string {
    const say = (key: MessageKey, vars: Record<string, string> = {}) => tIn(locale, key, vars);
    const other = locale === 'ar' ? LATIN : ARABIC;
    // Invisible marks only where the writing changes direction, so the text stays plain otherwise.
    const own = (text: string) => (other.test(text) ? `\u2068${text}\u2069` : text);
    const amount = (money: Money) =>
        locale === 'ar' ? `\u2066${formatMoney(money)}\u2069` : formatMoney(money);
    const comma = locale === 'ar' ? '، ' : ', ';
    const name = own(person.name);

    const bullets = ({entry, parts}: Line): string[] => {
        const day = dayFull(entry.date, locale, 'short');
        const paid = entry.type === 'movement' && entry.settles ? entry.settles : undefined;
        const said = paid
            ? [
                  say(
                      entry.type === 'movement' && entry.way === 'gave'
                          ? 'statement.repaid_in'
                          : 'statement.repaid_me_in',
                      {
                          name,
                          paid: amount(entry.amount),
                          amount: amount(paid),
                      },
                  ),
              ]
            : parts
                  .filter((p) => p.money.minor > 0)
                  .map((p) => say(SAID[p.word], {name, amount: amount(p.money)}));
        const means =
            entry.type === 'movement' && entry.means
                ? comma + say(entry.means === 'cash' ? 'entry.cash' : 'entry.transfer').toLowerCase()
                : '';
        const lines = said.map((what) => `• ${day}: ${what}${means}`);
        if (notes && lines.length && entry.type === 'movement' && entry.note)
            lines.push(`  ${say('statement.note', {note: own(entry.note)})}`);
        return lines;
    };

    const balances = record.ledger.balances.filter((b) => b.person === person.id);
    const left = (kind: Balance['kind']): string[] => {
        const found = GROUPS.flatMap((group) => {
            const mine = balances.filter((b) => b.kind === kind && groupOf(b) === group);
            if (!mine.length) return [];
            // A line that starts with an amount has no Arabic letter to give it its direction.
            const mark = locale === 'ar' ? '\u200f' : '';
            const amounts = mine.map((b) => `${mark}• ${amount({...b, minor: Math.abs(b.minor)})}`);
            return ['', say(OPEN[group], {name}), ...amounts];
        });
        return found.length ? found : ['', say('statement.nothing')];
    };

    const lines = statementLines(record, person.id);
    const keep = (l: Line) => l.entry.type === 'movement' && l.entry.kind === 'amanah';
    const debts = lines.filter((l) => !keep(l)).flatMap(bullets);
    const kept = lines.filter(keep).flatMap(bullets);

    const text = [say('statement.head', {name}), dayFull(now, locale, 'long')];
    if (debts.length) text.push('', ...debts, ...left('debt'));
    if (kept.length) text.push('', say('statement.amanahs'), ...kept, ...left('amanah'));
    if (agreed && person.agreed) {
        const by = person.agreed.by && say('agreed.by_day', {day: dayFull(person.agreed.by, locale, 'long')});
        const what = [person.agreed.text && own(person.agreed.text.replace(/[.\s]+$/, '')), by];
        text.push('', say('statement.agreed', {what: what.filter(Boolean).join('. ')}));
    }
    return text.join('\n');
}
