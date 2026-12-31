// qr.ts: a QR code as one SVG path, so it prints sharp at any size.

/** The white border a reader needs around the code, in squares. */
const QUIET = 4;

export interface Qr {
    /** The side of the picture, in squares, border included. */
    readonly size: number;
    readonly path: string;
}

/** The library is loaded only when a code is drawn: the app opens without it. */
export async function qrOf(text: string): Promise<Qr> {
    const {create} = await import('qrcode/lib/core/qrcode.js');
    const {size, data} = create(text, {errorCorrectionLevel: 'M'}).modules;
    let path = '';
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (!data[y * size + x]) continue;
            // One stroke for each run of dark squares on a row.
            let end = x;
            while (end + 1 < size && data[y * size + end + 1]) end++;
            path += `M${x + QUIET} ${y + QUIET}h${end - x + 1}v1h-${end - x + 1}z`;
            x = end;
        }
    }
    return {size: size + 2 * QUIET, path};
}
