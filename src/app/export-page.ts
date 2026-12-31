import {css, html, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {dayFull, today} from '../lib/day';
import {getLocale, t} from '../lib/i18n';
import {type PageGroup, pageFamily, pageGroups, printable} from '../lib/page';
import type {RecordView} from '../lib/record';
import {cleanName, NAME_MAX} from '../lib/search';
import {isolate} from '../lib/sentences';
import {backIcon, LocalizedElement, screenStyles} from './ui';

/** What the screen above needs to print, and to remember that it was. */
export interface Export {
    readonly owner: string;
    readonly day: string;
    readonly name: string;
    readonly html: string;
}
export type ExportState = 'done' | 'not_printed' | 'not_saved' | null;

/** The page itself: the same rules on the screen and on paper. */
const pageStyles = css`
    .paper {
        color: #1b2420;
        font-family: system-ui, 'Segoe UI', Roboto, 'Noto Naskh Arabic', 'Noto Sans Arabic', sans-serif;
        font-size: 0.8rem;
        line-height: 1.45;
        overflow-wrap: anywhere;
    }
    .paper h2 {
        margin: 0 0 2px;
        font-size: 1.25em;
    }
    .paper h3 {
        margin: 12px 0 4px;
        padding-bottom: 2px;
        border-bottom: 1.5px solid #1b2420;
        font-size: 1em;
        text-transform: uppercase;
        break-after: avoid;
    }
    .paper p {
        margin: 0;
        color: #56615a;
    }
    .paper ul {
        margin: 0;
        padding: 0;
        list-style: none;
    }
    .paper li {
        display: flex;
        justify-content: space-between;
        gap: 8px;
        padding: 3px 0;
        border-bottom: 1px dotted #c9c5b8;
        break-inside: avoid;
    }
    .paper .sum {
        flex: none;
        max-width: 50%;
        font-weight: 700;
        text-align: end;
    }
    .paper .none {
        margin-top: 12px;
    }
    .paper .end {
        break-inside: avoid;
    }
    .paper .sign {
        display: grid;
        grid-template-columns: 1fr 1fr 1fr;
        gap: 8px;
        margin-bottom: 10px;
        text-align: center;
    }
    .paper .sign span {
        margin-top: 48px;
        padding-top: 3px;
        border-top: 1px solid #1b2420;
    }
`;
/** Paper is read from further away than a phone. */
const PRINT_SIZE = '.paper{font-size:11pt}.paper .sign span{margin-top:22mm}';

/** The page to sign, as it will be printed. Nothing is signed in the app. */
@customElement('mk-export')
export class ExportPage extends LocalizedElement {
    static styles = [
        screenStyles,
        pageStyles,
        css`
            .body {
                display: flex;
                flex-direction: column;
                padding: 0;
            }
            .owner {
                flex: none;
                padding: 4px 16px 12px;
            }
            .owner .quiet {
                padding: 0;
            }
            .says {
                flex: none;
                margin: 0;
                padding: 0 16px 8px;
                color: var(--muted);
                font-size: var(--size-s);
            }
            .viewer {
                flex: 1 0 auto;
                padding: 14px;
                background: #3a3f44;
            }
            .viewer .paper {
                padding: 16px 14px;
                border-radius: var(--round-s);
                background: #ffffff;
            }
            .center {
                border: 0;
                padding: 0;
                text-align: center;
            }
            .foot .problem {
                margin: 0;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) result: ExportState = null;
    /** The print screen is on its way: a second tap must not open two. */
    @property({type: Boolean}) opening = false;
    /** The name as typed, or null when the remembered one is used. */
    @state() private typed: string | null = null;
    @query('.paper') private paper!: HTMLElement;

    back(): void {
        this.tell('mk-close');
    }

    /** The remembered name is on the page again once it is saved. */
    willUpdate(changed: Map<string, unknown>): void {
        if (changed.has('record') && this.record.owner && this.typed !== null)
            if (cleanName(this.typed) === this.record.owner) this.typed = null;
    }

    private get owner(): string {
        return this.typed === null ? this.record.owner : cleanName(this.typed);
    }

    private print() {
        if (this.opening) return;
        const day = today();
        const name = `${t('app.name')} ${day}`;
        const styles = pageStyles.cssText + PRINT_SIZE;
        const html = printable(name, styles, this.paper.outerHTML);
        this.tell<Export>('mk-print', {owner: this.owner, day, name, html});
    }

    private name() {
        if (this.typed === null && this.record.owner)
            return html`<button
                class="quiet"
                id="rename"
                data-testid="rename"
                @click=${() => {
                    this.typed = this.record.owner;
                }}
            >
                ${t('export.rename')}
            </button>`;
        return html`<label class="name" for="owner">${t('export.name')}</label>
            <input
                class="input"
                id="owner"
                data-testid="owner"
                autocomplete="off"
                maxlength=${NAME_MAX}
                dir="auto"
                .value=${this.typed ?? ''}
                @input=${(e: Event) => {
                    this.typed = (e.target as HTMLInputElement).value;
                }}
            />`;
    }

    private group({title, lines}: PageGroup) {
        return html`<h3>${title}</h3>
            <ul>
                ${lines.map((l) => html`<li><span>${l.text}</span>${l.amount ? html`<span class="sum">${l.amount}</span>` : nothing}</li>`)}
            </ul>`;
    }

    render() {
        const family = pageFamily(this.record);
        const groups = [...pageGroups(this.record), ...family];
        const {result} = this;
        return html`
            <header>
                <button
                    class="round"
                    id="export-back"
                    data-testid="export-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t(family.length ? 'family.pdf' : 'export.title')}</h1>
            </header>
            <div class="body">
                <p class="says" id="export-what" data-testid="export-what">
                    ${t(family.length ? 'family.pdf_what' : 'export.what')}
                </p>
                <div class="owner">${this.name()}</div>
                <div class="viewer">
                    <div class="paper" id="page" data-testid="page">
                        <h2>${t('page.head', {name: isolate(this.owner || '…')})}</h2>
                        <p>${t('page.date', {day: dayFull(today(), getLocale(), 'long')})}</p>
                        ${
                            groups.length
                                ? groups.map((g) => this.group(g))
                                : html`<p class="none">${t('page.nothing')}</p>`
                        }
                        <div class="end">
                            <div class="sign">
                                <span>${t('page.owner')}</span>
                                <span>${t('page.witness1')}</span>
                                <span>${t('page.witness2')}</span>
                            </div>
                            <p>${t('page.end')}</p>
                        </div>
                    </div>
                </div>
            </div>
            <div class="foot">
                ${
                    result === 'not_printed' || result === 'not_saved'
                        ? html`<p class="problem" role="alert" data-testid="failed">
                              ${t(result === 'not_printed' ? 'export.failed' : 'notes.failed')}
                          </p>`
                        : nothing
                }
                <button
                    class="btn"
                    id="print"
                    data-testid="print"
                    ?disabled=${!this.owner}
                    @click=${this.print}
                >
                    ${t('export.print')}
                </button>
                <p class="hint center" role="status" data-testid="export-hint">
                    ${t(result === 'done' ? 'export.done' : 'export.sign')}
                </p>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-export': ExportPage;
    }
}
