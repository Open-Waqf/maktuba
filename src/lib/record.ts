// record.ts: everything the owner wrote, as a list of changes that only grows.
import {monthKey} from './day';
import {latinDigits} from './money/amount';
import type {Cancellation, Entry, Movement, Way} from './money/entry';
import {
    type Balance,
    type Cancelled,
    type Ledger,
    type Line,
    ledger,
    type Totals,
    totals,
} from './money/ledger';
import {fold} from './search';

/** A person as last written: every change carries all of it, and replaces the one before. */
export interface Person {
    readonly type: 'person';
    readonly id: string;
    readonly name: string;
    /** "neighbour", "my aunt" */
    readonly about?: string;
    /** As typed. `dialable` makes the number to dial. */
    readonly phone?: string;
    /** How the two agreed it comes back. Only to read: the app never reminds. */
    readonly agreed?: {readonly text?: string; readonly by?: string};
    /** What this person owes me may never come back. Goes off when nothing is owed any more. */
    readonly doubtful?: true;
}

/** The owner's name, for the page that is signed. A later one replaces it. */
export interface Owner {
    readonly type: 'owner';
    readonly name: string;
}

/** The page was printed or saved as PDF. */
export interface Exported {
    readonly type: 'export';
    /** The day written on the page. */
    readonly date: string;
    /** How many changes the record had when the page was made. More may have come while it printed. */
    readonly covers: number;
}

/** The four parts of what the family must find, in the order they are shown. */
export const PARTS = ['call', 'papers', 'money', 'dues'] as const;
export type Part = (typeof PARTS)[number];

/**
 * One line of what the family must find: a person to call, or a note. Like a person, every change
 * carries all of it and replaces the one before. Nothing in it is ever counted.
 */
export interface Note {
    readonly type: 'note';
    readonly id: string;
    readonly part: Part;
    /** The name of the person to call, or the title of the note. */
    readonly title: string;
    /** Who this person is, or the details of the note. */
    readonly text?: string;
    /** Only for a person to call. As typed. */
    readonly phone?: string;
    /** The owner took it off the page. It stays in the record's history. */
    readonly gone?: true;
}

/** One thing the owner did. A later change to the same person or note replaces the earlier one. */
export type Change = Person | Entry | Cancellation | Owner | Exported | Note;

/**
 * Whether a text holds what must never be written here: a long run of digits, such as a full card
 * or account number. Single spaces and dashes inside the run do not hide it.
 */
export const holdsSecret = (text: string): boolean => /(?:\d[ -]?){12,}/.test(latinDigits(text));

export interface RecordView {
    readonly people: ReadonlyMap<string, Person>;
    readonly entries: readonly Entry[];
    readonly cancelled: Cancelled;
    readonly ledger: Ledger;
    /** People by their last written entry, newest first. */
    readonly recent: readonly Person[];
    /** The owner's name, "" until it is typed. */
    readonly owner: string;
    /** How many changes are written, of any type. */
    readonly written: number;
    /** The last page exported, and what the owner changed since. */
    readonly exported: {readonly date: string; readonly since: number} | null;
    /** What the family must find, part by part, in the order it was written. */
    readonly family: Readonly<Record<Part, readonly Note[]>>;
    /** Whether anything is written for the family. */
    readonly forFamily: boolean;
}

export function view(changes: readonly Change[]): RecordView {
    const people = new Map<string, Person>();
    const entries: Entry[] = [];
    const cancelled = new Set<string>();
    const notes = new Map<string, Note>();
    let owner = '';
    let last: Exported | null = null;
    for (const c of changes) {
        if (c.type === 'person') people.set(c.id, c);
        else if (c.type === 'cancellation') cancelled.add(c.cancels);
        else if (c.type === 'owner') owner = c.name;
        else if (c.type === 'note') notes.set(c.id, c);
        // A slow printer can finish an older page after a newer one.
        else if (c.type === 'export') last = last && last.covers > c.covers ? last : c;
        else entries.push(c);
    }
    const newest = new Map<string, number>();
    for (const [i, e] of entries.entries()) newest.set(e.person, i);
    const kept = [...notes.values()].filter((n) => !n.gone);
    const family = Object.fromEntries(PARTS.map((p) => [p, kept.filter((n) => n.part === p)])) as Record<
        Part,
        Note[]
    >;
    const recent = [...people.values()].sort((a, b) => (newest.get(b.id) ?? -1) - (newest.get(a.id) ?? -1));
    return {
        people,
        entries,
        cancelled,
        ledger: ledger(entries, cancelled),
        recent,
        owner,
        written: changes.length,
        exported: last && {date: last.date, since: changesSince(changes, last.covers)},
        family,
        forFamily: kept.length > 0,
    };
}

/**
 * What the owner did after the first `covers` changes. A person made for a new entry is part of that
 * entry, and "doubtful" going off by itself is nobody's doing: neither counts.
 */
function changesSince(changes: readonly Change[], covers: number): number {
    const known = new Map<string, Person>();
    let count = 0;
    for (const [i, c] of changes.entries()) {
        const before = c.type === 'person' ? known.get(c.id) : undefined;
        if (c.type === 'person') known.set(c.id, c);
        if (i < covers || c.type === 'export') continue;
        if (c.type === 'person' && (!before || wentOff(changes.slice(0, i), before, c))) continue;
        count++;
    }
    return count;
}

const wentOff = (written: readonly Change[], before: Person, after: Person): boolean =>
    !!before.doubtful && !after.doubtful && !owesMe(view(written), after.id);

export const owesMe = (record: RecordView, person: string): boolean =>
    record.ledger.balances.some((b) => b.person === person && groupOf(b) === 'owedToMe');

/**
 * The changes to write, with "doubtful" taken off everyone who will owe nothing after them.
 * Otherwise a debt made next year would start as doubtful.
 */
export function settleDoubts(written: readonly Change[], added: readonly Change[]): readonly Change[] {
    const after = view([...written, ...added]);
    const over = [...after.people.values()].filter((p) => p.doubtful && !owesMe(after, p.id));
    return [...added, ...over.map(({doubtful: _, ...person}): Person => person)];
}

/** People who share their name with someone else, so a list has to say which one it is. */
export function namesakes(people: Iterable<Person>): ReadonlySet<string> {
    const byName = new Map<string, string[]>();
    for (const {id, name} of people) byName.set(fold(name), [...(byName.get(fold(name)) ?? []), id]);
    return new Set([...byName.values()].filter((ids) => ids.length > 1).flat());
}

/** The number to dial, or "" when there is none. No * or #: those give orders to the network. */
export const dialable = (phone = ''): string => {
    const digits = latinDigits(phone).replace(/\D/g, '');
    return digits && (/^\s*\+/.test(phone) ? `+${digits}` : digits);
};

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

/** One person's lines by month ("2026-12", or the Hijri month when dates are shown in Hijri), the newest first. */
export function historyOf(record: RecordView, person: string): Array<{month: string; lines: Line[]}> {
    const months: Array<{month: string; lines: Line[]}> = [];
    for (const line of record.ledger.lines) {
        if (line.entry.person !== person) continue;
        const month = monthKey(line.entry.date);
        if (months[0]?.month !== month) months.unshift({month, lines: []});
        months[0]?.lines.unshift(line);
    }
    return months;
}

/** The latest entry with this person that still counts, to write the same again. */
export function lastWith(record: RecordView, person: string): Movement | null {
    const {lines} = record.ledger;
    for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (line && !line.struck && line.entry.type === 'movement' && line.entry.person === person)
            return line.entry;
    }
    return null;
}

/**
 * The debts with this person that money going this way pays back. When an entry is being corrected,
 * they are counted without it, and the debt it paid stays in the list even if nothing is left of it.
 */
export function debtsPaidBy(record: RecordView, person: string, way: Way, old?: Movement | null): Balance[] {
    const {balances} = old ? ledger(record.entries, new Set([...record.cancelled, old.id])) : record.ledger;
    const found = balances.filter(
        (b) => b.person === person && b.kind === 'debt' && b.minor > 0 === (way === 'received'),
    );
    const paid = old?.person === person && old.way === way ? old.settles : undefined;
    if (paid && !found.some((b) => b.currency === paid.currency))
        found.push({person, kind: 'debt', currency: paid.currency, decimals: paid.decimals, minor: 0});
    return found;
}

/** Every open balance, one sum per currency in each group. "Doubtful" is apart. */
export function totalsOf(record: RecordView): Totals {
    const doubtful = [...record.people.values()].filter((p) => p.doubtful).map((p) => p.id);
    return totals(record.ledger.balances, new Set(doubtful));
}

/** Currencies already used, the most recent first. */
export function currenciesUsed(entries: readonly Entry[]): string[] {
    const found = new Set<string>();
    for (const e of [...entries].reverse()) found.add(e.amount.currency);
    return [...found];
}
