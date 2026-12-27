// record.ts: everything the owner wrote, as a list of changes that only grows.
import type {Cancellation, Entry} from './money/entry';
import {type Balance, type Cancelled, type Ledger, type Line, ledger} from './money/ledger';

export interface Person {
    readonly type: 'person';
    readonly id: string;
    readonly name: string;
}

/** One thing the owner did. A later change to the same person replaces the earlier one. */
export type Change = Person | Entry | Cancellation;

export interface RecordView {
    readonly people: ReadonlyMap<string, Person>;
    readonly entries: readonly Entry[];
    readonly cancelled: Cancelled;
    readonly ledger: Ledger;
    /** People by their last written entry, newest first. */
    readonly recent: readonly Person[];
}

export function view(changes: readonly Change[]): RecordView {
    const people = new Map<string, Person>();
    const entries: Entry[] = [];
    const cancelled = new Set<string>();
    for (const c of changes) {
        if (c.type === 'person') people.set(c.id, c);
        else if (c.type === 'cancellation') cancelled.add(c.cancels);
        else entries.push(c);
    }
    const last = new Map<string, number>();
    for (const [i, e] of entries.entries()) last.set(e.person, i);
    const recent = [...people.values()].sort((a, b) => (last.get(b.id) ?? -1) - (last.get(a.id) ?? -1));
    return {people, entries, cancelled, ledger: ledger(entries, cancelled), recent};
}

/** The four groups of the home screen, in the order they are shown: duties first. */
export const GROUPS = ['iOwe', 'iKeep', 'owedToMe', 'keptForMe'] as const;
export type Group = (typeof GROUPS)[number];

export const groupOf = (b: Balance): Group =>
    b.kind === 'debt' ? (b.minor < 0 ? 'iOwe' : 'owedToMe') : b.minor < 0 ? 'iKeep' : 'keptForMe';

export interface Row {
    readonly person: Person;
    readonly balances: readonly Balance[];
    /** The day of the latest entry behind these balances. */
    readonly date: string;
}

/** The lines of one group: one per person, the person with the newest entry first. */
export function rowsOf(record: RecordView, group: Group): Row[] {
    const kind = group === 'iOwe' || group === 'owedToMe' ? 'debt' : 'amanah';
    const mine = new Map<string, Balance[]>();
    for (const b of record.ledger.balances)
        if (groupOf(b) === group) mine.set(b.person, [...(mine.get(b.person) ?? []), b]);
    const dates = new Map<string, string>();
    for (const {entry, struck, currency} of record.ledger.lines) {
        const same = (entry.type === 'movement' ? entry.kind : 'debt') === kind;
        if (same && !struck && mine.get(entry.person)?.some((b) => b.currency === currency))
            dates.set(entry.person, entry.date);
    }
    const rows: Row[] = [];
    for (const person of record.recent) {
        const balances = mine.get(person.id);
        if (balances) rows.push({person, balances, date: dates.get(person.id) ?? ''});
    }
    return rows;
}

/** Everyone with nothing open, the newest entry first, with the day of their last line. */
export function settledOf(record: RecordView): Row[] {
    const open = new Set(record.ledger.balances.map((b) => b.person));
    const dates = new Map(record.ledger.lines.map((l) => [l.entry.person, l.entry.date]));
    return record.recent
        .filter((p) => !open.has(p.id))
        .map((person) => ({person, balances: [], date: dates.get(person.id) ?? ''}));
}

/** One person's lines by month ("2026-12"), the newest first. */
export function historyOf(record: RecordView, person: string): Array<{month: string; lines: Line[]}> {
    const months: Array<{month: string; lines: Line[]}> = [];
    for (const line of record.ledger.lines) {
        if (line.entry.person !== person) continue;
        const month = line.entry.date.slice(0, 7);
        if (months[0]?.month !== month) months.unshift({month, lines: []});
        months[0]?.lines.unshift(line);
    }
    return months;
}

/** Currencies already used, the most recent first. */
export function currenciesUsed(entries: readonly Entry[]): string[] {
    const found = new Set<string>();
    for (const e of [...entries].reverse()) found.add(e.amount.currency);
    return [...found];
}
