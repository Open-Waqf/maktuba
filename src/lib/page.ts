// page.ts: the page to print and sign, as texts. The screen draws it, and prints what it drew.
import {dayFull, dayText} from './day';
import {getLocale, type MessageKey, pluralOf, t} from './i18n';
import {type Balance, isOpening} from './money/ledger';
import {GROUPS, type Group, PARTS, type Part, type Person, type RecordView, rowsOf} from './record';
import {isolate, moneyText} from './sentences';

export interface PageGroup {
    readonly group: Group | Part;
    readonly title: string;
    readonly lines: ReadonlyArray<{readonly text: string; readonly amount: string}>;
}

const TITLE: Record<Group, MessageKey> = {
    iOwe: 'page.iOwe',
    iKeep: 'page.iKeep',
    owedToMe: 'page.owedToMe',
    keptForMe: 'group.keptForMe',
};

/** Every open balance, one line per person in each group. Empty groups are left out. */
export function pageGroups(record: RecordView): PageGroup[] {
    const withDebt = new Set(record.ledger.balances.filter((b) => b.kind === 'debt').map((b) => b.person));
    return GROUPS.flatMap((group) => {
        const rows = rowsOf(record, group);
        if (!rows.length) return [];
        const lines = rows.map(({person, balances}) => {
            const kept = balances[0]?.kind === 'amanah';
            // How it comes back is said once: with the debt when there is one.
            const agreed = !kept || !withDebt.has(person.id) ? agreement(person) : [];
            const notes = kept ? balances.flatMap((b) => openNotes(record, b)) : [];
            const more = [...new Set(notes), ...agreed];
            const text = [who(person, group), ...more].join('. ');
            return {text: more.length ? `${text}.` : text, amount: balances.map(amountOf).join(' + ')};
        });
        return [{group, title: t(TITLE[group]), lines}];
    });
}

export const PART_TITLE: Record<Part, MessageKey> = {
    call: 'family.call',
    papers: 'family.papers',
    money: 'family.money',
    dues: 'family.dues',
};

/** What the family must find, after the debts and amanahs. A part with nothing in it is left out. */
export function pageFamily(record: RecordView): PageGroup[] {
    const comma = getLocale() === 'ar' ? '، ' : ', ';
    return PARTS.flatMap((part) => {
        const notes = record.family[part];
        if (!notes.length) return [];
        const lines = notes.map(({title, text, phone}) => {
            const number = phone && `\u2066${phone.replace(/\s+/g, '\u00a0')}\u2069`;
            const said =
                part === 'call'
                    ? [isolate(title), text && isolate(text), number].filter(Boolean).join(comma)
                    : [isolate(title), text && isolate(text)].filter(Boolean).join(': ');
            return {text: said, amount: ''};
        });
        if (part === 'dues') lines.push({text: t('family.scholar'), amount: ''});
        return [{group: part, title: t(PART_TITLE[part]), lines}];
    });
}

const amountOf = (b: Balance): string => moneyText({...b, minor: Math.abs(b.minor)});
const own = (text: string): string => isolate(text.trim().replace(/[.\s]+$/, ''));

function who({name, about, phone, doubtful}: Person, group: Group): string {
    // A phone number always reads left to right, on one line.
    const parts = [
        isolate(name),
        about && isolate(about),
        phone && `\u2066${phone.replace(/\s+/g, '\u00a0')}\u2069`,
    ];
    const text = parts.filter(Boolean).join(getLocale() === 'ar' ? '، ' : ', ');
    return doubtful && group === 'owedToMe' ? `${text} ${t('page.doubtful')}` : text;
}

function agreement({agreed}: Person): string[] {
    const by = agreed?.by && t('agreed.by_day', {day: dayFull(agreed.by, getLocale(), 'long')});
    return [agreed?.text && own(agreed.text), by].filter((x) => !!x) as string[];
}

/** What was noted when the money still kept was left. Notes from before the last zero are old news. */
function openNotes(record: RecordView, b: Balance): string[] {
    let notes: string[] = [];
    let sum = 0;
    for (const {entry, struck, currency, change, parts} of record.ledger.lines) {
        if (struck || entry.type !== 'movement' || entry.kind !== 'amanah') continue;
        if (entry.person !== b.person || currency !== b.currency) continue;
        if (sum === 0 || Math.sign(sum) !== Math.sign(sum + change)) notes = [];
        sum += change;
        if (entry.note?.trim() && parts.some((p) => isOpening(p.word))) notes.push(own(entry.note));
    }
    return notes;
}

const CHANGES: Record<ReturnType<typeof pluralOf>, MessageKey> = {
    one: 'export.one',
    two: 'export.two',
    few: 'export.few',
    many: 'export.many',
    other: 'export.other',
};

/** "Last export: 3 December · 4 changes", or null when the owner has nothing to do. */
export function exportLine({exported, ledger}: RecordView, now?: string): string | null {
    if (!exported) return ledger.balances.length ? t('export.none') : null;
    const {date, since: count} = exported;
    if (!count) return null;
    const changes = t(CHANGES[pluralOf(count)], {count});
    return t('export.last', {day: dayText(date, getLocale(), now), changes});
}

/** A whole document for the phone's print service. `body` is what the screen drew, already safe. */
export const printable = (title: string, styles: string, body: string): string => {
    const lang = getLocale();
    return `<!doctype html><html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><title>${title}</title><style>@page{margin:16mm}body{margin:0}${styles}</style></head><body>${body}</body></html>`;
};
