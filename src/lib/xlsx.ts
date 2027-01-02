// xlsx.ts: writes a small Excel file (.xlsx): a few tabs of text and amounts. Nothing else of the
// format is used, so no library is needed. An .xlsx is a ZIP of XML files; here they are stored as they
// are, without compression.
import type {Money} from './money/amount';

/** A text stays a text: "0600" keeps its zero, and "=1+1" is never worked out as a formula. */
export type Cell = string | Pick<Money, 'minor' | 'decimals'>;

export interface Tab {
    readonly name: string;
    /** The first row is the headings. */
    readonly rows: ReadonlyArray<readonly Cell[]>;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const LINKS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
/** Most decimals a currency has, and the styles written for them. */
const MOST_DECIMALS = 4;

/** Text as XML, without the signs XML refuses (controls, half of a character): one would spoil the whole file. */
const xml = (text: string): string =>
    text
        .replace(/(?![\t\n])[\p{Cc}\p{Cs}\ufffe\uffff]/gu, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

/** A, B, C… Far fewer than 26 columns are ever written. */
const column = (i: number): string => String.fromCharCode(65 + i);

/** The amount in plain digits, worked out on the text: dividing could change the last cent. */
function plain({minor, decimals}: Pick<Money, 'minor' | 'decimals'>): string {
    const digits = String(Math.abs(minor)).padStart(decimals + 1, '0');
    const cut = digits.length - decimals;
    const text = decimals ? `${digits.slice(0, cut)}.${digits.slice(cut)}` : digits;
    return minor < 0 ? `-${text}` : text;
}

function cell(value: Cell, at: string, heading: boolean): string {
    if (value === '') return '';
    if (typeof value !== 'string')
        return `<c r="${at}" s="${2 + Math.min(value.decimals, MOST_DECIMALS)}"><v>${plain(value)}</v></c>`;
    return `<c r="${at}" s="${heading ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}

const lengthOf = (value: Cell = ''): number =>
    typeof value === 'string' ? value.length : plain(value).length;

function sheet({rows}: Tab, rtl: boolean): string {
    const widths = (rows[0] ?? []).map((_, i) =>
        Math.min(40, Math.max(8, ...rows.slice(0, 200).map((r) => lengthOf(r[i]) + 2))),
    );
    const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`);
    const lines = rows.map(
        (r, y) =>
            `<row r="${y + 1}">${r.map((value, x) => cell(value, `${column(x)}${y + 1}`, y === 0)).join('')}</row>`,
    );
    return `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView${rtl ? ' rightToLeft="1"' : ''} workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols.join('')}</cols><sheetData>${lines.join('')}</sheetData></worksheet>`;
}

/** Style 0: text. 1: a heading. 2 and up: an amount with 0, 1, 2… decimals. */
function styles(): string {
    const each = <T>(make: (decimals: number) => T) =>
        Array.from({length: MOST_DECIMALS + 1}, (_, d) => make(d));
    const formats = each(
        (d) => `<numFmt numFmtId="${170 + d}" formatCode="0${d ? `.${'0'.repeat(d)}` : ''}"/>`,
    );
    const text = (font: number) =>
        `<xf numFmtId="49" fontId="${font}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`;
    const amounts = each(
        (d) =>
            `<xf numFmtId="${170 + d}" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>`,
    );
    return `${HEAD}<styleSheet xmlns="${MAIN}"><numFmts count="${formats.length}">${formats.join('')}</numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${2 + amounts.length}">${text(0)}${text(1)}${amounts.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

const CRC = Array.from({length: 256}, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
    let c = 0xffffffff;
    for (const b of bytes) c = (CRC[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

/** Numbers of 2 or 4 bytes, the small end first, as a ZIP wants them. */
function numbers(...all: ReadonlyArray<readonly [value: number, size: 2 | 4]>): Uint8Array {
    const out = new DataView(new ArrayBuffer(all.reduce((n, [, size]) => n + size, 0)));
    let at = 0;
    for (const [value, size] of all) {
        if (size === 2) out.setUint16(at, value, true);
        else out.setUint32(at, value, true);
        at += size;
    }
    return new Uint8Array(out.buffer);
}

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
        out.set(p, at);
        at += p.length;
    }
    return out;
}

/** 1 January 1980, the first day a ZIP knows: the files inside say nothing about when they were made. */
const NO_DAY = 0x21;

function zip(files: ReadonlyArray<readonly [name: string, text: string]>): Uint8Array<ArrayBuffer> {
    const encoder = new TextEncoder();
    const body: Uint8Array[] = [];
    const list: Uint8Array[] = [];
    let at = 0;
    for (const [path, text] of files) {
        const name = encoder.encode(path);
        const data = encoder.encode(text);
        // Version, flags, no compression, time, day, checksum, size twice, length of the name, nothing more.
        const same = [
            [20, 2],
            [0, 2],
            [0, 2],
            [0, 2],
            [NO_DAY, 2],
            [crc32(data), 4],
            [data.length, 4],
            [data.length, 4],
            [name.length, 2],
            [0, 2],
        ] as const;
        const local = [numbers([0x04034b50, 4], ...same), name, data];
        body.push(...local);
        list.push(numbers([0x02014b50, 4], [20, 2], ...same, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), name);
        at += local.reduce((n, p) => n + p.length, 0);
    }
    const size = list.reduce((n, p) => n + p.length, 0);
    const count = files.length;
    const end = numbers([0x06054b50, 4], [0, 2], [0, 2], [count, 2], [count, 2], [size, 4], [at, 4], [0, 2]);
    return join([...body, ...list, end]);
}

/** The whole file. `rtl`: the sheets start on the right, as Arabic is read. */
export function xlsx(tabs: readonly Tab[], rtl: boolean): Uint8Array<ArrayBuffer> {
    const each = (make: (n: number, tab: Tab) => string) => tabs.map((tab, i) => make(i + 1, tab)).join('');
    const styleId = tabs.length + 1;
    return zip([
        [
            '[Content_Types].xml',
            `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((n) => `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`,
        ],
        [
            '_rels/.rels',
            `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${LINKS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        ],
        [
            'xl/workbook.xml',
            `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${LINKS}"><sheets>${each((n, {name}) => `<sheet name="${xml(name)}" sheetId="${n}" r:id="rId${n}"/>`)}</sheets></workbook>`,
        ],
        [
            'xl/_rels/workbook.xml.rels',
            `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${each((n) => `<Relationship Id="rId${n}" Type="${LINKS}/worksheet" Target="worksheets/sheet${n}.xml"/>`)}<Relationship Id="rId${styleId}" Type="${LINKS}/styles" Target="styles.xml"/></Relationships>`,
        ],
        ['xl/styles.xml', styles()],
        ...tabs.map((tab, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(tab, rtl)] as const),
    ]);
}
