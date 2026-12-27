// entry.ts: what the record is made of. One entry per movement of money, never changed after.
import type {Money} from './amount';

/** Which way the money went. */
export type Way = 'gave' | 'received';
/** A debt, or money that stays its owner's (amanah). The two are never added together. */
export type Kind = 'debt' | 'amanah';

export interface Movement {
    readonly type: 'movement';
    readonly id: string;
    /** The person's id, not the name. */
    readonly person: string;
    /** The day it happened, YYYY-MM-DD, as on the owner's calendar. */
    readonly date: string;
    readonly way: Way;
    readonly kind: Kind;
    readonly amount: Money;
    /** Paid back in another currency: the part of the debt it settles, as both agreed. */
    readonly settles?: Money;
    readonly means?: 'cash' | 'transfer';
    readonly note?: string;
    /** A correction: the id of the entry this one replaces. The old one stays, struck through. */
    readonly replaces?: string;
}

/**
 * A debt let go, whole or in part. It cannot be corrected. Mine is my word, so it is final. Theirs
 * is only my note of what they said: if I noted it wrongly, it can be cancelled.
 */
export interface Forgiveness {
    readonly type: 'forgiveness';
    readonly id: string;
    readonly person: string;
    readonly date: string;
    /** Me: I let go of what they owe. Them: they let go of what I owe. */
    readonly by: 'me' | 'them';
    readonly amount: Money;
}

/** An entry that should not exist, for example written twice. It stays, struck through. */
export interface Cancellation {
    readonly type: 'cancellation';
    readonly id: string;
    /** The id of the entry that no longer counts. Never a debt I forgave: that is final. */
    readonly cancels: string;
}

/** What makes the balances. A cancellation is not one: it only takes an entry out. */
export type Entry = Movement | Forgiveness;
