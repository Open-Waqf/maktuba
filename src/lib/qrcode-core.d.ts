// Only the part of the "qrcode" package that works out the squares. The app draws them itself.
declare module 'qrcode/lib/core/qrcode.js' {
    export function create(
        text: string,
        options?: {errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H'},
    ): {modules: {size: number; data: Uint8Array}};
}
