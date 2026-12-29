// ledger.ts: the balances and the history, always worked out from the entries, never stored.
//
// Rules (tests/unit/money/ledger.test.ts has a case for each):
// - One balance per person, per kind (debt or amanah), per currency. Never merged, never converted.
// - Above zero: they owe me, or they keep something of mine. Below zero: I owe, or I keep.
// - Entries count in the order of their dates, then in the order they were written. A
//   correction takes the place of the entry it replaces.
// - What a line is called (lent, repayment...) comes from the balance just before it.
// - Forgiving takes away at most what is owed at that moment. If the loan is corrected to less
//   later, the forgiven debt stays at zero and never turns into a debt the other way.
import {add, MAX_MINOR, type Money, withDecimals} from './amount';
import {decimalsOf} from './currencies';
import type {Entry, Kind, Movement} from './entry';

export type Word =
    | 'lent'
    | 'borrowed'
    | 'repayment' // I paid back
    | 'repayment_received'
    | 'received_to_keep'
    | 'returned' // I gave back what I kept
    | 'left_with_them'
    | 'got_back'
    | 'forgiven_by_me'
    | 'forgiven_by_them';

export interface Line {
    readonly entry: Entry;
    /** Corrected or cancelled: shown struck through, counts for nothing. */
    readonly struck: boolean;
    readonly cancelled: boolean;
    /** What the line did to the balance (signed), in `currency`. */
    readonly change: number;
    readonly currency: string;
    readonly decimals: number;
    /** What happened, in words. Two when a payment was more than the debt.
     *  A struck line says what it would have been. */
    readonly parts: ReadonlyArray<{readonly word: Word; readonly money: Money}>;
}

export interface Balance {
    readonly person: string;
    readonly kind: Kind;
    readonly currency: string;
    readonly decimals: number;
    /** Above zero: they owe me (or keep for me). Below zero: I owe (or keep). Never zero. */
    readonly minor: number;
}

export interface Ledger {
    /** Every entry, oldest first. */
    readonly lines: readonly Line[];
    /** Every balance that is not zero. */
    readonly balances: readonly Balance[];
}

/** The ids of the entries that were cancelled. */
export type Cancelled = ReadonlySet<string>;
const NONE: Cancelled = new Set();
/** A debt I forgave. It can never be taken back. */
export const isFinal = (e: Entry): boolean => e.type === 'forgiveness' && e.by === 'me';
/** Not for what is final, so a damaged file cannot take it back either. */
const isCancelled = (e: Entry, cancelled: Cancelled) => !isFinal(e) && cancelled.has(e.id);

/** The part of an entry that changes the balance. */
export const counted = (e: Entry): Money => (e.type === 'movement' ? (e.settles ?? e.amount) : e.amount);
const kindOf = (e: Entry): Kind => (e.type === 'movement' ? e.kind : 'debt');

/**
 * Which entry stands for each line of history. Corrections of one entry form a family; the
 * last one written counts, even if a damaged or merged file holds two for the same entry.
 */
function families(entries: readonly Entry[], cancelled: Cancelled) {
    const byId = new Map(entries.map((e) => [e.id, e]));
    const root = new Map<string, string>();
    const place = new Map<string, number>();
    const last = new Map<string, string>();
    entries.forEach((e, i) => {
        const old = e.type === 'movement' && e.replaces ? byId.get(e.replaces) : undefined;
        // Only an entry written before can be replaced, and forgiving never.
        const r = old?.type === 'movement' ? (root.get(old.id) ?? e.id) : e.id;
        root.set(e.id, r);
        if (!place.has(r)) place.set(r, i);
        last.set(r, e.id);
    });
    const rootOf = (e: Entry) => root.get(e.id) ?? e.id;
    return {
        struck: (e: Entry) => last.get(rootOf(e)) !== e.id || isCancelled(e, cancelled),
        place: (e: Entry) => place.get(rootOf(e)) ?? 0,
    };
}

/** Money newly kept, by me or for me, and not a return. */
export const isOpening = (word: Word): boolean => word === 'received_to_keep' || word === 'left_with_them';

/** Splits a change into what it settles first, then what is new. */
function wordsFor(e: Movement, before: number, change: number): Array<[Word, number]> {
    const size = Math.abs(change);
    const settled = Math.min(size, Math.max(0, change > 0 ? -before : before));
    const [closing, opening]: [Word, Word] =
        e.kind === 'debt'
            ? e.way === 'gave'
                ? ['repayment', 'lent']
                : ['repayment_received', 'borrowed']
            : e.way === 'gave'
              ? ['returned', 'left_with_them']
              : ['got_back', 'received_to_keep'];
    const parts: Array<[Word, number]> = [
        [closing, settled],
        [opening, size - settled],
    ];
    return parts.filter(([, n]) => n > 0);
}

export function ledger(entries: readonly Entry[], cancelled: Cancelled = NONE): Ledger {
    const family = families(entries, cancelled);
    // Every line of one currency uses the same number of decimals, the largest one seen.
    const decimals = new Map<string, number>();
    for (const e of entries) {
        const m = counted(e);
        decimals.set(m.currency, Math.max(m.decimals, decimals.get(m.currency) ?? 0));
    }
    const written = new Map(entries.map((e, i) => [e, i]));
    const ordered = [...entries].sort(
        (a, b) =>
            (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) ||
            family.place(a) - family.place(b) ||
            (written.get(a) ?? 0) - (written.get(b) ?? 0),
    );

    const balances = new Map<string, Balance>();
    const lines = ordered.map((entry): Line => {
        const raw = counted(entry);
        const {currency} = raw;
        const money = withDecimals(raw, decimals.get(currency) ?? raw.decimals);
        const struck = family.struck(entry);

        const kind = kindOf(entry);
        const key = JSON.stringify([entry.person, kind, currency]);
        const before = balances.get(key)?.minor ?? 0;
        let change: number;
        let words: Array<[Word, number]>;
        if (entry.type === 'movement') {
            change = entry.way === 'gave' ? money.minor : -money.minor;
            words = wordsFor(entry, before, change);
        } else {
            const mine = entry.by === 'me';
            const size = Math.min(money.minor, Math.max(0, mine ? before : -before));
            change = mine ? 0 - size : size;
            words = [[mine ? 'forgiven_by_me' : 'forgiven_by_them', size]];
        }
        if (!struck) {
            const minor = add(before, change);
            balances.set(key, {person: entry.person, kind, currency, decimals: money.decimals, minor});
        }
        const parts = words.map(([word, n]) => ({
            word,
            money: {minor: n, currency, decimals: money.decimals},
        }));
        return {
            entry,
            struck,
            cancelled: isCancelled(entry, cancelled),
            change: struck ? 0 : change,
            currency,
            decimals: money.decimals,
            parts,
        };
    });
    return {lines, balances: [...balances.values()].filter((b) => b.minor !== 0)};
}

export interface Totals {
    readonly iOwe: readonly Money[];
    readonly iKeep: readonly Money[];
    readonly owedToMe: readonly Money[];
    /** Owed to me by people marked "doubtful". Never part of `owedToMe`. */
    readonly doubtful: readonly Money[];
    readonly keptForMe: readonly Money[];
}

/** One line per currency in each group, in alphabetical order. Nothing is converted. */
export function totals(balances: readonly Balance[], doubtfulPeople: ReadonlySet<string>): Totals {
    const sum = (wanted: (b: Balance) => boolean): Money[] => {
        const found = new Map<string, Money>();
        for (const b of balances) {
            if (!wanted(b)) continue;
            const minor = add(found.get(b.currency)?.minor ?? 0, Math.abs(b.minor));
            found.set(b.currency, {minor, currency: b.currency, decimals: b.decimals});
        }
        return [...found.values()].sort((a, b) => (a.currency < b.currency ? -1 : 1));
    };
    const owed = (b: Balance) => b.kind === 'debt' && b.minor > 0;
    return {
        iOwe: sum((b) => b.kind === 'debt' && b.minor < 0),
        iKeep: sum((b) => b.kind === 'amanah' && b.minor < 0),
        owedToMe: sum((b) => owed(b) && !doubtfulPeople.has(b.person)),
        doubtful: sum((b) => owed(b) && doubtfulPeople.has(b.person)),
        keptForMe: sum((b) => b.kind === 'amanah' && b.minor > 0),
    };
}

export type Problem =
    | 'amount'
    | 'date'
    | 'duplicate'
    | 'cannot_correct'
    | 'settles_wrongly' // only a debt, and only in another currency
    | 'settles_too_much'
    | 'forgives_too_much';

function goodMoney({minor, currency, decimals}: Money): boolean {
    return (
        Number.isSafeInteger(minor) && minor > 0 && minor <= MAX_MINOR && decimals === decimalsOf(currency)
    );
}

function goodDate(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const d = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(date);
}

/** Only a movement that still counts can be corrected. */
export const canCorrect = (entries: readonly Entry[], entry: Entry, cancelled: Cancelled): boolean =>
    entry.type === 'movement' && !families(entries, cancelled).struck(entry);

/** Why this new entry cannot be written, or null when it can. Asked before every save. */
export function problemWith(
    entries: readonly Entry[],
    entry: Entry,
    cancelled: Cancelled = NONE,
): Problem | null {
    if (!goodMoney(entry.amount)) return 'amount';
    if (!goodDate(entry.date)) return 'date';
    if (entries.some((e) => e.id === entry.id)) return 'duplicate';

    if (entry.type === 'movement') {
        if (entry.replaces !== undefined) {
            const old = entries.find((e) => e.id === entry.replaces);
            if (!old || !canCorrect(entries, old, cancelled)) return 'cannot_correct';
        }
        const {settles} = entry;
        if (!settles) return null;
        if (!goodMoney(settles)) return 'amount';
        if (entry.kind !== 'debt' || settles.currency === entry.amount.currency) return 'settles_wrongly';
        // More than one part means it went past the debt; an opening word means there was none.
        const line = ledger([...entries, entry], cancelled).lines.find((l) => l.entry === entry);
        const word = entry.way === 'gave' ? 'repayment' : 'repayment_received';
        return line?.parts.length === 1 && line.parts[0]?.word === word ? null : 'settles_too_much';
    }

    // It must be owed on that day, and still be owed now (an old date could be before a repayment).
    const sign = entry.by === 'me' ? 1 : -1;
    const {currency} = entry.amount;
    const now = ledger(entries, cancelled).balances.find(
        (b) => b.person === entry.person && b.kind === 'debt' && b.currency === currency,
    );
    const then = ledger([...entries, entry], cancelled).lines.find((l) => l.entry === entry);
    if (!now || !then) return 'forgives_too_much';
    const asked = withDecimals(entry.amount, then.decimals).minor;
    return now.minor * sign >= asked && Math.abs(then.change) === asked ? null : 'forgives_too_much';
}
