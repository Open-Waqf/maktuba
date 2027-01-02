import {crc32} from 'node:zlib';
import {describe, expect, it} from 'vitest';
import {type Cell, xlsx} from '../../src/lib/xlsx';

/** Reads the file back from its own list, as a spreadsheet app does. */
function unzip(bytes: Uint8Array): Map<string, string> {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const end = bytes.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    const files = new Map<string, string>();
    let at = v.getUint32(end + 16, true);
    for (let i = 0; i < v.getUint16(end + 10, true); i++) {
        expect(v.getUint32(at, true)).toBe(0x02014b50);
        const [sum, size, name] = [
            v.getUint32(at + 16, true),
            v.getUint32(at + 24, true),
            v.getUint16(at + 28, true),
        ];
        const local = v.getUint32(at + 42, true);
        expect(v.getUint32(local, true)).toBe(0x04034b50);
        const data = bytes.subarray(local + 30 + name, local + 30 + name + size);
        expect(crc32(data)).toBe(sum);
        files.set(
            new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)),
            new TextDecoder('utf-8', {fatal: true}).decode(data),
        );
        at += 46 + name;
    }
    expect(at).toBe(end);
    return files;
}
const sheetOf = (...row: Cell[]) =>
    unzip(xlsx([{name: 'One', rows: [['Head'], row]}], false)).get('xl/worksheets/sheet1.xml') ?? '';

describe('the Excel file', () => {
    it('is a whole ZIP with one sheet per tab', () => {
        const files = unzip(
            xlsx(
                [
                    {name: 'Debts & more', rows: [['A']]},
                    {name: 'الأشخاص', rows: [['ب']]},
                ],
                true,
            ),
        );
        expect([...files.keys()]).toEqual([
            '[Content_Types].xml',
            '_rels/.rels',
            'xl/workbook.xml',
            'xl/_rels/workbook.xml.rels',
            'xl/styles.xml',
            'xl/worksheets/sheet1.xml',
            'xl/worksheets/sheet2.xml',
        ]);
        expect(files.get('xl/workbook.xml')).toContain('name="Debts &amp; more"');
        expect(files.get('xl/workbook.xml')).toContain('name="الأشخاص"');
        expect(files.get('xl/worksheets/sheet1.xml')).toContain('rightToLeft="1"');
        expect(sheetOf('x')).not.toContain('rightToLeft');
    });

    it('keeps a text as a text, never a number or a formula', () => {
        for (const text of ['0600000000', '=1+1', '+212600', '-5', '@SUM(A1)'])
            expect(sheetOf(text)).toContain(`t="inlineStr"><is><t xml:space="preserve">${text}</t></is></c>`);
        expect(sheetOf('a <b> & "c"')).toContain('>a &lt;b&gt; &amp; &quot;c&quot;</t>');
    });

    it('leaves out the signs that would spoil the whole file', () => {
        expect(sheetOf('a\u0000b\u001bc\ud800d\uffffe')).toContain('>abcde</t>');
        expect(sheetOf('line 1\nline 2 🙂')).toContain('>line 1\nline 2 🙂</t>');
    });

    it('writes amounts exactly', () => {
        const value = (minor: number, decimals: number) =>
            /<v>(.*)<\/v>/.exec(sheetOf({minor, decimals}))?.[1];
        expect(value(50050, 2)).toBe('500.50');
        expect(value(5, 2)).toBe('0.05');
        expect(value(20500, 3)).toBe('20.500');
        expect(value(1500, 0)).toBe('1500');
        expect(value(99999999999999, 2)).toBe('999999999999.99');
    });
});
