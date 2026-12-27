// Throwaway test page for the four risks of the design (see README.md).
// Invented data only. None of this code is meant to stay.
import {registerPlugin} from '@capacitor/core';

type Res = Record<string, unknown>;
interface SpikePlugin {
    pickFolder(): Promise<Res>;
    writeCopy(o: {name: string; data: string; delayMs?: number}): Promise<Res>;
    folderStatus(): Promise<Res>;
    planCopies(): Promise<Res>;
    keyMake(o: {secret: string}): Promise<Res>;
    keyOpen(): Promise<{secret: string}>;
    localWrite(o: {data: string}): Promise<Res>;
    localRead(): Promise<Res>;
    printPage(o: {html: string; name: string}): Promise<Res>;
}
const Spike = registerPlugin<SpikePlugin>('Spike');

const logEl = document.getElementById('log') as HTMLPreElement;
const log = (label: string, v: unknown) => {
    const t = new Date().toLocaleTimeString();
    logEl.textContent = `${t} ${label}: ${typeof v === 'string' ? v : JSON.stringify(v, null, 1)}\n\n${logEl.textContent}`;
};
const on = (id: string, label: string, fn: () => Promise<unknown>) => {
    (document.getElementById(id) as HTMLButtonElement).onclick = async () => {
        try {
            log(label, await fn());
        } catch (e) {
            log(`${label} FAILED`, e instanceof Error ? e.message : String(e));
        }
    };
};

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// A sample record, encrypted the way the real app would: AES-GCM with a random 256-bit key.
const sample = () =>
    JSON.stringify({format: 1, written: new Date().toISOString(), entries: [{who: 'Youssef', gave: 500, cur: 'EUR'}]});
let recordKey: Uint8Array | null = null;
async function encrypted(): Promise<string> {
    recordKey ??= crypto.getRandomValues(new Uint8Array(32));
    const key = await crypto.subtle.importKey('raw', recordKey as BufferSource, 'AES-GCM', false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv}, key, new TextEncoder().encode(sample())));
    const out = new Uint8Array(4 + 12 + ct.length);
    out.set([77, 75, 84, 1]); // "MKT" + format 1
    out.set(iv, 4);
    out.set(ct, 16);
    return b64(out);
}

on('pick', '1 folder', () => Spike.pickFolder());
on('write', '1 write', async () => Spike.writeCopy({name: 'maktuba-copy.mkt', data: await encrypted()}));
on('writeLater', '1 write later', async () =>
    Spike.writeCopy({name: 'maktuba-copy.mkt', data: await encrypted(), delayMs: 20000}));
on('status', '1 folder now', () => Spike.folderStatus());
on('plan', '1 copies planned', () => Spike.planCopies());

on('keyMake', '2 key made', async () => {
    const secret = crypto.getRandomValues(new Uint8Array(32));
    const r = await Spike.keyMake({secret: b64(secret)});
    sessionStorage.setItem('spike-check', b64(new Uint8Array(await crypto.subtle.digest('SHA-256', secret as BufferSource))));
    return r;
});
on('keyOpen', '2 key opened', async () => {
    const t0 = performance.now();
    const {secret} = await Spike.keyOpen();
    const sum = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(secret) as BufferSource)));
    const before = sessionStorage.getItem('spike-check');
    return {
        bytes: unb64(secret).length,
        sameAsMade: before ? sum === before : 'not known (app was restarted since the key was made)',
        ms: Math.round(performance.now() - t0),
    };
});

on('localWrite', '3 record written', async () => Spike.localWrite({data: await encrypted()}));
on('localRead', '3 record read', () => Spike.localRead());

const page = `<!doctype html><html><head><meta charset="utf-8"><style>
 body{font:12pt/1.5 serif;margin:18mm} h1{font-size:16pt;margin:0} h2{font-size:11pt;border-bottom:1.5px solid #000;margin:14pt 0 4pt}
 .ln{display:flex;justify-content:space-between;border-bottom:1px dotted #999;padding:3pt 0} .a{direction:ltr;unicode-bidi:isolate;font-weight:bold}
 .sig{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12pt;margin-top:40pt} .sig div{border-top:1px solid #000;text-align:center;padding-top:3pt;font-size:10pt}
 section{break-inside:avoid}</style></head><body>
 <section dir="ltr"><h1>Record of Ahmed El Idrissi</h1><div>27 December 2026</div>
 <h2>WHAT I OWE</h2><div class="ln"><span>Karim Tazi, neighbour</span><span class="a">1 500 EUR</span></div>
 <h2>WHAT I KEEP FOR OTHERS (AMANAH)</h2><div class="ln"><span>Khadija, my aunt. For her son Hamza.</span><span class="a">20 000 MAD</span></div>
 <div class="sig"><div>Owner of the record</div><div>First witness</div><div>Second witness</div></div></section>
 <section dir="rtl" lang="ar" style="margin-top:30pt"><h1>سجلّ أحمد الإدريسي</h1><div>27 ديسمبر 2026</div>
 <h2>ما عليّ</h2><div class="ln"><span>كريم التازي، الجار</span><span class="a">1 500 EUR</span></div>
 <h2>أمانات عندي</h2><div class="ln"><span>خالتي خديجة. لابنها حمزة.</span><span class="a">20 000 MAD</span></div>
 <h2>ما لي عند الآخرين</h2><div class="ln"><span>سمير (دَين قد لا يُسدَّد)</span><span class="a">3 000 MAD</span></div>
 <div class="sig"><div>صاحب السجلّ</div><div>الشاهد الأول</div><div>الشاهد الثاني</div></div></section>
 </body></html>`;
on('print', '4 print', () => Spike.printPage({html: page, name: 'Maktuba sample'}));

log('ready', 'tap a button');
