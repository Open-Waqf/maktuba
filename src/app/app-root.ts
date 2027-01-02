import {css, html, nothing} from 'lit';
import {customElement, query, state} from 'lit/decorators.js';
import {dayFull, today} from '../lib/day';
import {getLocale, t} from '../lib/i18n';
import {decimalsOf} from '../lib/money/currencies';
import {readableFile} from '../lib/readable';
import {type Change, type Note, type Part, type Person, settleDoubts, view} from '../lib/record';
import type {CopyFolder, CopyPage} from './copy-page';
import './copy-page';
import type {EntryPage} from './entry-page';
import './entry-page';
import type {Export, ExportPage, ExportState} from './export-page';
import './export-page';
import type {ForgivePage} from './forgive-page';
import './forgive-page';
import type {HomePage} from './home-page';
import './home-page';
import type {KeyCheck, KeyPage, KeySheet, Sheet} from './key-page';
import './key-page';
import './lock-page';
import type {Movement} from '../lib/money/entry';
import type {Balance} from '../lib/money/ledger';
import {about, type CopyState, onAway, onBackButton, photoOfKey, printPage, saveFile, shield} from './native';
import type {PersonForm} from './person-form';
import type {ReadablePage, ReadableState} from './readable-page';
import './readable-page';
import {toBase64} from '../lib/record-file';
import type {RestorePage, RestoreProblem} from './restore-page';
import './restore-page';
import './person-form';
import type {PersonPage} from './person-page';
import './person-page';
import type {StatementPage} from './statement-page';
import './statement-page';
import type {ImportPlan} from '../lib/import';
import type {ImportPage} from './import-page';
import './import-page';
import type {NotePage} from './note-page';
import type {LanguagePage, SettingsPage} from './settings-page';
import './note-page';
import './settings-page';
import type {TotalsPage} from './totals-page';
import './totals-page';
import {
    checkKey,
    chooseFolder,
    copyOut,
    copyState,
    type Gate,
    gate,
    type Health,
    health,
    type KeyStatus,
    keyStatus,
    load,
    lookAtFolder,
    markCopy,
    onCopy,
    pickCopy,
    restorable,
    restore,
    save,
    sendRecord,
    shownKey,
    type Typed,
    unlock,
    unlockWith,
    writtenDay,
} from './record-store';
import {type Add, LocalizedElement, type Saved} from './ui';

/** Long enough to read the line and reach "Correct". */
const SAVED_MS = 8000;

/** More than the print screen needs to open. */
const OPENING_MS = 3000;

/** Away for this long, the record is covered until the phone sees the fingerprint or the screen lock again. */
const AWAY_MS = 60_000;

/** A screen about the key or the copy, over home. */
type Panel =
    | 'settings'
    | 'language'
    | 'folder'
    | 'import'
    | 'readable'
    | 'key'
    | 'sheet'
    | 'check'
    | 'copy'
    | 'restore';

/** The entry being written: with this person or none yet, correcting one, closing a balance, or writing one again. */
interface Writing {
    readonly person: Person | null;
    readonly old: Movement | null;
    readonly full: Balance | null;
    readonly like: Movement | null;
}

@customElement('mk-app')
export class AppRoot extends LocalizedElement {
    static styles = css`
        :host {
            display: block;
            box-sizing: border-box;
            height: 100%;
            max-width: 560px;
            margin: 0 auto;
            padding-top: var(--inset-top);
            padding-bottom: var(--inset-bottom);
        }
        main,
        mk-lock {
            height: 100%;
        }
        [hidden] {
            display: none;
        }
        main {
            position: relative;
        }
        .refused {
            position: absolute;
            inset-inline: 12px;
            bottom: calc(12px + var(--inset-bottom));
            margin: 0;
            padding: 10px 12px;
            border-radius: var(--round-m);
            background: var(--danger-bg);
            color: var(--danger);
            font-size: var(--size-s);
            box-shadow: 0 2px 10px rgb(0 0 0 / 25%);
        }
    `;

    @state() private record = view([]);
    @state() private ready = false;
    /** Whether the record may be seen. When not, the lock screen is in front of everything. */
    @state() private gate: Gate = 'open';
    /** The phone's prompt is open, or on its way. */
    private asking = false;
    @state() private keyStatus: KeyStatus = {made: false, checked: null, secure: true};
    /** The screens about the key that are open, the last one in front. */
    @state() private panel: readonly Panel[] = [];
    /** The key, while its screens are open. */
    @state() private secret: Uint8Array | null = null;
    /** Why the key typed last was not taken. */
    @state() private typed: Typed | 'failed' | null = null;
    @state() private justChecked = false;
    @state() private sheetFailed = false;
    /** Why the photo of the printed key taken last did not check it. */
    @state() private photo: 'none' | 'other' | 'failed' | 'not_saved' | null = null;
    private shooting = false;
    /** Which half of the record home shows. */
    @state() private tab: 'debts' | 'family' = 'debts';
    /** The line for the family being written: a new one in a part, or an old one. */
    @state() private noting: {part: Part; old: Note | null} | null = null;
    /** The copy outside the phone. Null where there is none to speak of (a browser). */
    @state() private copy: CopyState | null = null;
    /** The readable file is being made, and how the last one ended. */
    @state() private reading = false;
    @state() private readable: ReadableState = null;
    /** The folder screen is open, or a copy is being tried. */
    @state() private copying = false;
    /** The phone could not open its folder screen. */
    @state() private noFolderScreen = false;
    /** What can be brought back here: a record that came with the phone, or a copy on an empty app. */
    @state() private back: {came: string | null; empty: boolean} = {came: null, empty: false};
    /** The day the copy chosen for the restore was written. */
    @state() private pickedDay: string | null = null;
    @state() private restoreProblem: RestoreProblem | null = null;
    @state() private restoring = false;
    /** The day of the copy just brought back, until the owner has read it. */
    @state() private restored: string | null = null;
    /** The day this phone's record was last written. */
    @state() private written: string | null = null;
    /** Why nothing can be written: said when the owner tries. */
    @state() private refused = false;
    private refusedTimer = 0;
    /** What is wrong with the record file, if anything. */
    @state() private health: Health = {problem: null, unread: 0};
    /** The id of the person whose page is open. */
    @state() private opened: string | null = null;
    /** What is being changed about that person. */
    @state() private editing: 'about' | 'agreed' | null = null;
    @state() private writing: Writing | null = null;
    /** The debt being forgiven, of the person whose page is open. */
    @state() private forgiving: Balance | null = null;
    @state() private counting = false;
    /** The statement of that person is open. */
    @state() private stating = false;
    /** The page to sign is open, over home or the totals. */
    @state() private exporting = false;
    @state() private exported: ExportState = null;
    @state() private printing = false;
    @state() private saved: Saved = null;
    @state() private unfolded = false;
    /** How far each page was scrolled, to come back to the same place. */
    private places = {home: 0, person: 0};
    @state() private failed = false;
    private phoneCurrency = 'EUR';
    private savedTimer = 0;
    /** A save is running: a second quick tap on Save must not write the entry twice. */
    private saving = false;
    @query('mk-home') private home!: HomePage | null;
    @query('mk-person-page') private page!: PersonPage | null;
    @query('mk-person-form') private form!: PersonForm | null;
    @query('mk-entry') private entry!: EntryPage | null;
    @query('mk-note') private note!: NotePage | null;
    @query('mk-forgive') private forgive!: ForgivePage | null;
    @query('mk-export') private exporter!: ExportPage | null;
    @query('mk-totals') private totals!: TotalsPage | null;
    @query('mk-statement') private statement!: StatementPage | null;
    @query(
        'mk-settings, mk-language, mk-copy-folder, mk-import, mk-readable, mk-key, mk-key-sheet, mk-key-check, mk-copy, mk-restore',
    )
    private keyScreen!:
        | SettingsPage
        | LanguagePage
        | CopyFolder
        | ImportPage
        | KeyPage
        | KeySheet
        | KeyCheck
        | CopyPage
        | RestorePage
        | ReadablePage
        | null;

    connectedCallback(): void {
        super.connectedCallback();
        // A copy written after a save, which nobody waits for.
        onCopy((copy) => {
            this.copy = copy;
        });
        void this.start();
    }

    private async start() {
        const {currency} = await about();
        if (currency && decimalsOf(currency) !== null) this.phoneCurrency = currency;
        const at = await gate();
        if (at === 'open') await this.show();
        else this.gate = at;
        if (at === 'locked') void this.pass();
        await this.updateComplete;
        // The startup test reads this mark (tests/e2e/startup.spec.ts).
        performance.mark('mk-ready');
    }

    /** The record is open: draw it. */
    private async show() {
        this.record = view(await load());
        this.health = await health();
        this.keyStatus = await keyStatus();
        this.written = await writtenDay();
        this.back = await restorable();
        // A record that came back with the phone waits for its key: nothing else can be done.
        if (this.back.came && !this.panel.includes('restore')) this.panel = ['restore'];
        this.ready = true;
        this.gate = 'open';
        void this.lookAtCopy();
    }

    /** The owner chooses the copy to bring back. */
    private async pick() {
        if (this.restoring) return;
        this.restoring = true;
        this.restoreProblem = null;
        try {
            const got = await pickCopy();
            if (got === 'stopped') return;
            if (typeof got === 'string') this.restoreProblem = got;
            else this.pickedDay = got.written;
        } finally {
            this.restoring = false;
        }
    }

    /** The key was given: the record comes back, or nothing changes. */
    private async bringBack(key: string) {
        if (this.restoring) return;
        this.restoring = true;
        this.restoreProblem = null;
        try {
            const got = await restore(key, t('lock.prompt')).catch(() => 'failed' as const);
            if (typeof got === 'string') {
                this.restoreProblem = got;
                return;
            }
            this.panel = [];
            this.pickedDay = null;
            await this.show();
            this.restored = got.day;
            if (got.gate !== 'open') this.gate = got.gate;
        } finally {
            this.restoring = false;
        }
    }

    private async bringBackByPhoto() {
        if (this.restoring) return;
        this.restoreProblem = null;
        const taken = await photoOfKey();
        if (taken === 'stopped') return;
        if (typeof taken === 'string') this.restoreProblem = taken === 'none' ? 'none' : 'no_camera';
        else await this.bringBack(taken.text);
    }

    /** Another phone continues this record. Says so when the owner tries to write, and true then. */
    private refuse(): boolean {
        if (!this.copy?.moved) return false;
        this.refused = true;
        clearTimeout(this.refusedTimer);
        this.refusedTimer = window.setTimeout(() => {
            this.refused = false;
        }, SAVED_MS);
        return true;
    }

    /** What Android knows about the copy. A change that never reached the folder is tried again. */
    private async lookAtCopy() {
        this.copy = await copyState();
        // The folder is asked, which can take a moment: does another phone continue this record?
        if (this.copy?.folder) this.copy = await lookAtFolder();
        if (this.copy?.folder && this.copy.pending && !this.copy.moved && !this.copying) await this.tryCopy();
    }

    private async tryCopy() {
        this.copying = true;
        try {
            this.copy = await copyOut();
        } finally {
            this.copying = false;
        }
    }

    /** Opens Android's folder screen. The first copy is written as soon as a folder is chosen. */
    private async folder() {
        if (this.copying) return;
        this.copying = true;
        this.noFolderScreen = false;
        try {
            const got = await chooseFolder();
            if (got === 'stopped') return;
            if (got === 'failed') {
                this.noFolderScreen = true;
                if (this.panel.at(-1) !== 'copy') {
                    this.remember();
                    this.panel = ['copy'];
                }
                return;
            }
            this.copy = got;
            if (this.panel.at(-1) === 'copy') this.closePanel();
        } finally {
            this.copying = false;
        }
    }

    /** "Not now": the question is not asked again, and home keeps a line. */
    private async notNow() {
        this.closePanel();
        this.copy = await markCopy({asked: true});
    }

    /** Asks the phone for the fingerprint or the screen lock. The lock screen stays when it is refused. */
    private async pass() {
        if (this.asking) return;
        this.asking = true;
        try {
            const at = await unlock(t('lock.prompt'));
            if (at === 'open') await this.show();
            else this.gate = at;
        } finally {
            this.asking = false;
        }
    }

    /** The phone lost its key, and the owner typed the printed one. */
    private async passWith({detail}: CustomEvent<string>) {
        if (this.asking) return;
        this.asking = true;
        try {
            const got = await unlockWith(detail, t('lock.prompt'));
            this.typed = got === 'open' ? null : got;
            if (got === 'open') await this.show();
        } finally {
            this.asking = false;
        }
    }

    /**
     * The whole record in a file anyone can read. The phone asks for the fingerprint or the screen lock
     * each time, as it does to open the app: an open record is not enough. Nothing is made before that.
     */
    private async saveReadable() {
        if (this.reading || this.asking) return;
        this.reading = true;
        this.asking = true;
        this.readable = null;
        try {
            const passed = await unlock(t('readable.save')).finally(() => (this.asking = false));
            if (passed !== 'open' || this.gate !== 'open') return;
            const done = await saveFile({
                name: `${t('app.name')} ${today()}.xlsx`,
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                data: toBase64(readableFile(this.record)),
            });
            this.readable = done === 'stopped' ? null : done;
        } catch {
            this.readable = 'failed';
        } finally {
            this.reading = false;
        }
    }

    private async openKey() {
        const secret = await shownKey(t('key.prompt'));
        if (!secret) return;
        if (!this.panel.length) this.remember();
        this.secret = secret;
        this.keyStatus = await keyStatus();
        this.justChecked = false;
        this.saved = null;
        this.panel = [...this.panel, 'key'];
    }

    private closePanel() {
        this.panel = this.panel.slice(0, -1);
        this.typed = null;
        this.sheetFailed = false;
        this.photo = null;
        this.noFolderScreen = false;
        this.restoreProblem = null;
        this.pickedDay = null;
        if (!this.panel.length) {
            this.secret = null;
            void this.scrollBack();
        }
    }

    private async check({detail}: CustomEvent<string>) {
        const got = await checkKey(detail).catch(() => 'failed' as const);
        if (got !== 'right') {
            this.typed = got;
            return;
        }
        this.keyStatus = await keyStatus();
        this.closePanel();
        this.justChecked = true;
    }

    /** The owner photographs the printed key: the same check as typing it, without the typing. */
    private async photograph() {
        if (this.shooting) return;
        this.shooting = true;
        this.photo = null;
        this.justChecked = false;
        try {
            const taken = await photoOfKey();
            if (taken === 'stopped') return;
            if (typeof taken === 'string') {
                this.photo = taken;
                return;
            }
            const got = await checkKey(taken.text).catch(() => 'failed' as const);
            if (got === 'right') {
                this.keyStatus = await keyStatus();
                this.justChecked = true;
            } else this.photo = got === 'other' ? 'other' : got === 'failed' ? 'not_saved' : 'none';
        } finally {
            this.shooting = false;
        }
    }

    private async printSheet({detail: {html, name}}: CustomEvent<Sheet>) {
        this.printing = true;
        this.sheetFailed = false;
        const opened = window.setTimeout(() => {
            this.printing = false;
        }, OPENING_MS);
        this.sheetFailed = (await printPage(html, name)) === 'failed';
        clearTimeout(opened);
        this.printing = false;
    }

    /** Whether a key is on the screen, shown or being typed. */
    private keyShown = false;

    protected updated(): void {
        const shown =
            this.gate === 'lost' ||
            this.panel.some((p) => p === 'key' || p === 'sheet' || p === 'check' || p === 'restore');
        if (shown === this.keyShown) return;
        this.keyShown = shown;
        shield(shown);
    }

    firstUpdated(): void {
        onAway(
            AWAY_MS,
            () => {
                if (this.gate === 'open' && this.keyStatus.made && this.keyStatus.secure)
                    this.gate = 'locked';
            },
            () => {
                if (this.gate === 'locked') void this.pass();
                // A screen lock set or removed while away shows at once.
                else if (this.ready) {
                    void keyStatus().then((status) => (this.keyStatus = status));
                    // Android may have written the copy while the app was away.
                    void this.lookAtCopy();
                }
            },
        );
        // Android Back: one step back, and out of the app from the home screen.
        onBackButton(() => {
            if (this.gate !== 'open') return false;
            // A record that waits for its key has no way back: Back leaves the app.
            if (this.keyScreen) return this.keyScreen.back() !== false;
            if (this.entry) {
                this.entry.back();
                return true;
            }
            if (this.forgive) {
                this.forgive.back();
                return true;
            }
            if (this.exporter) {
                this.exporter.back();
                return true;
            }
            if (this.totals) {
                this.totals.back();
                return true;
            }
            if (this.statement) {
                this.statement.back();
                return true;
            }
            if (this.note) {
                this.note.back();
                return true;
            }
            if (this.form) {
                this.form.back();
                return true;
            }
            if (this.page) {
                this.page.back();
                return true;
            }
            return this.home?.back() ?? false;
        });
    }

    /** Writes everything or nothing. */
    private async writeDown(added: readonly Change[]): Promise<void> {
        this.record = view(await save((written) => settleDoubts(written, added)));
        // The first save makes the key.
        if (!this.keyStatus.made) this.keyStatus = await keyStatus();
    }

    /** The same for a screen that shows `failed`. False when it could not. One at a time. */
    private async store(added: readonly Change[]): Promise<boolean> {
        this.saving = true;
        try {
            await this.writeDown(added);
            this.failed = false;
            return true;
        } catch {
            this.failed = true;
            return false;
        } finally {
            this.saving = false;
        }
    }

    private async keepPerson(e: CustomEvent<Person>) {
        if (this.refuse()) return;
        if (this.saving || !(await this.store([e.detail]))) return;
        this.editing = null;
    }

    /** Old records, all of them or none. Then home, which says how many came in. */
    private async bringIn({detail}: CustomEvent<ImportPlan>) {
        if (this.saving || !detail.lines.length || !(await this.store(detail.changes))) return;
        this.panel = [];
        this.tab = 'debts';
        this.say({brought: detail.lines.length});
        void this.scrollBack();
    }

    private async keepNote(e: CustomEvent<Change[]>) {
        if (this.saving || !this.noting || !(await this.store(e.detail))) return;
        this.noting = null;
        void this.scrollBack();
    }

    private async keep(e: CustomEvent<Change[]>) {
        if (this.saving || !(this.writing || this.forgiving) || !(await this.store(e.detail))) return;
        this.stopWriting();
        const entry = e.detail.find((c) => c.type === 'movement');
        const forgiven = e.detail.some((c) => c.type === 'forgiveness');
        this.say(entry ? {entry} : forgiven ? 'forgiven' : 'cancelled');
        // Now there is something to lose: the question about the copy, once.
        if (this.copy && !this.copy.asked && !this.copy.folder) {
            this.remember();
            this.panel = ['copy'];
        }
    }

    /** From the person page: the question is already closed, and the page stays. */
    private async cancel(e: CustomEvent<Change[]>) {
        if (this.refuse()) return;
        this.saved = null;
        if (!this.saving && (await this.store(e.detail))) this.say('cancelled');
    }

    /** Prints the page. Only when Android says it is done does the count of changes start again. */
    private async print({detail: {owner, day, name, html}}: CustomEvent<Export>) {
        this.printing = true;
        this.exported = null;
        const opened = window.setTimeout(() => {
            this.printing = false;
        }, OPENING_MS);
        try {
            if (owner !== this.record.owner) await this.writeDown([{type: 'owner', name: owner}]);
            const covers = this.record.written;
            const result = await printPage(html, name);
            if (result === 'done') await this.writeDown([{type: 'export', date: day, covers}]);
            this.exported = result === 'done' ? 'done' : result === 'failed' ? 'not_printed' : null;
        } catch {
            this.exported = 'not_saved';
        } finally {
            clearTimeout(opened);
            this.printing = false;
        }
    }

    private openExport() {
        if (!this.counting) this.remember();
        this.saved = null;
        this.exported = null;
        this.exporting = true;
    }

    private say(saved: Saved) {
        this.saved = saved;
        clearTimeout(this.savedTimer);
        this.savedTimer = window.setTimeout(() => {
            this.saved = null;
        }, SAVED_MS);
    }

    private stopWriting() {
        this.writing = null;
        this.forgiving = null;
        this.failed = false;
        void this.scrollBack();
    }

    private write(writing: Partial<Writing>) {
        if (this.refuse()) return;
        this.remember();
        this.saved = null;
        this.failed = false;
        this.writing = {person: null, old: null, full: null, like: null, ...writing};
    }

    private edit(e: CustomEvent<'about' | 'agreed'>) {
        if (this.refuse()) return;
        this.forgiving = null;
        this.saved = null;
        this.failed = false;
        this.editing = e.detail;
    }

    private get scroller(): Element | null {
        return (this.page ?? this.home)?.renderRoot.querySelector('.body') ?? null;
    }

    private remember() {
        this.places[this.page ? 'person' : 'home'] = this.scroller?.scrollTop ?? 0;
    }

    private async scrollBack() {
        await this.updateComplete;
        const shown = this.page ?? this.home;
        await shown?.updateComplete;
        if (this.scroller) this.scroller.scrollTop = this.places[this.page ? 'person' : 'home'];
    }

    private screen() {
        const {writing, record, saved, secret} = this;
        const person = this.opened && record.people.get(this.opened);
        const panel = this.panel.at(-1);
        if (panel === 'restore')
            return html`<mk-restore
                .came=${this.back.came}
                .day=${this.pickedDay}
                .problem=${this.restoreProblem}
                .busy=${this.restoring}
                @mk-pick=${this.pick}
                @mk-photo=${this.bringBackByPhoto}
                @mk-typing=${() => {
                    this.restoreProblem = null;
                }}
                @mk-typed=${(e: CustomEvent<string>) => this.bringBack(e.detail)}
                @mk-close=${this.closePanel}
            ></mk-restore>`;
        if (panel === 'copy')
            return html`<mk-copy
                .failed=${this.noFolderScreen}
                .busy=${this.copying}
                @mk-folder=${this.folder}
                @mk-close=${this.notNow}
            ></mk-copy>`;
        if (panel === 'check')
            return html`<mk-key-check
                .result=${this.typed}
                @mk-typed=${this.check}
                @mk-close=${this.closePanel}
            ></mk-key-check>`;
        if (panel === 'sheet' && secret)
            return html`<mk-key-sheet
                .secret=${secret}
                .failed=${this.sheetFailed}
                .opening=${this.printing}
                @mk-print=${this.printSheet}
                @mk-close=${this.closePanel}
            ></mk-key-sheet>`;
        if (panel === 'key' && secret)
            return html`<mk-key
                .secret=${secret}
                .status=${this.keyStatus}
                .just=${this.justChecked}
                .photo=${this.photo}
                @mk-photo=${this.photograph}
                @mk-sheet=${() => {
                    this.panel = [...this.panel, 'sheet'];
                }}
                @mk-check=${() => {
                    this.panel = [...this.panel, 'check'];
                }}
                @mk-close=${this.closePanel}
            ></mk-key>`;
        if (panel === 'language') return html`<mk-language @mk-close=${this.closePanel}></mk-language>`;
        if (panel === 'import')
            return html`<mk-import
                .record=${this.record}
                .failed=${this.failed}
                .busy=${this.saving}
                @mk-import=${this.bringIn}
                @mk-close=${this.closePanel}
            ></mk-import>`;
        if (panel === 'readable')
            return html`<mk-readable
                .secure=${this.keyStatus.secure}
                .result=${this.readable}
                .busy=${this.reading}
                @mk-readable=${this.saveReadable}
                @mk-close=${this.closePanel}
            ></mk-readable>`;
        if (panel === 'folder' && this.copy)
            return html`<mk-copy-folder
                .copy=${this.copy}
                .busy=${this.copying}
                @mk-folder=${this.folder}
                @mk-close=${this.closePanel}
            ></mk-copy-folder>`;
        if (panel === 'settings')
            return html`<mk-settings
                .status=${this.keyStatus}
                .copy=${this.copy}
                .canImport=${!this.copy?.moved && !this.health.problem}
                @mk-open-import=${() => {
                    if (this.refuse()) return;
                    this.failed = false;
                    this.panel = [...this.panel, 'import'];
                }}
                @mk-open-readable=${() => {
                    this.readable = null;
                    this.panel = [...this.panel, 'readable'];
                }}
                .record=${this.copy !== null && this.record.written > 0}
                @mk-key=${this.openKey}
                @mk-language=${() => {
                    this.panel = [...this.panel, 'language'];
                }}
                @mk-copy-folder=${() => {
                    this.panel = [...this.panel, 'folder'];
                }}
                @mk-copy-ask=${() => {
                    this.panel = [...this.panel, 'copy'];
                }}
                @mk-copy-send=${() => void sendRecord()}
                @mk-close=${this.closePanel}
            ></mk-settings>`;
        if (this.noting)
            return html`<mk-note
                .record=${record}
                .kind=${this.noting.part}
                .old=${this.noting.old}
                .failed=${this.failed}
                @mk-close=${() => {
                    this.noting = null;
                    this.failed = false;
                    void this.scrollBack();
                }}
                @mk-save=${this.keepNote}
            ></mk-note>`;
        if (writing)
            return html`<mk-entry
                .record=${record}
                .person=${writing.person}
                .old=${writing.old}
                .full=${writing.full}
                .like=${writing.like}
                .phoneCurrency=${this.phoneCurrency}
                .failed=${this.failed}
                @mk-close=${this.stopWriting}
                @mk-save=${this.keep}
            ></mk-entry>`;
        if (person && this.forgiving)
            return html`<mk-forgive
                .record=${record}
                .person=${person}
                .balance=${this.forgiving}
                .failed=${this.failed}
                @mk-close=${this.stopWriting}
                @mk-save=${this.keep}
                @mk-edit=${this.edit}
            ></mk-forgive>`;
        if (person && this.stating)
            return html`<mk-statement
                .record=${record}
                .person=${person}
                @mk-close=${() => {
                    this.stating = false;
                    void this.scrollBack();
                }}
            ></mk-statement>`;
        if (person && this.editing)
            return html`<mk-person-form
                .record=${record}
                .person=${person}
                .topic=${this.editing}
                .failed=${this.failed}
                @mk-close=${() => {
                    this.editing = null;
                    this.failed = false;
                }}
                @mk-person-save=${this.keepPerson}
            ></mk-person-form>`;
        if (person)
            return html`<mk-person-page
                .record=${record}
                .person=${person}
                .saved=${saved}
                .failed=${this.failed}
                @mk-edit=${this.edit}
                @mk-cancel=${this.cancel}
                @mk-statement=${() => {
                    this.remember();
                    this.saved = null;
                    this.failed = false;
                    this.stating = true;
                }}
                @mk-forgive=${(e: CustomEvent<Balance>) => {
                    if (this.refuse()) return;
                    this.remember();
                    this.saved = null;
                    this.failed = false;
                    this.forgiving = e.detail;
                }}
                @mk-person-save=${this.keepPerson}
                @mk-close=${() => {
                    this.opened = null;
                    this.failed = false;
                    this.saved = null;
                    void this.scrollBack();
                }}
            ></mk-person-page>`;
        if (this.exporting)
            return html`<mk-export
                .record=${record}
                .result=${this.exported}
                .opening=${this.printing}
                @mk-print=${this.print}
                @mk-close=${() => {
                    this.exporting = false;
                    if (!this.counting) void this.scrollBack();
                }}
            ></mk-export>`;
        if (this.counting)
            return html`<mk-totals
                .record=${record}
                @mk-export=${this.openExport}
                @mk-close=${() => {
                    this.counting = false;
                    void this.scrollBack();
                }}
            ></mk-totals>`;
        return html`<mk-home
            .record=${record}
            .health=${this.health}
            .keyStatus=${this.keyStatus}
            .copy=${this.copy}
            .tab=${this.tab}
            @mk-tab=${(e: CustomEvent<'debts' | 'family'>) => {
                this.tab = e.detail;
            }}
            @mk-note=${(e: CustomEvent<{part: Part; old: Note | null}>) => {
                if (this.refuse()) return;
                this.remember();
                this.saved = null;
                this.failed = false;
                this.noting = e.detail;
            }}
            .copying=${this.copying}
            .canRestore=${this.back.empty}
            .restored=${this.restored}
            .readOnly=${this.copy?.moved ? (this.written ?? '') : null}
            @mk-restore=${() => {
                this.panel = ['restore'];
            }}
            @mk-restored-ok=${() => {
                this.restored = null;
            }}
            .saved=${saved}
            .unfolded=${this.unfolded}
            @mk-folder=${this.folder}
            @mk-copy-retry=${this.tryCopy}
            @mk-copy-send=${() => void sendRecord()}
            @mk-copy-noted=${async () => {
                this.copy = await markCopy({noted: true});
            }}
            @mk-fold=${() => {
                this.unfolded = !this.unfolded;
            }}
            @mk-export=${this.openExport}
            @mk-key=${this.openKey}
            @mk-settings=${() => {
                this.remember();
                this.saved = null;
                this.panel = ['settings'];
            }}
            @mk-totals=${() => {
                this.remember();
                this.saved = null;
                this.counting = true;
            }}
            @mk-open=${(e: CustomEvent<Person>) => {
                this.remember();
                this.saved = null;
                this.opened = e.detail.id;
            }}
        ></mk-home>`;
    }

    render() {
        const covered = this.gate !== 'open';
        // The lock screen is in front. What was open stays as it was behind it, so nothing typed is lost.
        const lock = covered
            ? html`<mk-lock
                  .lost=${this.gate === 'lost'}
                  .result=${this.typed === 'failed' ? null : this.typed}
                  @mk-unlock=${this.pass}
                  @mk-typed=${this.passWith}
              ></mk-lock>`
            : nothing;
        if (!this.ready) return html`${lock}<main ?hidden=${covered}></main>`;
        return html`${lock}<main
            id="app"
            data-testid="app"
            ?hidden=${covered}
            @mk-add=${(e: CustomEvent<Add>) => this.write(e.detail)}
            @mk-correct=${({detail: old}: CustomEvent<Movement>) =>
                this.write({old, person: this.record.people.get(old.person) ?? null})}
        >
            ${this.screen()}
            ${
                this.refused && this.written
                    ? html`<p class="refused" role="alert" id="refused" data-testid="refused">
                          ${t('restore.old', {day: dayFull(this.written, getLocale(), 'long')})}
                      </p>`
                    : nothing
            }
        </main>`;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-app': AppRoot;
    }
}
