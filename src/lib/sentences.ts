// sentences.ts: a balance said in words. No plus or minus sign, no word that changes with the
// person being a man or a woman, and no full stop after an amount (it reads like a decimal).
import {getLocale, type MessageKey, pluralOf, t} from './i18n';
import {formatMoney, type Money} from './money/amount';
import type {Entry, Kind} from './money/entry';
import {type Balance, type Cancelled, ledger} from './money/ledger';

/** Keeps a name in its own direction, so "Karim (work)" is not turned around in Arabic. */
export const isolate = (text: string): string => `\u2068${text}\u2069`;
/** Amounts always read left to right: "1 500 EUR". */
export const moneyText = (money: Money): string => `\u2066${formatMoney(money)}\u2069`;

type Side = Pick<Balance, 'kind' | 'minor' | 'currency' | 'decimals'>;

/** "Youssef owes you 300 EUR" */
export const balanceSentence = (name: string, b: Side): string => say(name, b, moneyText(b));

/** "Youssef owes you 300 EUR and 2 000 MAD". All of one kind and one direction. */
export function groupSentence(name: string, all: readonly [Side, ...Side[]]): string {
    const list = new Intl.ListFormat(getLocale() === 'ar' ? 'ar' : 'en-GB', {type: 'conjunction'});
    // Arabic joins "and" to the next word; before an amount in Latin letters it needs a space.
    return say(name, all[0], list.format(all.map(moneyText)).replace(/ و(?=\u2066)/g, ' و '));
}

/** What closes a balance: "Youssef pays you 300 EUR". */
export function fullSentence(name: string, b: Side): string {
    const vars = {name: isolate(name), amount: moneyText(b)};
    if (b.kind === 'debt') return b.minor > 0 ? t('full.owes_you', vars) : t('full.you_owe', vars);
    return b.minor > 0 ? t('full.keeps_for_you', vars) : t('full.you_keep', vars);
}

function say(name: string, b: Side, amount: string): string {
    const vars = {name: isolate(name), amount};
    if (b.kind === 'debt') return b.minor > 0 ? t('say.owes_you', vars) : t('say.you_owe', vars);
    return b.minor > 0 ? t('say.keeps_for_you', vars) : t('say.you_keep', vars);
}

/** "No debt between you in EUR" */
export const nothingSentence = (kind: Kind, currency: string): string =>
    t(kind === 'debt' ? 'say.no_debt' : 'say.nothing_kept', {currency: `\u2066${currency}\u2069`});

/** What a list of entries says about one balance: how much is open, or that nothing is. */
export function sentenceAfter(
    name: string,
    {person, kind, currency}: Pick<Balance, 'person' | 'kind' | 'currency'>,
    entries: readonly Entry[],
    cancelled: Cancelled,
): string {
    const b = ledger(entries, cancelled).balances.find(
        (x) => x.person === person && x.kind === kind && x.currency === currency,
    );
    return b ? balanceSentence(name, b) : nothingSentence(kind, currency);
}

/** The same without the name, for a list that already shows it: "You keep 20 000 MAD". */
export function balanceShort(b: Side): string {
    const vars = {amount: moneyText(b)};
    if (b.kind === 'debt') return b.minor > 0 ? t('short.owes_you', vars) : t('short.you_owe', vars);
    return b.minor > 0 ? t('short.keeps_for_you', vars) : t('short.you_keep', vars);
}

const UNREAD: Record<ReturnType<typeof pluralOf>, MessageKey> = {
    one: 'record.unread_one',
    two: 'record.unread_two',
    few: 'record.unread_few',
    many: 'record.unread_many',
    other: 'record.unread_other',
};

/** "2 changes could not be read. The rest is shown. Nothing was deleted." */
export const unreadSentence = (count: number): string => t(UNREAD[pluralOf(count)], {count});
