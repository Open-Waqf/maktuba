// record-store.ts: reads and writes the record file (src/lib/record-file.ts).
//
// The app says "saved" only when Android has put the new file on the disk in place of the old one.
// A file that is not whole, or that this phone has no key for, is never written over.
//
// Until the key is locked behind the fingerprint (commit "key and opening"), the key sits in a
// private file next to the record, readable by anyone who has the unlocked phone in hand. So only a
// test build saves, with invented data. Android's backup takes the record and never the key.
import type {Change} from '../lib/record';
import {
    decode,
    encode,
    fromBase64,
    type Head,
    keyFor,
    makeSecret,
    type Problem,
    seal,
    toBase64,
} from '../lib/record-file';
import {about, disk} from './native';

/** What only this phone knows: who it is, which record is its own, and the key (for now). */
interface Local {
    readonly phone: string;
    readonly record: string;
    readonly secret: string;
}

/** What is wrong with the record on this phone, for the owner to know. */
export interface Health {
    readonly problem: Problem | null;
    /** How many changes could not be read. */
    readonly unread: number;
}

interface State {
    local: Local | null;
    head: Head | null;
    blocks: readonly Uint8Array[];
    changes: readonly Change[];
    health: Health;
    writable: boolean;
}

const FINE: Health = {problem: null, unread: 0};
const EXT = '.mkt';
let opening: Promise<State> | null = null;

function localIn(text: string | null): Local | null {
    try {
        const found = JSON.parse(text ?? 'null') as Partial<Local> | null;
        const {phone, record, secret} = found ?? {};
        return phone && record && secret ? {phone, record, secret} : null;
    } catch {
        return null;
    }
}

async function read(): Promise<State> {
    const empty = {head: null, blocks: [], changes: []};
    if (!(await about()).testBuild) return {...empty, local: null, health: FINE, writable: false};
    // Entries from before the file existed were kept unencrypted. They were invented: they go.
    localStorage.removeItem('maktuba.temporary');

    const found = await disk.open();
    const local = localIn(found.local);
    const names = found.files.filter((f) => f.endsWith(EXT));
    if (!names.length) {
        // A key file that cannot be read is never written over either.
        return {...empty, local, health: FINE, writable: local !== null || found.local === null};
    }
    const mine = local && names.find((n) => n === local.record + EXT);
    // A record with no key on this phone: it came back from a backup, and waits for the owner's key.
    if (!local || !mine)
        return {...empty, local, health: {problem: 'unreadable', unread: 0}, writable: false};
    const data = names.length === 1 ? found.data : (await disk.open(mine)).data;
    const opened = data ? await decode(fromBase64(data), fromBase64(local.secret)) : 'unreadable';
    // A file that is not whole (cut short, or its head changed) could hide a loss: none of it is
    // shown as if it were the record, and it is never written over.
    if (typeof opened === 'string' || !opened.whole) {
        const problem = typeof opened === 'string' ? opened : 'unreadable';
        return {...empty, local, health: {problem, unread: 0}, writable: false};
    }
    const {head, blocks, changes, unread} = opened;
    return {local, head, blocks, changes, health: {problem: null, unread}, writable: true};
}

async function opened(): Promise<State> {
    opening ??= read();
    return opening;
}

/** Everything written so far. */
export const load = async (): Promise<readonly Change[]> => (await opened()).changes;

export const health = async (): Promise<Health> => (await opened()).health;

/** One save at a time: two at once would each write a file without the other's changes. */
let turn: Promise<unknown> = Promise.resolve();

/**
 * Adds changes, all of them or none. `adding` gets everything written so far and gives what to add,
 * so nothing saved a moment before is missed. Returns the whole list. Throws when not saved.
 */
export function save(adding: (written: readonly Change[]) => readonly Change[]): Promise<readonly Change[]> {
    const mine = turn.then(() => write(adding));
    turn = mine.catch(() => {});
    return mine;
}

async function write(adding: (written: readonly Change[]) => readonly Change[]): Promise<readonly Change[]> {
    const now = await opened();
    if (!now.writable) throw new Error('The record cannot be written');
    const added = adding(now.changes);
    let {local} = now;
    if (!local) {
        local = {
            phone: crypto.randomUUID(),
            record: crypto.randomUUID(),
            secret: toBase64(makeSecret()),
        };
        // The key first: a record on the disk without its key would be lost.
        await disk.writeLocal(JSON.stringify(local));
        now.local = local;
    }
    const at = new Date().toISOString();
    const key = await keyFor(fromBase64(local.secret), local.record);
    const blocks = [...now.blocks, ...(await seal(key, local.record, now.blocks.length, added, at))];
    const head = {record: local.record, phone: local.phone, created: now.head?.created ?? at, written: at};
    await disk.writeRecord(local.record + EXT, toBase64(await encode(head, blocks, key)));
    // Only now is it true.
    now.head = {...head, blocks: blocks.length};
    now.blocks = blocks;
    now.changes = [...now.changes, ...added];
    return now.changes;
}
