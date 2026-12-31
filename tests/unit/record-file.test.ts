import fs from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';
import type {Change} from '../../src/lib/record';
import {
    decode,
    encode,
    FORMAT,
    fromBase64,
    type Head,
    keyFor,
    makeSecret,
    type Opened,
    peek,
    seal,
    toBase64,
} from '../../src/lib/record-file';

const RECORD = '11111111-1111-4111-8111-111111111111';
const head: Omit<Head, 'blocks'> = {
    record: RECORD,
    phone: '22222222-2222-4222-8222-222222222222',
    created: '2026-12-29T10:00:00.000Z',
    written: '2026-12-29T18:20:00.000Z',
};
const changes: Change[] = [
    {type: 'person', id: 'k', name: 'Karim التازي', phone: '+212 6 61 00 00 00'},
    {
        type: 'movement',
        id: 'm1',
        person: 'k',
        date: '2026-12-01',
        way: 'received',
        kind: 'debt',
        amount: {minor: 150000, currency: 'EUR', decimals: 2},
        note: 'for the car',
    },
    {type: 'owner', name: 'Ahmed'},
    {type: 'export', date: '2026-12-29', covers: 3},
];
const secret = fromBase64('AAECAwQFBgcICQoLDA0ODw==');

async function file(list: readonly Change[] = changes, withSecret = secret) {
    const key = await keyFor(withSecret, RECORD);
    const blocks = await seal(key, RECORD, [], list, '2026-12-29T18:20:00.000Z');
    return {key, blocks, bytes: await encode(head, blocks, key)};
}
const opened = async (bytes: Uint8Array, withSecret = secret) => {
    const found = await decode(bytes, withSecret);
    if (typeof found === 'string') throw new Error(found);
    return found;
};
/** Where block `i` starts (its length field), in a file made by `file()`. */
function placeOf(bytes: Uint8Array, blocks: readonly Uint8Array[], i: number) {
    const found = peek(bytes);
    if (typeof found === 'string') throw new Error(found);
    return found.start.length + blocks.slice(0, i).reduce((n, b) => n + 4 + b.length, 0);
}
const good = (o: Opened) => ({changes: o.changes, unread: o.unread, whole: o.whole});

describe('the record file', () => {
    it('gives back what was written, in order', async () => {
        const {bytes} = await file();
        const found = await opened(bytes);
        expect(good(found)).toEqual({changes, unread: 0, whole: true});
        expect(found.head).toEqual({...head, blocks: 4});
    });

    it('opens an empty record', async () => {
        const {bytes} = await file([]);
        expect(good(await opened(bytes))).toEqual({changes: [], unread: 0, whole: true});
    });

    it('shows no name, number, note or amount without the key', async () => {
        const {bytes} = await file();
        const seen = Buffer.from(bytes).toString('latin1');
        const utf8 = Buffer.from(bytes).toString('utf8');
        for (const secretText of ['Karim', 'التازي', '212', 'car', '150000', 'Ahmed', 'movement', 'EUR']) {
            expect(seen).not.toContain(secretText);
            expect(utf8).not.toContain(secretText);
        }
        const found = peek(bytes);
        expect(typeof found === 'string' ? found : found.head.blocks).toBe(4);
    });

    it('encrypts the same change differently every time', async () => {
        const [a, b] = [await file(), await file()];
        expect(toBase64(a.blocks[0]!)).not.toBe(toBase64(b.blocks[0]!));
    });

    it('adds changes without touching the blocks already there', async () => {
        const {key, blocks} = await file();
        const more: Change = {type: 'cancellation', id: 'c', cancels: 'm1'};
        const added = await seal(key, RECORD, blocks, [more], '2026-12-30T08:00:00.000Z');
        const found = await opened(await encode(head, [...blocks, ...added], key));
        expect(good(found)).toEqual({changes: [...changes, more], unread: 0, whole: true});
        expect(found.blocks.slice(0, 4).map(toBase64)).toEqual(blocks.map(toBase64));
    });

    it('keeps the time each change was written, encrypted with it', async () => {
        const {key, blocks} = await file();
        const iv = blocks[0]!.slice(0, 12);
        // What is authenticated with the first block: its record, its place, and "no block before".
        const additionalData = new Uint8Array([
            ...new TextEncoder().encode(`maktuba 1 block ${RECORD} 0 `),
            ...new Uint8Array(16),
        ]);
        const open = await crypto.subtle.decrypt(
            {name: 'AES-GCM', iv, additionalData},
            key,
            blocks[0]!.slice(12),
        );
        expect(JSON.parse(new TextDecoder().decode(open))).toEqual({
            at: '2026-12-29T18:20:00.000Z',
            c: changes[0],
        });
    });
});

describe('two phones that both went on from one copy', () => {
    /** The record up to the copy, then one more change on each phone. */
    async function forked() {
        const {key, blocks} = await file();
        const more = (id: string): Change => ({type: 'cancellation', id, cancels: 'm1'});
        const [a1] = await seal(key, RECORD, blocks, [more('a1')], '2026-12-30T08:00:00.000Z');
        const [b1] = await seal(key, RECORD, blocks, [more('b1')], '2026-12-30T09:00:00.000Z');
        const [a2] = await seal(key, RECORD, [...blocks, a1!], [more('a2')], '2026-12-30T10:00:00.000Z');
        return {key, blocks, a1: a1!, b1: b1!, a2: a2!};
    }

    it("a change of one phone does not open in the middle of the other phone's record", async () => {
        const {key, blocks, a1, b1, a2} = await forked();
        const mine = await opened(await encode(head, [...blocks, a1, a2], key));
        expect(good(mine)).toMatchObject({unread: 0, whole: true});
        // The other phone's change in the place of mine: what comes after it no longer opens.
        const mixed = await opened(await encode(head, [...blocks, b1, a2], key));
        expect(mixed.unread).toBe(1);
        expect(mixed.changes.map((c) => ('id' in c ? c.id : ''))).not.toContain('a2');
    });

    it("the last change swapped for the other phone's is seen by the seal", async () => {
        const {key, blocks, a1, b1} = await forked();
        const mine = await encode(head, [...blocks, a1], key);
        const swapped = mine.slice();
        const at = placeOf(mine, [...blocks, a1], 4) + 4;
        expect(b1.length).toBe(a1.length);
        swapped.set(b1, at);
        const found = await opened(swapped);
        // The change itself opens (it was written after the same blocks), but the file is not whole:
        // it is never shown as the record, nor written over.
        expect(found.whole).toBe(false);
        expect(good(await opened(mine)).whole).toBe(true);
    });
});

describe('a damaged file', () => {
    it('refuses another key, and says nothing of what is inside', async () => {
        const {bytes} = await file();
        expect(await decode(bytes, makeSecret())).toBe('unreadable');
        const {bytes: empty} = await file([]);
        expect(await decode(empty, makeSecret())).toBe('unreadable');
    });

    it('refuses the key of another record', async () => {
        const {bytes} = await file();
        const other = bytes.slice();
        const at = Buffer.from(other).indexOf(RECORD);
        other[at] = '2'.charCodeAt(0);
        expect(await decode(other, secret)).toBe('unreadable');
    });

    it('reads the rest when one byte of a block changed, and can still be written', async () => {
        const {bytes, blocks} = await file();
        const hurt = bytes.slice();
        hurt[placeOf(bytes, blocks, 1) + 4 + 20]! ^= 1;
        const found = await opened(hurt);
        expect(good(found)).toEqual({changes: [changes[0], changes[2], changes[3]], unread: 1, whole: true});
        // The seal holds, so the file is still "whole": the count of damaged blocks says what the seal
        // cannot, and a restore refuses such a copy.
        expect(found.damaged).toBe(1);
        expect((await opened(bytes)).damaged).toBe(0);
        // The damaged block is still there, byte for byte.
        expect(found.blocks).toHaveLength(4);
        expect(toBase64(found.blocks[1]!)).toBe(
            toBase64(hurt.slice(placeOf(bytes, blocks, 1) + 4, placeOf(bytes, blocks, 2))),
        );
    });

    it('a hit on the last 16 bytes of a change hides it and the next one, or the whole file for the last', async () => {
        const {bytes, blocks} = await file();
        const hit = (place: number) => {
            const hurt = bytes.slice();
            const end = placeOf(bytes, blocks, place) + 4 + blocks[place]!.length;
            hurt[end - 3]! ^= 1;
            return opened(hurt);
        };
        expect(good(await hit(1))).toEqual({changes: [changes[0], changes[3]], unread: 2, whole: true});
        // The seal holds on to the last change: the file is not whole, so it is never shown or written over.
        expect((await hit(3)).whole).toBe(false);
    });

    it('sees a block that was moved', async () => {
        const {key, blocks} = await file();
        const swapped = await encode(head, [blocks[1]!, blocks[0]!, blocks[2]!, blocks[3]!], key);
        // The two that moved, and the one after them, which is tied to the block that was before it.
        expect(good(await opened(swapped))).toEqual({changes: changes.slice(3), unread: 3, whole: true});
    });

    it('sees a file cut short, at any byte, and never calls it whole', async () => {
        const {bytes, blocks} = await file();
        const first = placeOf(bytes, blocks, 0);
        for (let cut = 0; cut < bytes.length; cut += 7) {
            const found = await decode(bytes.slice(0, cut), secret);
            if (typeof found === 'string') expect(cut).toBeLessThan(placeOf(bytes, blocks, 1));
            else {
                expect([found.whole, cut >= first]).toEqual([false, true]);
                // Only a cut inside the seal loses no change.
                expect(found.unread > 0).toBe(cut < placeOf(bytes, blocks, 4));
            }
        }
        const found = await opened(bytes.slice(0, placeOf(bytes, blocks, 2)));
        expect(good(found)).toEqual({changes: changes.slice(0, 2), unread: 2, whole: false});
    });

    it('sees blocks taken off the end, even with the count lowered', async () => {
        const {bytes, blocks} = await file();
        const short = Buffer.from(bytes.slice(0, placeOf(bytes, blocks, 3)));
        const lowered = Buffer.from(short.toString('latin1').replace('"blocks":4', '"blocks":3'), 'latin1');
        const found = await opened(lowered);
        expect(good(found)).toEqual({changes: changes.slice(0, 3), unread: 0, whole: false});
    });

    it('sees a changed head', async () => {
        const {bytes} = await file();
        const other = Buffer.from(
            Buffer.from(bytes).toString('latin1').replace('2026-12-29T18', '2026-12-30T18'),
            'latin1',
        );
        expect((await opened(other)).whole).toBe(false);
    });

    it('sees bytes added after the end', async () => {
        const {bytes} = await file();
        expect((await opened(new Uint8Array([...bytes, 0]))).whole).toBe(false);
    });

    it('does not read what is not a record, and says when the app is too old', async () => {
        const {bytes} = await file();
        expect(await decode(new Uint8Array(0), secret)).toBe('unreadable');
        expect(await decode(new TextEncoder().encode('%PDF-1.7 not a record'), secret)).toBe('unreadable');
        const newer = bytes.slice();
        newer[5] = FORMAT + 1;
        expect(await decode(newer, secret)).toBe('newer');
        const zero = bytes.slice();
        zero[5] = 0;
        expect(await decode(zero, secret)).toBe('unreadable');
        const longHead = bytes.slice(0, 20);
        expect(await decode(longHead, secret)).toBe('unreadable');
        const noJson = bytes.slice();
        noJson[8] = 0xff;
        expect(await decode(noJson, secret)).toBe('unreadable');
        const noCount = Buffer.from(
            Buffer.from(bytes).toString('latin1').replace('"blocks":4', '"blocks":"'),
            'latin1',
        );
        expect(await decode(noCount, secret)).toBe('unreadable');
    });

    it('keeps a kind of change it does not know, and counts it as not read', async () => {
        const later = {type: 'promise', id: 'p'} as unknown as Change;
        const {bytes} = await file([changes[0]!, later]);
        const found = await opened(bytes);
        expect(good(found)).toEqual({changes: [changes[0]], unread: 1, whole: true});
        expect(found.blocks).toHaveLength(2);
    });

    it('refuses a key of the wrong length', async () => {
        await expect(keyFor(new Uint8Array(8), RECORD)).rejects.toThrow('Not a key');
    });
});

describe('base64', () => {
    it('carries every byte, also in a large file', () => {
        const bytes = Uint8Array.from({length: 100_000}, (_, i) => (i * 31) % 256);
        expect([...fromBase64(toBase64(bytes))]).toEqual([...bytes]);
        expect(toBase64(new Uint8Array(0))).toBe('');
    });
});

// The first file ever written. It is kept, and every later version must open it. It may be made again
// (MK_MAKE_SAMPLE=1 npx vitest run tests/unit/record-file.test.ts) only until the format is reviewed.
describe('the sample file of format 1', () => {
    const sample = path.join(import.meta.dirname, '../fixtures/record-1.mkt');

    it.runIf(process.env.MK_MAKE_SAMPLE)('is made', async () => {
        fs.writeFileSync(sample, (await file()).bytes);
    });

    it('still opens', async () => {
        expect(good(await opened(fs.readFileSync(sample)))).toEqual({changes, unread: 0, whole: true});
    });
});
