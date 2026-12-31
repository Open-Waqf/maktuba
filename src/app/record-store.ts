// record-store.ts: reads and writes the record file (src/lib/record-file.ts), and keeps its key.
//
// The app says "saved" only when Android has put the new file on the disk in place of the old one.
// A file that is not whole, or that this phone has no key for, is never written over.
//
// The key, on the phone (files/local.json, never in a backup):
//   - locked by the phone's secure hardware, which opens it only after the fingerprint or the screen
//     lock (native.ts, `vault`);
//   - and, until the owner has checked the printed key, also as it is. Removing the screen lock
//     destroys what the hardware keeps: without that spare and without a printed key, the record
//     would be lost for good. The spare goes at the first opening after the key was checked;
//   - on a phone with no screen lock, only as it is. The app says so.
//
// Only a test build saves for now, with invented data.
import {dayOf, today} from '../lib/day';
import {secretOf} from '../lib/key';
import type {Change} from '../lib/record';
import {
    decode,
    encode,
    fromBase64,
    type Head,
    keyFor,
    makeSecret,
    type Opened,
    type Problem,
    peek,
    seal,
    toBase64,
} from '../lib/record-file';
import {about, type CopyState, copies, disk, type Found, type Locked, pickRecord, vault} from './native';

/** What only this phone knows: who it is, which record is its own, and the key. */
interface Local {
    readonly phone: string;
    readonly record: string;
    /** The key as it is. */
    readonly secret?: string;
    /** The key locked by the phone. */
    readonly locked?: Locked;
    /** The day the owner proved to have the printed key. */
    readonly checked?: string;
    /** The record came from a copy or a backup: it was not started on this phone. */
    readonly restored?: true;
    /** A restore wrote this key and has not written its record yet. Without the record, it counts for nothing. */
    readonly restoring?: true;
}

/** What is wrong with the record on this phone, for the owner to know. */
export interface Health {
    readonly problem: Problem | null;
    /** How many changes could not be read. */
    readonly unread: number;
}

/**
 * "locked": the phone must see the fingerprint or the screen lock first.
 * "lost": the phone can no longer open the key. Only the printed key can.
 */
export type Gate = 'open' | 'locked' | 'lost';

/** What the screens show about the key. */
export interface KeyStatus {
    readonly made: boolean;
    readonly checked: string | null;
    /** The phone has a screen lock. */
    readonly secure: boolean;
}

/** Why a typed key was not taken: digits missing, a digit wrong, or the key of something else. */
export type Typed = 'short' | 'wrong' | 'other';

interface State {
    gate: Gate;
    found: Found;
    local: Local | null;
    secret: Uint8Array<ArrayBuffer> | null;
    head: Head | null;
    blocks: readonly Uint8Array[];
    changes: readonly Change[];
    health: Health;
    writable: boolean;
}

const FINE: Health = {problem: null, unread: 0};
const UNREADABLE: Health = {problem: 'unreadable', unread: 0};
const EXT = '.mkt';
let opening: Promise<State> | null = null;

function localIn(text: string | null): Local | null {
    try {
        const found = JSON.parse(text ?? 'null') as Partial<Local> | null;
        const {phone, record, secret, locked, checked, restored, restoring} = found ?? {};
        const blob = locked?.data && locked.iv ? {data: locked.data, iv: locked.iv} : undefined;
        if (!phone || !record || !(secret || blob)) return null;
        return {
            phone,
            record,
            ...(secret && {secret}),
            ...(blob && {locked: blob}),
            ...(checked && {checked}),
            ...(restored === true && {restored}),
            ...(restoring === true && {restoring}),
        };
    } catch {
        return null;
    }
}

async function read(): Promise<State> {
    const found: Found = {local: null, files: [], data: null};
    const state: State = {
        gate: 'open',
        found,
        local: null,
        secret: null,
        head: null,
        blocks: [],
        changes: [],
        health: FINE,
        writable: false,
    };
    if (!(await about()).testBuild) return state;
    // Entries from before the file existed were kept unencrypted. They were invented: they go.
    localStorage.removeItem('maktuba.temporary');

    state.found = await disk.open();
    state.local = localIn(state.found.local);
    if (state.local?.restoring) {
        const {restoring: _, ...rest} = state.local;
        if (state.found.files.includes(rest.record + EXT)) state.local = rest;
        else {
            // A restore was stopped between the key and the record. That key belongs to a record that is
            // not here: writing with it would start a second record under the same id. It is dropped.
            state.local = null;
            state.found = {...state.found, local: null};
        }
    }
    if (!state.local) {
        // A record with no key on this phone: it came back from a backup, and waits for the owner's key.
        if (state.found.files.some((f) => f.endsWith(EXT))) state.health = UNREADABLE;
        // A key file that cannot be read is never written over either.
        else state.writable = state.found.local === null;
        return state;
    }
    const {locked, secret} = state.local;
    if (locked || (await vault.secure())) state.gate = 'locked';
    else if (secret) await fill(state, fromBase64(secret));
    return state;
}

/**
 * Opens the record with this key. False when it is not the key of this record. A file that is not whole
 * (cut short, or its head changed) could hide a loss: none of it is shown as if it were the record, and
 * it is never written over.
 */
async function fill(state: State, secret: Uint8Array<ArrayBuffer>): Promise<boolean> {
    const {found, local} = state;
    const names = found.files.filter((f) => f.endsWith(EXT));
    const mine = names.find((n) => n === local?.record + EXT);
    let opened: Awaited<ReturnType<typeof decode>> | null = null;
    if (names.length) {
        const data = !mine ? null : names.length === 1 ? found.data : (await disk.open(mine)).data;
        opened = data ? await decode(fromBase64(data), secret) : 'unreadable';
        // A file that says it is another record than its name is not this phone's record.
        if (opened && typeof opened !== 'string' && opened.head.record !== local?.record)
            opened = 'unreadable';
    }
    state.secret = secret;
    state.health = FINE;
    state.writable = false;
    if (opened === null) state.writable = true;
    else if (typeof opened === 'string') state.health = {problem: opened, unread: 0};
    else if (!opened.whole) state.health = UNREADABLE;
    else {
        const {head, blocks, changes, unread} = opened;
        Object.assign(state, {head, blocks, changes, health: {problem: null, unread}, writable: true});
    }
    // A wrong key opens nothing at all. The right key opens at least a part, even of a damaged file.
    return opened === null || typeof opened !== 'string';
}

async function opened(): Promise<State> {
    // A disk that does not answer, or a key file that makes no sense: nothing is shown and nothing is written.
    opening ??= read().catch(
        (): State => ({
            gate: 'open',
            found: {local: null, files: [], data: null},
            local: null,
            secret: null,
            head: null,
            blocks: [],
            changes: [],
            health: UNREADABLE,
            writable: false,
        }),
    );
    return opening;
}

/** Everything written so far. */
export const load = async (): Promise<readonly Change[]> => (await opened()).changes;

export const health = async (): Promise<Health> => (await opened()).health;

export const gate = async (): Promise<Gate> => (await opened()).gate;

export async function keyStatus(): Promise<KeyStatus> {
    const {local} = await opened();
    return {made: local !== null, checked: local?.checked ?? null, secure: await vault.secure()};
}

/** One at a time: two saves at once would each write a file without the other's changes. */
let turn: Promise<unknown> = Promise.resolve();

function inTurn<T>(doing: () => Promise<T>): Promise<T> {
    const mine = turn.then(doing);
    turn = mine.catch(() => {});
    return mine;
}

/**
 * Adds changes, all of them or none. `adding` gets everything written so far and gives what to add,
 * so nothing saved a moment before is missed. Returns the whole list. Throws when not saved.
 */
export const save = (adding: (written: readonly Change[]) => readonly Change[]): Promise<readonly Change[]> =>
    inTurn(() => write(adding));

async function keep(state: State, local: Local): Promise<void> {
    await disk.writeLocal(JSON.stringify(local));
    state.local = local;
}

/** This phone's key, made now if there is none yet. */
async function ownKey(state: State): Promise<{local: Local; secret: Uint8Array<ArrayBuffer>}> {
    if (state.gate !== 'open' || !(state.writable || state.secret))
        throw new Error('The record cannot be written');
    if (!state.local || !state.secret) {
        const secret = makeSecret();
        // The key first: a record on the disk without its key would be lost. It is locked at the next opening.
        await keep(state, {
            phone: crypto.randomUUID(),
            record: crypto.randomUUID(),
            secret: toBase64(secret),
        });
        state.secret = secret;
    }
    return {local: state.local as Local, secret: state.secret as Uint8Array<ArrayBuffer>};
}

async function write(adding: (written: readonly Change[]) => readonly Change[]): Promise<readonly Change[]> {
    const now = await opened();
    // Another phone continues this record: two phones writing would make two records of one.
    if (!now.writable || moved) throw new Error('The record cannot be written');
    const added = adding(now.changes);
    const {local, secret} = await ownKey(now);
    const at = new Date().toISOString();
    const key = await keyFor(secret, local.record);
    const blocks = [...now.blocks, ...(await seal(key, local.record, now.blocks, added, at))];
    const head = {record: local.record, phone: local.phone, created: now.head?.created ?? at, written: at};
    await disk.writeRecord(
        local.record + EXT,
        toBase64(await encode(head, blocks, key)),
        local.restored === true,
    );
    // Only now is it true.
    now.head = {...head, blocks: blocks.length};
    now.blocks = blocks;
    now.changes = [...now.changes, ...added];
    // The copy outside the phone follows. The save does not wait for it: it can take seconds.
    void copyOut();
    return now.changes;
}

/** Called with what to show about the copy, each time a copy was tried. */
let watching: (state: CopyState | null) => void = () => {};

export function onCopy(watch: (state: CopyState | null) => void): void {
    watching = watch;
}

/** Another phone continues this record, as the folder of the copy shows. */
let moved = false;

const seen = (state: CopyState | null): CopyState | null => {
    moved = state?.moved === true;
    return state;
};

const told = (state: CopyState | null): CopyState | null => {
    watching(seen(state));
    return state;
};

export const copyState = async (): Promise<CopyState | null> => seen(await copies.state());

/** Looks into the folder of the copy: does another phone continue this record? */
export const lookAtFolder = async (): Promise<CopyState | null> =>
    seen(await copies.look(await cameFromACopy().catch(() => false)));

/** The day this phone's record was last written. */
export async function writtenDay(): Promise<string | null> {
    const {head} = await opened();
    return head ? dayOf(head.written) : null;
}

/** The name of this phone's record file, when there is one on the disk. */
async function recordName(): Promise<string | null> {
    const {local, head} = await opened();
    return local && head ? local.record + EXT : null;
}

/** The record was not started on this phone: it came from a copy or a backup. */
const cameFromACopy = async (): Promise<boolean> => (await opened()).local?.restored === true;

/** Writes the copy of the record into the chosen folder. Never throws: the screens show what happened. */
export async function copyOut(): Promise<CopyState | null> {
    const name = await recordName().catch(() => null);
    const state = await copies.state();
    return name && state?.folder ? told(await copies.now(name, await cameFromACopy())) : state;
}

/** The owner chooses the folder of the copy, and the first copy is written there. */
export async function chooseFolder(): Promise<CopyState | null | 'stopped' | 'failed'> {
    const got = await copies.choose();
    return typeof got === 'string' ? got : told(await copyOut());
}

export const markCopy = async (what: {asked?: boolean; noted?: boolean}): Promise<CopyState | null> =>
    told(await copies.mark(what));

/** Opens the share menu with the encrypted record, for the owner to put it somewhere by hand. */
export async function sendRecord(): Promise<boolean> {
    const name = await recordName().catch(() => null);
    return name ? copies.send(name) : false;
}

/**
 * The key to show and print. Null when there is none and none can be made, or when the owner did not
 * pass the phone's question.
 *
 * The phone asks for the fingerprint or the screen lock again, under `title`, each time: the record
 * being open is not enough. Whoever holds the open phone for a minute could read the entries, but with
 * a photo of the key they could open every copy of the record, for good. A phone with no screen lock
 * has nothing to ask. A phone that can no longer open its locked key ("lost") still shows the key it
 * holds: that is when the owner needs it most.
 */
export const shownKey = (title: string): Promise<Uint8Array | null> =>
    inTurn(async () => {
        try {
            const now = await opened();
            const {secret} = await ownKey(now);
            const locked = now.local?.locked;
            if (locked && (await vault.open(locked, title)) === 'cancelled') return null;
            return secret;
        } catch {
            return null;
        }
    });

/**
 * Asks the phone for the fingerprint or the screen lock, under `title`, and opens the record. Also
 * asked again after a while away, when the record is already open. Stays "locked" when the owner
 * closes the prompt.
 */
export const unlock = (title: string): Promise<Gate> => inTurn(() => pass(title));

async function pass(title: string): Promise<Gate> {
    const now = await opened();
    let {local} = now;
    if (!local || now.gate === 'lost') return now.gate;
    if (local.locked) {
        const got = await vault.open(local.locked, title);
        if (got === 'cancelled') return 'locked';
        if (got !== 'lost') {
            if (!now.secret) await fill(now, fromBase64(got.secret));
            // The printed key was checked and the phone has just proved it can open: no spare needed.
            if (local.secret && local.checked) {
                const {secret: _, ...rest} = local;
                await keep(now, rest).catch(() => {});
            }
            now.gate = 'open';
            return 'open';
        }
        // The phone lost what it kept (the screen lock was removed). The spare, or the key still in
        // memory, takes over. Without either, only the printed key opens the record.
        const spare = now.secret ? toBase64(now.secret) : local.secret;
        if (!spare) {
            now.gate = 'lost';
            return 'lost';
        }
        const {locked: _, ...rest} = local;
        local = {...rest, secret: spare};
        await keep(now, local).catch(() => {});
    }
    const {secret} = local;
    if (!secret) return now.gate;
    if (!now.secret) await fill(now, fromBase64(secret));
    if (await vault.secure()) {
        const locked = await vault.lock(secret, title);
        if (locked === 'cancelled') return 'locked';
        // A phone that cannot lock the key must not keep its owner out: it tries again next time.
        // The spare stays next to the locked key for now (see the top of this file).
        if (locked !== 'failed') await keep(now, {...local, locked}).catch(() => {});
    }
    now.gate = 'open';
    return 'open';
}

const same = (a: Uint8Array, b: Uint8Array): boolean =>
    a.length === b.length && a.every((x, i) => x === b[i]);

/** The owner typed the printed key, to be sure it is the right one. Remembers the day when it is. */
export const checkKey = (typed: string): Promise<Typed | 'right'> =>
    inTurn(async () => {
        const got = secretOf(typed);
        if (typeof got === 'string') return got;
        const now = await opened();
        if (!now.local || !now.secret || !same(got, now.secret)) return 'other';
        await keep(now, {...now.local, checked: today()});
        return 'right';
    });

/**
 * The phone lost the key: the owner types the printed one. It is taken only when it opens the record.
 * Nothing on the disk changes before that.
 */
export const unlockWith = (typed: string, title: string): Promise<Typed | 'open'> =>
    inTurn(async () => {
        const got = secretOf(typed);
        if (typeof got === 'string') return got;
        const now = await opened();
        if (now.gate !== 'lost' || !now.local) return 'other';
        const trial = {...now};
        if (!(await fill(trial, got))) return 'other';
        Object.assign(now, trial);
        // Typing it right is a check of the printed key. With no record to open, nothing proved it right.
        const {phone, record, restored} = now.local;
        const local: Local = {
            phone,
            record,
            secret: toBase64(got),
            ...(now.head && {checked: today()}),
            ...(restored && {restored}),
        };
        await keep(now, local).catch(() => {});
        now.gate = 'open';
        if (await vault.secure()) {
            const locked = await vault.lock(toBase64(got), title);
            if (locked !== 'cancelled' && locked !== 'failed')
                await keep(now, {...local, locked}).catch(() => {});
        }
        return 'open';
    });

/** Why a copy was not brought back. "damaged": it is cut or changed, and may hide a loss. */
export type NotRestored = Typed | Problem | 'damaged' | 'failed';

/** The copy the owner chose in the file screen, until it is brought back or another is chosen. */
let picked: Uint8Array<ArrayBuffer> | null = null;

/** The record that came back with the phone, without its key: Android's backup never carries the key. */
function returned(state: State): Uint8Array<ArrayBuffer> | null {
    const {local, files, data} = state.found;
    return local === null && data && files.filter((f) => f.endsWith(EXT)).length === 1
        ? fromBase64(data)
        : null;
}

/** The moment a file was written, as its head says. */
const writtenIn = (file: Uint8Array): string | Problem => {
    const found = peek(file);
    return typeof found === 'string' ? found : found.head.written;
};

/**
 * What can be brought back on this phone. `came`: the day of the record that Android brought back and
 * that waits for its key. `empty`: nothing is written here, so a copy may take the place.
 */
export async function restorable(): Promise<{came: string | null; empty: boolean}> {
    const now = await opened();
    const back = returned(now);
    const written = back ? writtenIn(back) : null;
    return {
        came: written && written !== 'unreadable' && written !== 'newer' ? written : null,
        empty:
            now.gate === 'open' && now.writable && !now.head && !now.found.files.some((f) => f.endsWith(EXT)),
    };
}

/** The owner chooses a copy in Android's file screen. Gives the day it was written. Nothing is kept yet. */
export async function pickCopy(): Promise<{written: string} | 'stopped' | 'failed' | Problem> {
    const got = await pickRecord();
    if (typeof got === 'string') return got;
    let file: Uint8Array<ArrayBuffer>;
    try {
        file = fromBase64(got.data);
    } catch {
        return 'failed';
    }
    const written = writtenIn(file);
    if (written === 'unreadable' || written === 'newer') return written;
    picked = file;
    return {written};
}

/**
 * Brings a record back with the owner's key: the copy chosen, or the record Android brought back. Only
 * a key that opens it whole is taken, and only then is anything written: the key first, then the
 * record. This phone gets an id of its own, so the phone the record came from can see it moved.
 */
export const restore = (typed: string, title: string): Promise<NotRestored | {day: string; gate: Gate}> =>
    inTurn(async () => {
        const secret = secretOf(typed);
        if (typeof secret === 'string') return secret;
        const now = await opened();
        const {came, empty} = await restorable();
        const back = returned(now);
        if (!(came || empty) || !(picked || back)) return 'failed';
        const open = async (file: Uint8Array<ArrayBuffer> | null) =>
            file ? await decode(file, secret) : null;
        let file = picked ?? back;
        let found = await open(file);
        const other = picked && back ? await open(back) : null;
        // Whole, and every block opens: only such a file is brought back. A block whose bytes were
        // changed would hide a loss, and the seal alone does not see it.
        const sound = (o: Opened | Problem | null): o is Opened =>
            o !== null && typeof o !== 'string' && o.whole && !o.damaged;
        const cameBack = back ? peek(back) : null;
        // The record that came back with the phone cannot be read, and a whole copy of it was chosen:
        // that record is moved out of the way, never deleted, and the copy takes its place.
        let aside = false;
        if (found === 'unreadable' && sound(other)) {
            // The key does not open the file that was chosen, and opens the record that came back with
            // the phone: that is the record of this key.
            file = back;
            found = other;
        } else if (
            other !== null &&
            found &&
            typeof found !== 'string' &&
            cameBack &&
            typeof cameBack !== 'string' &&
            cameBack.head.record === found.head.record
        ) {
            // A chosen copy and a record that came back with the phone, of the same record.
            if (!sound(found)) return 'damaged';
            if (other === 'newer') return other;
            if (sound(other)) {
                // Both whole: the longer one is taken, and only when it holds the other one, block for
                // block. Two lines of one record are never written over each other.
                const [short, long] =
                    found.blocks.length < other.blocks.length ? [found, other] : [other, found];
                if (!short.blocks.every((b, i) => same(b, long.blocks[i] as Uint8Array))) return 'damaged';
                if (long === other) {
                    file = back;
                    found = other;
                }
            } else aside = true;
        }
        if (!file || found === null || found === 'unreadable') return 'other';
        if (found === 'newer') return found;
        if (!sound(found)) return 'damaged';
        const {record, written} = found.head;
        const local: Local = {
            phone: crypto.randomUUID(),
            record,
            secret: toBase64(secret),
            // Giving the right key is a check of the printed key.
            checked: today(),
            restored: true,
        };
        try {
            if (file === back) await disk.writeLocal(JSON.stringify(local));
            else {
                // The key first: a record on the disk without its key cannot be opened. It is marked
                // until the record is there too, so a restore stopped half way leaves nothing behind.
                await disk.writeLocal(JSON.stringify({...local, restoring: true} satisfies Local));
                if (aside) await disk.setAside(record + EXT);
                await disk.writeRecord(record + EXT, toBase64(file), true);
                await disk.writeLocal(JSON.stringify(local));
            }
        } catch {
            return 'failed';
        }
        picked = null;
        // Read again from the disk, as at a start: what is shown is what is kept.
        opening = null;
        return {day: dayOf(written), gate: await pass(title)};
    });
