// search.ts: finding a name or a currency the way people type it.

/** Lower case, without accents, Arabic vowel signs, or the different forms of alef, ya and ta. */
export function fold(text: string): string {
    return text
        .normalize('NFKD')
        .replace(/[\p{M}\u0640]/gu, '')
        .replace(/[\u0671]/g, '\u0627')
        .replace(/\u0649/g, '\u064a')
        .replace(/\u0629/g, '\u0647')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

/** Every word typed must start a word of the text: "ben you" finds "Youssef Benali". */
export function matches(text: string, typed: string): boolean {
    const words = fold(text).split(/[\s()\-,.]+/);
    return fold(typed)
        .split(' ')
        .every((t) => words.some((w) => w.startsWith(t) || w.startsWith(`\u0627\u0644${t}`)));
}

export const NAME_MAX = 60;

/** A name as it is kept: no spaces around, single spaces inside. */
export const cleanName = (typed: string): string =>
    typed.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
