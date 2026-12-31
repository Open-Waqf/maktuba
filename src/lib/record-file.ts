// record-file.ts: the record as one encrypted file. Format 1.
//
//   "MKTB" | format (2 bytes) | length of the head (2 bytes) | the head, as JSON
//   then for every change: length (4 bytes) | nonce (12) | the change, encrypted, with its tag (16)
//   then the seal: nonce (12) | tag (16)
//
// Readable without the key: the head (format, record id, phone id, two dates, number of changes) and
// the size of each change. Never a name or an amount.
//
// Every change is encrypted on its own (AES-256-GCM), tied to its record, to its place and to the
// change before it: a block moved, taken from another record, or taken from another line of the same
// record (two phones that both went on from one copy) does not open. The seal ties the head and the
// last change to the key, so a file cut short, or with its last change swapped, is seen. A damaged
// block hides itself, and the one after it when its last 16 bytes are hit; no block is ever dropped.
//
// The key that encrypts is made from the owner's key (128 bits) and the record id, with HKDF-SHA-256
// (salt: the record id, info: "maktuba record 1"). All lengths are big-endian. What is authenticated
// with each block: "maktuba 1 block <record id> <place> " then the tag (last 16 bytes) of the block
// before, or 16 zero bytes for the first. With the seal: "maktuba 1 seal ", the bytes of the file up
// to the end of the head, then the tag of the last block, or 16 zero bytes when there is none.
import type {Change} from './record';

export const FORMAT = 1;
const MAGIC = [0x4d, 0x4b, 0x54, 0x42];
const NONCE = 12;
const TAG = 16;
const SECRET_BYTES = 16;
const TYPES: ReadonlySet<string> = new Set<Change['type']>([
    'person',
    'movement',
    'forgiveness',
    'cancellation',
    'owner',
    'export',
    'note',
]);

export interface Head {
    readonly record: string;
    /** The phone that wrote this file. A copy from another phone is seen by it. */
    readonly phone: string;
    /** When the record was started and when this file was written. A file's own date is lost in a restore. */
    readonly created: string;
    readonly written: string;
    /** How many changes follow. */
    readonly blocks: number;
}

export interface Opened {
    readonly head: Head;
    /** Every block as found, readable or not: the next file carries them all, untouched. */
    readonly blocks: readonly Uint8Array[];
    /** What could be read, in the order it was written. */
    readonly changes: readonly Change[];
    /** How many changes could not be read. */
    readonly unread: number;
    /**
     * How many blocks the key does not open: their bytes were changed. A change of a kind this version
     * does not know is not one of them. The seal does not see this: it holds the end of each block only.
     */
    readonly damaged: number;
    /** The file is whole: every block is in its place and the seal is right. Only then may it be written again. */
    readonly whole: boolean;
}

/** Not this app's file, or not this key: nothing of it can be shown. Or written by a newer app. */
export type Problem = 'unreadable' | 'newer';

const text = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

/** The owner's key: 128 bits, made once. */
export const makeSecret = (): Uint8Array<ArrayBuffer> =>
    globalThis.crypto.getRandomValues(new Uint8Array(SECRET_BYTES));

/** The key that encrypts one record. */
export async function keyFor(secret: Uint8Array<ArrayBuffer>, record: string): Promise<CryptoKey> {
    if (secret.length !== SECRET_BYTES) throw new RangeError('Not a key');
    const base = await subtle().importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return subtle().deriveKey(
        {name: 'HKDF', hash: 'SHA-256', salt: text.encode(record), info: text.encode('maktuba record 1')},
        base,
        {name: 'AES-GCM', length: 256},
        false,
        ['encrypt', 'decrypt'],
    );
}

/** The tag of a block: its last bytes. Zeros stand for "no block before". */
const tagOf = (block: Uint8Array | undefined): Uint8Array =>
    block && block.length >= NONCE + TAG ? block.subarray(block.length - TAG) : new Uint8Array(TAG);
const blockData = (record: string, place: number, before: Uint8Array | undefined) =>
    join([text.encode(`maktuba 1 block ${record} ${place} `), tagOf(before)]);
const sealData = (start: Uint8Array, last: Uint8Array | undefined) =>
    join([text.encode('maktuba 1 seal '), start, tagOf(last)]);

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
    const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        all.set(p, at);
        at += p.length;
    }
    return all;
}

async function lock(key: CryptoKey, data: Uint8Array, with_: Uint8Array<ArrayBuffer>) {
    const iv = globalThis.crypto.getRandomValues(new Uint8Array(NONCE));
    const locked = await subtle().encrypt(
        {name: 'AES-GCM', iv, additionalData: with_},
        key,
        data as Uint8Array<ArrayBuffer>,
    );
    return join([iv, new Uint8Array(locked)]);
}

/** The bytes back, or null when the key, the place or one bit is wrong. */
async function unlock(key: CryptoKey, block: Uint8Array, with_: Uint8Array<ArrayBuffer>) {
    if (block.length < NONCE + TAG) return null;
    const iv = block.slice(0, NONCE);
    try {
        const open = await subtle().decrypt(
            {name: 'AES-GCM', iv, additionalData: with_},
            key,
            block.slice(NONCE),
        );
        return new Uint8Array(open);
    } catch {
        return null;
    }
}

/** New changes as blocks, each tied to the one before. `before` is every block already in the record. */
export async function seal(
    key: CryptoKey,
    record: string,
    before: readonly Uint8Array[],
    changes: readonly Change[],
    at: string,
): Promise<Uint8Array[]> {
    const blocks: Uint8Array[] = [];
    let last = before.at(-1);
    for (const c of changes) {
        const place = before.length + blocks.length;
        last = await lock(key, text.encode(JSON.stringify({at, c})), blockData(record, place, last));
        blocks.push(last);
    }
    return blocks;
}

function startOf(head: Head): Uint8Array<ArrayBuffer> {
    const json = text.encode(JSON.stringify(head));
    if (json.length > 0xffff) throw new RangeError('Head too long');
    const start = new Uint8Array(8 + json.length);
    start.set(MAGIC);
    new DataView(start.buffer).setUint16(4, FORMAT);
    new DataView(start.buffer).setUint16(6, json.length);
    start.set(json, 8);
    return start;
}

/** The whole file. `head.blocks` is set here, so it cannot disagree with the blocks. */
export async function encode(
    head: Omit<Head, 'blocks'>,
    blocks: readonly Uint8Array[],
    key: CryptoKey,
): Promise<Uint8Array> {
    const start = startOf({...head, blocks: blocks.length});
    const parts: Uint8Array[] = [start];
    for (const b of blocks) {
        const size = new Uint8Array(4);
        new DataView(size.buffer).setUint32(0, b.length);
        parts.push(size, b);
    }
    parts.push(await lock(key, new Uint8Array(0), sealData(start, blocks.at(-1))));
    return join(parts);
}

/** What can be read without the key. */
export function peek(file: Uint8Array): {head: Head; start: Uint8Array; rest: Uint8Array} | Problem {
    if (file.length < 8 || MAGIC.some((m, i) => file[i] !== m)) return 'unreadable';
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    if (view.getUint16(4) > FORMAT) return 'newer';
    const end = 8 + view.getUint16(6);
    if (view.getUint16(4) !== FORMAT || end > file.length) return 'unreadable';
    try {
        const head = JSON.parse(
            new TextDecoder('utf-8', {fatal: true}).decode(file.subarray(8, end)),
        ) as Head;
        const texts = [head?.record, head?.phone, head?.created, head?.written];
        if (
            !texts.every((t) => typeof t === 'string') ||
            !Number.isSafeInteger(head.blocks) ||
            head.blocks < 0
        )
            return 'unreadable';
        return {head, start: file.subarray(0, end), rest: file.subarray(end)};
    } catch {
        return 'unreadable';
    }
}

function changeIn(open: Uint8Array | null): Change | null {
    if (!open) return null;
    try {
        const {c} = JSON.parse(new TextDecoder().decode(open)) as {c?: {type?: unknown}};
        // A kind of change this version does not know is kept in the file, and counted as not read.
        return c && typeof c.type === 'string' && TYPES.has(c.type) ? (c as Change) : null;
    } catch {
        return null;
    }
}

/** Opens a file with the owner's key. Whatever is wrong with it, nothing here changes it. */
export async function decode(file: Uint8Array, secret: Uint8Array<ArrayBuffer>): Promise<Opened | Problem> {
    const found = peek(file);
    if (typeof found === 'string') return found;
    const {head, start, rest} = found;
    const key = await keyFor(secret, head.record);

    const blocks: Uint8Array[] = [];
    const view = new DataView(rest.buffer, rest.byteOffset, rest.byteLength);
    let at = 0;
    while (blocks.length < head.blocks && at + 4 <= rest.length) {
        const size = view.getUint32(at);
        if (size < NONCE + TAG || at + 4 + size > rest.length) break;
        blocks.push(rest.slice(at + 4, at + 4 + size));
        at += 4 + size;
    }
    const inPlace = blocks.length === head.blocks && rest.length - at === NONCE + TAG;
    const sealed = inPlace && (await unlock(key, rest.subarray(at), sealData(start, blocks.at(-1)))) !== null;

    const plain = await Promise.all(
        blocks.map((b, i) => unlock(key, b, blockData(head.record, i, blocks[i - 1]))),
    );
    const changes = plain.map(changeIn).filter((c) => c !== null);
    // Nothing opens and the seal does not either: this is not the key of this file.
    if (!sealed && !changes.length) return 'unreadable';
    return {
        head,
        blocks,
        changes,
        unread: Math.max(head.blocks, blocks.length) - changes.length,
        damaged: plain.filter((p) => p === null).length,
        whole: sealed,
    };
}

const CHUNK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
    let binary = '';
    for (let i = 0; i < bytes.length; i += CHUNK)
        binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    return btoa(binary);
}

export function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
}
