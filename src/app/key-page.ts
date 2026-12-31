import {css, html, nothing, svg} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {dayFull, dayText, today} from '../lib/day';
import {getLocale, t} from '../lib/i18n';
import {digitsOf, QR_PREFIX} from '../lib/key';
import {printable} from '../lib/page';
import {type Qr, qrOf} from '../lib/qr';
import type {KeyStatus, Typed} from './record-store';
import {backIcon, keyField, keyRows, LocalizedElement, screenStyles} from './ui';

/** What the screen above needs to print the sheet. */
export interface Sheet {
    readonly name: string;
    readonly html: string;
}

const qrPicture = (qr: Qr | null) =>
    qr
        ? html`<svg class="qr" viewBox="0 0 ${qr.size} ${qr.size}" aria-hidden="true">
              ${svg`<rect width=${qr.size} height=${qr.size} fill="#ffffff" /><path d=${qr.path} fill="#000000" />`}
          </svg>`
        : html`<div class="qr"></div>`;

/** One text, a row per line: a screen reader and a phone test read it as it is. */
const keyLines = (secret: Uint8Array) =>
    html`<p class="key" id="key-digits" data-testid="key-digits">${keyRows(digitsOf(secret))
        .map((row) => row.trim())
        .join('\n')}</p>`;

/** The header of the three screens. */
const head = (title: string, back: () => void) =>
    html`<header>
        <button class="round" id="key-back" data-testid="key-back" aria-label=${t('nav.back')} @click=${back}>
            <span class="flip">${backIcon}</span>
        </button>
        <h1>${title}</h1>
    </header>`;

const qrStyles = css`
    .qr {
        display: block;
        width: 132px;
        height: 132px;
        margin: 12px auto;
        border-radius: var(--round-s);
        background: #ffffff;
    }
`;

/** The owner's key: to print, then to check. Shown only after the phone's own lock. */
@customElement('mk-key')
export class KeyPage extends LocalizedElement {
    static styles = [
        screenStyles,
        qrStyles,
        css`
            .loss {
                margin: 12px 0 0;
                font-size: var(--size-s);
                color: var(--muted);
            }
            .note {
                margin: 10px 0 0;
                font-size: var(--size-xs);
                color: var(--muted);
            }
            .body .problem {
                margin: 12px 0 0;
            }
            .foot .quiet {
                text-decoration: underline;
            }
            .done {
                margin: 12px 0 0;
                padding: 10px 12px;
                border-radius: var(--round-m);
                background: var(--soft);
                font-size: var(--size-s);
                font-weight: 600;
            }
        `,
    ];

    @property({attribute: false}) secret!: Uint8Array;
    @property({attribute: false}) status!: KeyStatus;
    /** The key was checked a moment ago. */
    @property({type: Boolean}) just = false;
    /** Why the photo taken last did not check the key. */
    @property({attribute: false}) photo: 'none' | 'other' | 'failed' | 'not_saved' | null = null;
    @state() private qr: Qr | null = null;

    back(): void {
        this.tell('mk-close');
    }

    async willUpdate(changed: Map<string, unknown>): Promise<void> {
        if (changed.has('secret')) this.qr = await qrOf(QR_PREFIX + digitsOf(this.secret));
    }

    private problem() {
        const {photo} = this;
        if (!photo) return nothing;
        const text =
            photo === 'none'
                ? t('key.photo_none')
                : photo === 'other'
                  ? t('key.other')
                  : photo === 'failed'
                    ? t('key.photo_failed')
                    : t('notes.failed');
        return html`<p class="problem" role="alert" id="photo-problem" data-testid="photo-problem">${text}</p>`;
    }

    render() {
        const {checked} = this.status;
        return html`
            ${head(t('key.title'), () => this.back())}
            <div class="body" tabindex="0" role="group" aria-label=${t('key.title')}>
                <p class="hint">${t('key.hint')}</p>
                ${qrPicture(this.qr)} ${keyLines(this.secret)}
                ${
                    checked
                        ? html`<p class="done" role="status" id="key-checked" data-testid="key-checked">
                              ${this.just ? html`${t('key.right')}<br />` : nothing}
                              ${t('key.checked', {day: dayText(checked, getLocale())})}
                          </p>`
                        : nothing
                }
                ${this.problem()}
                <p class="loss">${t('key.loss')}</p>
                <p class="note">${t('key.photo_note')}</p>
            </div>
            <div class="foot">
                <button class="btn" id="key-print" data-testid="key-print" @click=${() => this.tell('mk-sheet')}>
                    ${t('key.print')}
                </button>
                <button class="btn ghost" id="key-photo" data-testid="key-photo" @click=${() => this.tell('mk-photo')}>
                    ${t('key.photo')}
                </button>
                <button class="quiet" id="key-type" data-testid="key-type" @click=${() => this.tell('mk-check')}>
                    ${t('key.type')}
                </button>
            </div>
        `;
    }
}

/** The sheet itself: the same rules on the screen and on paper. */
const sheetStyles = css`
    .paper {
        color: #1b2420;
        font-family: system-ui, 'Segoe UI', Roboto, 'Noto Naskh Arabic', 'Noto Sans Arabic', sans-serif;
        font-size: 0.8rem;
        line-height: 1.45;
    }
    .paper h2 {
        margin: 0 0 2px;
        font-size: 1.25em;
    }
    .paper p {
        margin: 0 0 6px;
        color: #56615a;
    }
    .paper .qr {
        display: block;
        width: 46%;
        max-width: 60mm;
        margin: 14px auto;
    }
    .paper .key {
        margin: 0 0 12px;
        padding: 10px;
        border: 1.5px solid #c9c5b8;
        border-radius: 8px;
        background: #ffffff;
        color: #1b2420;
        direction: ltr;
        unicode-bidi: isolate;
        font:
            700 1.25em/1.9 ui-monospace,
            Menlo,
            Consolas,
            monospace;
        letter-spacing: 0.05em;
        text-align: center;
        white-space: pre-line;
    }
`;
/** Paper is read from further away than a phone, and typed back from it. */
const PRINT_SIZE = '.paper{font-size:12pt}';

/** The sheet to print and keep at home, as it will be printed. */
@customElement('mk-key-sheet')
export class KeySheet extends LocalizedElement {
    static styles = [
        screenStyles,
        sheetStyles,
        css`
            .body {
                padding: 14px;
                background: #3a3f44;
            }
            .body .paper {
                padding: 16px 14px;
                border-radius: var(--round-s);
                background: #ffffff;
            }
            .foot .problem {
                margin: 0;
            }
        `,
    ];

    @property({attribute: false}) secret!: Uint8Array;
    /** The print screen could not open. */
    @property({type: Boolean}) failed = false;
    /** The print screen is on its way: a second tap must not open two. */
    @property({type: Boolean}) opening = false;
    @state() private qr: Qr | null = null;
    @query('.paper') private paper!: HTMLElement;

    back(): void {
        this.tell('mk-close');
    }

    async willUpdate(changed: Map<string, unknown>): Promise<void> {
        if (changed.has('secret')) this.qr = await qrOf(QR_PREFIX + digitsOf(this.secret));
    }

    private print() {
        if (this.opening || !this.qr) return;
        const name = t('sheet.title');
        const page = printable(name, sheetStyles.cssText + PRINT_SIZE, this.paper.outerHTML);
        this.tell<Sheet>('mk-print', {name, html: page});
    }

    render() {
        return html`
            ${head(t('key.print'), () => this.back())}
            <div class="body">
                <div class="paper" id="sheet" data-testid="sheet">
                    <h2>${t('sheet.title')}</h2>
                    <p>${t('sheet.date', {day: dayFull(today(), getLocale(), 'long')})}</p>
                    ${qrPicture(this.qr)} ${keyLines(this.secret)}
                    <p>${t('sheet.what')}</p>
                    <p>${t('sheet.worth')}</p>
                </div>
            </div>
            <div class="foot">
                ${
                    this.failed
                        ? html`<p class="problem" role="alert" data-testid="failed">${t('export.failed')}</p>`
                        : nothing
                }
                <button class="btn" id="sheet-print" data-testid="sheet-print" @click=${this.print}>
                    ${t('export.print')}
                </button>
            </div>
        `;
    }
}

/** The owner types the printed key back, to be sure the sheet is right before it is needed. */
@customElement('mk-key-check')
export class KeyCheck extends LocalizedElement {
    static styles = [screenStyles];

    /** Why the key typed last was not taken. */
    @property({attribute: false}) result: Typed | 'failed' | null = null;
    @state() private typed = '';

    back(): void {
        this.tell('mk-close');
    }

    render() {
        const {result} = this;
        return html`
            ${head(t('key.check_title'), () => this.back())}
            <div class="body">
                ${keyField(this.typed, (typed) => {
                    this.typed = typed;
                })}
                ${
                    result
                        ? html`<p class="problem" role="alert" data-testid="key-problem" style="margin-top:10px">
                              ${t(result === 'failed' ? 'notes.failed' : result === 'other' ? 'key.other' : 'key.digit')}
                          </p>`
                        : nothing
                }
            </div>
            <div class="foot">
                <button
                    class="btn"
                    id="key-check"
                    data-testid="key-check"
                    ?disabled=${!this.typed.trim()}
                    @click=${() => this.tell('mk-typed', this.typed)}
                >
                    ${t('key.check')}
                </button>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-key': KeyPage;
        'mk-key-sheet': KeySheet;
        'mk-key-check': KeyCheck;
    }
}
