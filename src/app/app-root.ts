import {css, html} from 'lit';
import {customElement, query, state} from 'lit/decorators.js';
import {decimalsOf} from '../lib/money/currencies';
import {type Change, type Person, view} from '../lib/record';
import type {EntryPage} from './entry-page';
import './entry-page';
import type {HomePage} from './home-page';
import './home-page';
import {about, onBackButton} from './native';
import {load, save} from './store';
import {LocalizedElement} from './ui';

const SAVED_MS = 5000;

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
    /** An entry is being written, with this person or none yet. */
    @state() private writing: {person: Person | null} | null = null;
    @state() private saved = false;
    @state() private failed = false;
    private phoneCurrency = 'EUR';
    private savedTimer = 0;
    /** A save is running: a second quick tap on Save must not write the entry twice. */
    private saving = false;
    @query('mk-home') private home!: HomePage | null;
    @query('mk-entry') private entry!: EntryPage | null;

    connectedCallback(): void {
        super.connectedCallback();
        void this.start();
    }

    private async start() {
        const {currency} = await about();
        if (currency && decimalsOf(currency) !== null) this.phoneCurrency = currency;
        this.record = view(await load());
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
            return this.home?.back() ?? false;
        });
    }

    private async keep(e: CustomEvent<Change[]>) {
        if (this.saving || !this.writing) return;
        this.saving = true;
        try {
            this.record = view(await save(e.detail));
        } catch {
            this.failed = true;
            return;
        } finally {
            this.saving = false;
        }
        this.close();
        this.saved = true;
        clearTimeout(this.savedTimer);
        this.savedTimer = window.setTimeout(() => {
            this.saved = false;
        }, SAVED_MS);
    }

    private close() {
        this.writing = null;
        this.failed = false;
    }

    render() {
        if (!this.ready) return html`<main></main>`;
        return html`<main id="app" data-testid="app">
            ${
                this.writing
                    ? html`<mk-entry
                          .record=${this.record}
                          .person=${this.writing.person}
                          .phoneCurrency=${this.phoneCurrency}
                          .failed=${this.failed}
                          @mk-close=${this.close}
                          @mk-save=${this.keep}
                      ></mk-entry>`
                    : html`<mk-home
                          .record=${this.record}
                          .saved=${this.saved}
                          @mk-add=${(e: CustomEvent<Person | null>) => {
                              this.saved = false;
                              this.writing = {person: e.detail};
                          }}
                      ></mk-home>`
            }
        </main>`;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-app': AppRoot;
    }
}
