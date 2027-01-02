// readable.ts: the whole record as three tables, for a file anyone can read. For reading only: the app
// never takes it back.
import {getLocale, type MessageKey, t} from './i18n';
import type {Entry} from './money/entry';
import type {Line} from './money/ledger';
import {PART_TITLE} from './page';
import {namesakes, PARTS, type Person, type RecordView} from './record';
import {type Cell, type Tab, xlsx} from './xlsx';

/** A name for each person that no one else has in the file, so that every line says whose it is. */
function labels(people: readonly Person[]): ReadonlyMap<string, string> {
    const shared = namesakes(people);
    const used = new Set<string>();
    return new Map(
        people.map((p) => {
            const more = p.about || p.phone;
            const wanted = shared.has(p.id) && more ? `${p.name} (${more})` : p.name;
            let label = wanted;
            for (let n = 2; used.has(label); n++) label = `${wanted} (${n})`;
            used.add(label);
            return [p.id, label];
        }),
    );
}

const WHAT = (e: Entry): MessageKey =>
    e.type === 'movement'
        ? e.way === 'gave'
            ? 'entry.gave'
            : 'entry.received'
        : e.by === 'me'
          ? 'word.forgiven_by_me'
          : 'word.forgiven_by_them';

function entryRow({entry, struck, cancelled}: Line, names: ReadonlyMap<string, string>): Cell[] {
    const moved = entry.type === 'movement' ? entry : null;
    return [
        names.get(entry.person) ?? '',
        entry.date,
        t(WHAT(entry)),
        t(moved?.kind === 'amanah' ? 'entry.amanah' : 'entry.debt'),
        entry.amount,
        entry.amount.currency,
        moved?.settles ?? '',
        moved?.settles?.currency ?? '',
        moved?.means ? t(moved.means === 'cash' ? 'entry.cash' : 'entry.transfer') : '',
        moved?.note ?? '',
        cancelled ? t('person.cancelled') : struck ? t('person.corrected') : '',
    ];
}

/** Everything in the record except what the owner took off the page for the family. */
export function readableTabs(record: RecordView): Tab[] {
    const people = [...record.people.values()];
    const names = labels(people);
    return [
        {
            name: t('tab.debts'),
            rows: [
                [
                    t('readable.person'),
                    t('entry.date'),
                    t('readable.what_done'),
                    t('entry.kind'),
                    t('entry.amount'),
                    t('currency.title'),
                    t('readable.settles'),
                    t('readable.settles_currency'),
                    t('entry.how'),
                    t('entry.note'),
                    t('readable.state'),
                ],
                ...record.ledger.lines.map((line) => entryRow(line, names)),
            ],
        },
        {
            name: t('readable.people'),
            rows: [
                [
                    t('readable.person'),
                    t('readable.about'),
                    t('about.phone'),
                    t('agreed.title'),
                    t('readable.by'),
                    t('doubtful.title'),
                ],
                ...people.map((p) => [
                    names.get(p.id) ?? p.name,
                    p.about ?? '',
                    p.phone ?? '',
                    p.agreed?.text ?? '',
                    p.agreed?.by ?? '',
                    p.doubtful ? t('readable.yes') : '',
                ]),
            ],
        },
        {
            name: t('tab.family'),
            rows: [
                [t('readable.part'), t('note.title'), t('note.details'), t('about.phone')],
                ...PARTS.flatMap((part) =>
                    record.family[part].map((n) => [
                        t(PART_TITLE[part]),
                        n.title,
                        n.text ?? '',
                        n.phone ?? '',
                    ]),
                ),
            ],
        },
    ];
}

/** The Excel file, in the language of the app. */
export const readableFile = (record: RecordView): Uint8Array<ArrayBuffer> =>
    xlsx(readableTabs(record), getLocale() === 'ar');
