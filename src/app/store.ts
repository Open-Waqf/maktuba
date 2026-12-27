// store.ts: TEMPORARY, until the encrypted record file exists (commit "encrypted record file").
//
// Keeps the changes in localStorage, not encrypted. So it only works in a test build (Maktuba
// Dev, or a browser on the computer), with invented data that may be erased at any time. In any
// other build saving always fails.
import type {Change} from '../lib/record';
import {about} from './native';

const KEY = 'maktuba.temporary';

let changes: readonly Change[] | null = null;

/** Everything written so far. Call it before `save`. */
export async function load(): Promise<readonly Change[]> {
    if (!(await about()).testBuild) return [];
    if (!changes) {
        const text = localStorage.getItem(KEY);
        changes = text ? (JSON.parse(text) as Change[]) : [];
    }
    return changes;
}

/** Adds these changes, all of them or none. Returns the whole list. Throws when not saved. */
export async function save(added: readonly Change[]): Promise<readonly Change[]> {
    if (!changes) throw new Error('This build cannot save yet');
    const next = [...changes, ...added];
    localStorage.setItem(KEY, JSON.stringify(next));
    changes = next;
    return next;
}
