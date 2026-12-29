import {css, html} from 'lit';
import {customElement, query, state} from 'lit/decorators.js';
import {decimalsOf} from '../lib/money/currencies';
import {type Change, type Person, settleDoubts, view} from '../lib/record';
import type {EntryPage} from './entry-page';
import './entry-page';
import type {Export, ExportPage, ExportState} from './export-page';
import './export-page';
import type {ForgivePage} from './forgive-page';
import './forgive-page';
import type {HomePage} from './home-page';
import './home-page';
import type {Movement} from '../lib/money/entry';
import type {Balance} from '../lib/money/ledger';
import {about, onBackButton, printPage} from './native';
import type {PersonForm} from './person-form';
import './person-form';
import type {PersonPage} from './person-page';
import './person-page';
import type {StatementPage} from './statement-page';
import './statement-page';
import type {TotalsPage} from './totals-page';
import './totals-page';
import {type Health, health, load, save} from './record-store';
import {type Add, LocalizedElement, type Saved} from './ui';

/** Long enough to read the line and reach "Correct". */
const SAVED_MS = 8000;

/** More than the print screen needs to open. */
const OPENING_MS = 3000;

/** The entry being written: with this person or none yet, correcting one, or closing a balance. */
interface Writing {
    readonly person: Person | null;
    readonly old: Movement | null;
    readonly full: Balance | null;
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
        main {
            height: 100%;
        }
    `;

    @state() private record = view([]);
    @state() private ready = false;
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
    @query('mk-forgive') private forgive!: ForgivePage | null;
    @query('mk-export') private exporter!: ExportPage | null;
    @query('mk-totals') private totals!: TotalsPage | null;
    @query('mk-statement') private statement!: StatementPage | null;

    connectedCallback(): void {
        super.connectedCallback();
        void this.start();
    }

    private async start() {
        const {currency} = await about();
        if (currency && decimalsOf(currency) !== null) this.phoneCurrency = currency;
        this.record = view(await load());
        this.health = await health();
        this.ready = true;
        await this.updateComplete;
        // The startup test reads this mark (tests/e2e/startup.spec.ts).
        performance.mark('mk-ready');
    }

    firstUpdated(): void {
        // Android Back: one step back, and out of the app from the home screen.
        onBackButton(() => {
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
        if (this.saving || !(await this.store([e.detail]))) return;
        this.editing = null;
    }

    private async keep(e: CustomEvent<Change[]>) {
        if (this.saving || !(this.writing || this.forgiving) || !(await this.store(e.detail))) return;
        this.stopWriting();
        const entry = e.detail.find((c) => c.type === 'movement');
        const forgiven = e.detail.some((c) => c.type === 'forgiveness');
        this.say(entry ? {entry} : forgiven ? 'forgiven' : 'cancelled');
    }

    /** From the person page: the question is already closed, and the page stays. */
    private async cancel(e: CustomEvent<Change[]>) {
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
        this.remember();
        this.saved = null;
        this.failed = false;
        this.writing = {person: null, old: null, full: null, ...writing};
    }

    private edit(e: CustomEvent<'about' | 'agreed'>) {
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
        const {writing, record, saved} = this;
        const person = this.opened && record.people.get(this.opened);
        if (writing)
            return html`<mk-entry
                .record=${record}
                .person=${writing.person}
                .old=${writing.old}
                .full=${writing.full}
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
            .saved=${saved}
            .unfolded=${this.unfolded}
            @mk-fold=${() => {
                this.unfolded = !this.unfolded;
            }}
            @mk-export=${this.openExport}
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
        if (!this.ready) return html`<main></main>`;
        return html`<main
            id="app"
            data-testid="app"
            @mk-add=${(e: CustomEvent<Add>) => this.write(e.detail)}
            @mk-correct=${({detail: old}: CustomEvent<Movement>) =>
                this.write({old, person: this.record.people.get(old.person) ?? null})}
        >
            ${this.screen()}
        </main>`;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-app': AppRoot;
    }
}
