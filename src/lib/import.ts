// import.ts: old records, as lines of text, turned into entries. Nothing here writes: the screen shows
// what was read, and the owner decides.
import {latinDigits, type Money, parseAmount} from './money/amount';
import {decimalsOf} from './money/currencies';
import type {Kind, Movement, Way} from './money/entry';
import type {Change, Person, RecordView} from './record';
import {cleanName, fold} from './search';

/** The first line of a text meant for Maktuba, and the columns that follow it. */
export const IMPORT_HEAD = 'maktuba-import-1';
export const IMPORT_COLUMNS = 'name;date;way;kind;amount;currency;note';
export const IMPORT_EXAMPLE = 'Karim;2024-03-12;gave;debt;1200;MAD;for his car';

/**
 * What the owner gives to an AI app with the old records. In English in every language of the app:
 * the keywords of the format must come back as they are.
 */
export const IMPORT_REQUEST = `I want to move my old records of debts and of things kept in trust into the app Maktuba.
Read what I give you and answer with ONE code block only, in exactly this format:

${IMPORT_HEAD}
${IMPORT_COLUMNS}

One line per entry, in the order it happened.
- name: the other person.
- date: YYYY-MM-DD.
- way: "gave" if I gave, "received" if I received.
- kind: "debt", or "amanah" for something kept in trust.
- amount: digits only, with a dot for decimals. No comma, no space, no other sign.
- currency: three letters, like MAD, EUR, USD.
- note: optional, short, without a semicolon.

Do not guess. If a line is unclear or a date is missing, leave it out of the code block, list it after the block, and ask me.`;

const NOTE_MAX = 500;
/** More lines than this is not a person's notebook, and the screen would not show them well. */
export const IMPORT_MAX = 5000;

export type LineProblem =
    | 'columns'
    | 'name'
    | 'date'
    | 'way'
    | 'kind'
    | 'currency'
    | 'amount'
    /** Two people in the record have this name: the line does not say which one. */
    | 'namesake';

export interface ReadLine {
    /** The line's number in the pasted text, from 1. */
    readonly line: number;
    /** The line as it was pasted. */
    readonly text: string;
    readonly name: string;
    readonly date: string;
    readonly way: Way;
    readonly kind: Kind;
    readonly amount: Money;
    readonly note: string;
}

export interface BadLine {
    readonly line: number;
    /** The line as it was pasted. */
    readonly text: string;
    readonly problem: LineProblem;
}

export interface ReadText {
    readonly good: readonly ReadLine[];
    readonly bad: readonly BadLine[];
}

/** One line cut into its fields. A field in "quotes" may hold the separator; "" inside is one quote. */
function fields(line: string, by: string): string[] {
    const out: string[] = [];
    let now = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (quoted) {
            if (c === '"' && line[i + 1] === '"') {
                now += '"';
                i++;
            } else if (c === '"') quoted = false;
            else now += c;
        } else if (c === '"' && !now.trim()) quoted = true;
        else if (c === by) {
            out.push(now.trim());
            now = '';
        } else now += c;
    }
    out.push(now.trim());
    return out;
}

/**
 * A name or a note as it will be kept: without the signs nobody sees (controls, direction marks,
 * zero-width spaces). With them, a name could look like one in the record and still be another person,
 * or turn the rest of a line around. The two joiners that Arabic and Persian writing needs stay.
 */
const visible = (text: string): string => text.replace(/(?![\u200c\u200d])[\p{Cc}\p{Cf}]/gu, '');

/**
 * An amount as the format asks for it: digits, and a dot before the decimals. A comma is never read:
 * "1,200" is one thousand two hundred for some and one and a fifth for others, and with a currency of
 * three decimals the amount typed by hand would be taken a thousand times too small.
 */
const plainAmount = (typed: string): boolean => /^\d+(\.\d+)?$/.test(latinDigits(typed));

function realDay(date: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const d = new Date(`${date}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(date);
}

/**
 * Reads a pasted text. Null when it is not meant for Maktuba (its first line is missing) or is too
 * long. `today` is the last day an entry may have: nothing is recorded ahead of time.
 */
export function readImport(text: string, today: string): ReadText | null {
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    const start = lines.findIndex((l) => l.toLowerCase() === IMPORT_HEAD);
    if (start < 0) return null;
    const good: ReadLine[] = [];
    const bad: BadLine[] = [];
    let by = ';';
    let seen = 0;
    for (let i = start + 1; i < lines.length; i++) {
        const raw = lines[i] ?? '';
        // The end of the code block of an AI app: what follows is its talk, not entries.
        if (raw.startsWith('```')) break;
        if (!raw) continue;
        if (!seen++) {
            // The line of column names says which sign cuts the columns: a sheet may use commas or tabs.
            const names = /^name\s*([;,\t])\s*date\b/i.exec(raw);
            if (names) {
                by = names[1] ?? ';';
                continue;
            }
        }
        if (good.length + bad.length >= IMPORT_MAX) return null;
        const line = i + 1;
        const no = (problem: LineProblem) => bad.push({line, text: raw.slice(0, 200), problem});
        const [first = '', date = '', way = '', kind = '', amount = '', currency = '', ...rest] = fields(
            raw,
            by,
        );
        const name = visible(first);
        if (!kind || !amount || !currency) no('columns');
        else if (!cleanName(name)) no('name');
        else if (!realDay(date) || date > today || date < '1900-01-01') no('date');
        else if (way.toLowerCase() !== 'gave' && way.toLowerCase() !== 'received') no('way');
        else if (kind.toLowerCase() !== 'debt' && kind.toLowerCase() !== 'amanah') no('kind');
        else if (decimalsOf(currency.toUpperCase()) === null) no('currency');
        else {
            const money = plainAmount(amount)
                ? parseAmount(latinDigits(amount), currency.toUpperCase())
                : null;
            if (!money) no('amount');
            else
                good.push({
                    line,
                    text: raw.slice(0, 200),
                    name: cleanName(name),
                    date,
                    way: way.toLowerCase() as Way,
                    kind: kind.toLowerCase() as Kind,
                    amount: money,
                    note: visible(rest.join(`${by} `))
                        .trim()
                        .slice(0, NOTE_MAX),
                });
        }
    }
    return {good, bad};
}

async function idOf(text: string): Promise<string> {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `import-${hex}`;
}

export interface ImportPlan {
    /** What would be written: the new people, then the entries, in the order of the text. */
    readonly changes: readonly Change[];
    /** The lines that would become entries. */
    readonly lines: readonly ReadLine[];
    /** How many people these entries are with, known or new. */
    readonly people: number;
    /** How many lines are already in the record, from an earlier import of the same text. */
    readonly known: number;
    /** Lines left out because two people in the record have their name. */
    readonly bad: readonly BadLine[];
}

/**
 * The changes these lines would make. A name already in the record is that person. Each line's id
 * is worked out from what it says, so the same text brought in twice adds nothing, and an entry that
 * was imported and then cancelled does not come back.
 */
export async function planImport(record: RecordView, lines: readonly ReadLine[]): Promise<ImportPlan> {
    const byName = new Map<string, Person>();
    // A name that two people in the record share does not say which of them: such a line is left out,
    // never given to the first one found.
    const shared = new Set<string>();
    for (const p of record.people.values()) {
        if (byName.has(fold(p.name))) shared.add(fold(p.name));
        else byName.set(fold(p.name), p);
    }
    const bad: BadLine[] = [];
    const written = new Set(record.entries.map((e) => e.id));
    const times = new Map<string, number>();
    const added: Person[] = [];
    const entries: Movement[] = [];
    const kept: ReadLine[] = [];
    const withWhom = new Set<string>();
    let known = 0;
    for (const l of lines) {
        if (shared.has(fold(l.name))) {
            bad.push({line: l.line, text: l.text, problem: 'namesake'});
            continue;
        }
        const {minor, decimals, currency} = l.amount;
        const what = [fold(l.name), l.date, l.way, l.kind, minor, decimals, currency, l.note].join('|');
        const nth = times.get(what) ?? 0;
        times.set(what, nth + 1);
        const id = await idOf(`${what}|${nth}`);
        if (written.has(id)) {
            known++;
            continue;
        }
        let person = byName.get(fold(l.name));
        if (!person) {
            person = {type: 'person', id: crypto.randomUUID(), name: l.name};
            byName.set(fold(l.name), person);
            added.push(person);
        }
        withWhom.add(person.id);
        kept.push(l);
        entries.push({
            type: 'movement',
            id,
            person: person.id,
            date: l.date,
            way: l.way,
            kind: l.kind,
            amount: l.amount,
            ...(l.note ? {note: l.note} : {}),
        });
    }
    return {changes: [...added, ...entries], lines: kept, people: withWhom.size, known, bad};
}
