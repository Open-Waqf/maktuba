import {css, html, nothing} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {dayFull, today} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {
    IMPORT_COLUMNS,
    IMPORT_EXAMPLE,
    IMPORT_HEAD,
    IMPORT_REQUEST,
    type ImportPlan,
    type LineProblem,
    planImport,
    type ReadText,
    readImport,
} from '../lib/import';
import {formatMoney} from '../lib/money/amount';
import type {RecordView} from '../lib/record';
import {copyText} from './native';
import {backIcon, forwardIcon, LocalizedElement, screenStyles} from './ui';

// Written out in full so the translation check sees every key in use.
const PROBLEM: Record<LineProblem, MessageKey> = {
    columns: 'import.bad_columns',
    name: 'import.bad_name',
    date: 'import.bad_date',
    way: 'import.bad_way',
    kind: 'import.bad_kind',
    currency: 'import.bad_currency',
    amount: 'import.bad_amount',
    namesake: 'import.bad_namesake',
};
const COLUMNS: ReadonlyArray<[string, MessageKey]> = [
    ['name', 'import.col_name'],
    ['date', 'import.col_date'],
    ['way', 'import.col_way'],
    ['kind', 'import.col_kind'],
    ['amount', 'import.col_amount'],
    ['currency', 'import.col_currency'],
    ['note', 'import.col_note'],
];

/**
 * Old records brought in as text: from an AI app that read a notebook, or from a sheet. The text is
 * read and shown first. Nothing is written before the owner taps the button.
 */
@customElement('mk-import')
export class ImportPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            p {
                margin: 0 0 10px;
            }
            ol {
                margin: 0 0 12px;
                padding: 0;
                list-style: none;
                counter-reset: step;
            }
            /* Android's text size enlarges the letters and no space around them, so the number has a
               column that grows with it. */
            ol li {
                display: grid;
                grid-template-columns: minmax(22px, auto) 1fr;
                margin: 0 0 6px;
                counter-increment: step;
            }
            ol li::before {
                content: counter(step) '.\\00a0';
            }
            .btn.ghost {
                width: 100%;
                margin-bottom: 10px;
            }
            .warn,
            .left {
                margin: 0 0 10px;
                padding: 10px 12px;
                border-radius: var(--round-m);
                background: var(--warn-bg);
                color: var(--warn);
                font-size: var(--size-s);
            }
            .left {
                background: var(--card);
                border: 1px solid var(--line);
                color: var(--fg);
            }
            .list {
                margin-bottom: 12px;
            }
            textarea.input {
                min-height: 120px;
                font-size: var(--size-s);
            }
            pre {
                margin: 0 0 10px;
                padding: 10px;
                border: 1px solid var(--line);
                border-radius: var(--round-m);
                background: var(--card);
                font-size: 11px;
                line-height: 1.5;
                white-space: pre-wrap;
                overflow-wrap: anywhere;
                direction: ltr;
                text-align: left;
            }
            .sum {
                font-weight: 700;
            }
            .line {
                display: flex;
                gap: 8px;
                padding: 8px 12px;
                border-bottom: 1px solid var(--line);
                font-size: var(--size-s);
            }
            .line:last-child {
                border-bottom: 0;
            }
            .line .main {
                min-width: 0;
                margin-inline-end: auto;
                overflow-wrap: anywhere;
            }
            .line small {
                display: block;
                color: var(--muted);
            }
            .line.bad,
            .line.bad small {
                color: var(--danger);
            }
            .amount {
                flex: none;
                font-weight: 700;
            }
            .small {
                color: var(--muted);
                font-size: var(--size-s);
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({type: Boolean}) failed = false;
    /** A save is on its way: a second tap must not write twice. */
    @property({type: Boolean}) busy = false;
    @state() private text = '';
    /** The pasted text as read, and what it would add. Null until "Check". */
    @state() private read: {found: ReadText; plan: ImportPlan} | null = null;
    @state() private notMeant = false;
    @state() private format = false;
    @state() private copied: boolean | null = null;

    /** Back goes one step: from the format or the list to the first screen, then out. */
    back(): void {
        if (this.format) this.format = false;
        else if (this.read) this.read = null;
        else this.tell('mk-close');
    }

    private async check() {
        const found = readImport(this.text, today());
        this.notMeant = !found;
        this.read = found && {found, plan: await planImport(this.record, found.good)};
    }

    private async copy() {
        this.copied = await copyText(IMPORT_REQUEST);
    }

    private head(title: MessageKey) {
        return html`<header>
            <button
                class="round"
                id="import-back"
                data-testid="import-back"
                aria-label=${t('nav.back')}
                @click=${() => this.back()}
            >
                <span class="flip">${backIcon}</span>
            </button>
            <h1>${t(title)}</h1>
        </header>`;
    }

    private formatScreen() {
        return html`${this.head('import.format')}
            <div class="body" tabindex="0" role="group" aria-label=${t('import.format')}>
                <p>${t('import.format_first')}</p>
                <pre data-testid="import-head">${IMPORT_HEAD}\n${IMPORT_COLUMNS}</pre>
                <div class="list">
                    ${COLUMNS.map(
                        ([name, what]) =>
                            html`<div class="line">
                                <span class="main"><bdi dir="ltr">${name}</bdi><small>${t(what)}</small></span>
                            </div>`,
                    )}
                </div>
                <p class="small">${t('import.example')}</p>
                <pre>${IMPORT_EXAMPLE}</pre>
                <p class="small">${t('import.sheet')}</p>
            </div>`;
    }

    private listScreen({found, plan}: {found: ReadText; plan: ImportPlan}) {
        const count = plan.lines.length;
        // Every line is shown, however many: nothing is brought in that the owner could not read first.
        const bad = [...found.bad, ...plan.bad].sort((a, b) => a.line - b.line);
        const day = (d: string) => dayFull(d, getLocale(), 'short');
        return html`${this.head('import.title')}
            <div class="body" tabindex="0" role="group" aria-label=${t('import.title')}>
                <p class="sum" id="import-sum" data-testid="import-sum">
                    ${t('import.sum', {entries: count, people: plan.people})}
                </p>
                ${
                    bad.length
                        ? html`<p class="problem" role="alert" id="import-bad" data-testid="import-bad">
                              ${t('import.bad', {count: bad.length})}
                          </p>`
                        : nothing
                }
                ${
                    plan.known
                        ? html`<p class="left" role="status" id="import-known" data-testid="import-known">
                              ${t('import.known', {count: plan.known})}
                          </p>`
                        : nothing
                }
                <div class="list">
                    ${bad.map(
                        (b) =>
                            html`<div class="line bad" data-testid="bad-line">
                                <span class="main">
                                    ${t('import.line', {line: b.line})} <bdi dir="ltr">${b.text}</bdi>
                                    <small>${t(PROBLEM[b.problem])}</small>
                                </span>
                            </div>`,
                    )}
                    ${plan.lines.map(
                        (l) =>
                            html`<div class="line" data-testid="good-line">
                                <span class="main">
                                    <bdi>${l.name}</bdi>
                                    <small>
                                        ${day(l.date)} · ${t(l.way === 'gave' ? 'entry.gave' : 'entry.received')} ·
                                        ${t(l.kind === 'debt' ? 'entry.debt' : 'entry.amanah')}
                                        ${l.note ? html`· <bdi>${l.note}</bdi>` : nothing}
                                    </small>
                                </span>
                                <span class="amount">${formatMoney(l.amount)}</span>
                            </div>`,
                    )}
                </div>
                ${
                    this.failed
                        ? html`<p class="problem" role="alert" data-testid="failed">${t('notes.failed')}</p>`
                        : nothing
                }
            </div>
            <div class="foot">
                <button
                    class="btn"
                    id="import-save"
                    data-testid="import-save"
                    ?disabled=${!count || this.busy}
                    @click=${() => this.tell('mk-import', plan)}
                >
                    ${t('import.save', {count})}
                </button>
            </div>`;
    }

    render() {
        if (this.format) return this.formatScreen();
        if (this.read) return this.listScreen(this.read);
        return html`${this.head('import.title')}
            <div class="body">
                <p>${t('import.intro')}</p>
                <ol>
                    <li>${t('import.step1')}</li>
                    <li>${t('import.step2')}</li>
                    <li>${t('import.step3')}</li>
                </ol>
                <button class="btn ghost" id="import-copy" data-testid="import-copy" @click=${() => this.copy()}>
                    ${t('import.copy')}
                </button>
                ${
                    this.copied === null
                        ? nothing
                        : html`<p class="small" role="status" data-testid="import-copied">
                              ${t(this.copied ? 'import.copied' : 'import.not_copied')}
                          </p>`
                }
                <p class="warn">${t('import.seen')}</p>
                <div class="list">
                    <button
                        class="item"
                        id="import-format"
                        data-testid="import-format"
                        @click=${() => {
                            this.format = true;
                        }}
                    >
                        <span class="main">
                            ${t('import.format_row')}
                            <small>${t('import.format_what')}</small>
                        </span>
                        <span class="flip">${forwardIcon}</span>
                    </button>
                </div>
                <div class="field">
                    <label class="name" for="import-text">${t('import.answer')}</label>
                    <textarea
                        class="input"
                        id="import-text"
                        data-testid="import-text"
                        dir="ltr"
                        autocomplete="off"
                        spellcheck="false"
                        placeholder=${t('import.paste')}
                        .value=${this.text}
                        @input=${(e: Event) => {
                            this.text = (e.target as HTMLTextAreaElement).value;
                            this.notMeant = false;
                        }}
                    ></textarea>
                </div>
                ${
                    this.notMeant
                        ? html`<p class="problem" role="alert" id="import-not" data-testid="import-not">
                              ${t('import.not_meant', {head: IMPORT_HEAD})}
                          </p>`
                        : nothing
                }
            </div>
            <div class="foot">
                <button
                    class="btn"
                    id="import-check"
                    data-testid="import-check"
                    ?disabled=${!this.text.trim()}
                    @click=${() => this.check()}
                >
                    ${t('import.check')}
                </button>
            </div>`;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-import': ImportPage;
    }
}
