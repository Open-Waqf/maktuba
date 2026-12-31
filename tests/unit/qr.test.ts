import {create} from 'qrcode/lib/core/qrcode.js';
import {describe, expect, it} from 'vitest';
import {digitsOf, QR_PREFIX} from '../../src/lib/key';
import {qrOf} from '../../src/lib/qr';

const KEY = Uint8Array.from({length: 16}, (_, i) => i);

/** The squares the path paints, read back from its strokes. */
function painted({size, path}: {size: number; path: string}): boolean[][] {
    const grid = Array.from({length: size}, () => Array<boolean>(size).fill(false));
    for (const [, x, y, w] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
        for (let i = 0; i < Number(w); i++) (grid[Number(y)] as boolean[])[Number(x) + i] = true;
    return grid;
}

describe('the QR code of the printed key', () => {
    it('paints exactly the squares of the code, inside a white border of four', async () => {
        const text = QR_PREFIX + digitsOf(KEY);
        const qr = await qrOf(text);
        const {size, data} = create(text, {errorCorrectionLevel: 'M'}).modules;
        expect(qr.size).toBe(size + 8);
        const grid = painted(qr);
        for (let y = 0; y < qr.size; y++)
            for (let x = 0; x < qr.size; x++) {
                const inside = x >= 4 && y >= 4 && x < size + 4 && y < size + 4;
                expect(grid[y]?.[x]).toBe(inside && data[(y - 4) * size + (x - 4)] === 1);
            }
    });

    it('has no stroke left unread by the test', async () => {
        const {path} = await qrOf(QR_PREFIX + digitsOf(KEY));
        expect(path.replace(/M\d+ \d+h\d+v1h-\d+z/g, '')).toBe('');
    });
});
