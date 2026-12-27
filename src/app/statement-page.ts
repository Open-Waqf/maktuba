import {css, html, nothing} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {dirOf, getLocale, type Locale, t} from '../lib/i18n';
import type {Person, RecordView} from '../lib/record';
import {isolate} from '../lib/sentences';
import {hasNotes, statement} from '../lib/statement';
import {copyText, shareText} from './native';
import {backIcon, LocalizedElement, screenStyles, segStyles, switchButton, switchStyles} from './ui';

const COPIED_MS = 3000;
const LANGUAGES: ReadonlyArray<[Locale, string]> = [
    ['en', 'English'],
    ['ar', 'العربية'],
];

/** The history with one person, as the text that will be sent. Nothing leaves before a tap. */
@customElement('mk-statement')
export class StatementPage extends LocalizedElement {
    static styles = [
        screenStyles,
        segStyles,
        switchStyles,
        css`
            h1 {
                min-width: 0;
                overflow-wrap: anywhere;
            }
            .text {
                margin: 0 0 12px;
                padding: 12px 14px;
                border: 1px solid var(--line);
                border-radius: var(--round-m);
                background: var(--card);
                font-size: var(--size-s);
                white-space: pre-wrap;
                overflow-wrap: anywhere;
                user-select: text;
                -webkit-user-select: text;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) person!: Person;
    /** The other person may read another language than the owner. */
    @state() private language: Locale = getLocale();
    @state() private notes = false;
    @state() private agreed = false;
    @state() private copied = false;
    @state() private failed = false;
    private timer = 0;

    connectedCallback(): void {
        super.connectedCallback();
        // Once nothing is open, how it was to come back is old news: only if the owner asks.
        this.agreed = this.record.ledger.balances.some((b) => b.person === this.person.id);
    }

    disconnectedCallback(): void {
        clearTimeout(this.timer);
        super.disconnectedCallback();
    }

    back(): void {
        this.tell('mk-close');
    }

    private get text(): string {
        const {language: locale, notes, agreed} = this;
        return statement(this.record, this.person, {locale, notes, agreed});
    }

    private async send() {
        this.failed = !(await shareText(this.text));
    }

    private async copy() {
        this.copied = await copyText(this.text);
        this.failed = !this.copied;
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => {
            this.copied = false;
        }, COPIED_MS);
    }

    private option(id: string, text: string, on: boolean, change: () => void) {
        return html`<div class="item">
            <span class="main" id="${id}-name">${text}</span>
            ${switchButton(id, on, change)}
        </div>`;
    }

    render() {
        const {language, person} = this;
        const notes = hasNotes(this.record, person.id);
        return html`
            <header>
                <button
                    class="round"
                    id="statement-back"
                    data-testid="statement-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t('statement.title', {name: isolate(person.name)})}</h1>
            </header>
            <div class="body">
                <div class="field seg" role="radiogroup" aria-label=${t('statement.language')}>
                    ${LANGUAGES.map(
                        ([value, name]) => html`<label>
                            <input
                                type="radio"
                                name="language"
                                id="language-${value}"
                                data-testid="language-${value}"
                                .checked=${value === language}
                                @change=${() => {
                                    this.language = value;
                                }}
                            />
                            <span lang=${value}>${name}</span>
                        </label>`,
                    )}
                </div>
                <div class="text" id="statement" data-testid="statement" lang=${language} dir=${dirOf(language)}>${this.text}</div>
                ${
                    notes || person.agreed
                        ? html`<div class="list">
                              ${
                                  notes
                                      ? this.option(
                                            'with-notes',
                                            t('statement.with_notes'),
                                            this.notes,
                                            () => {
                                                this.notes = !this.notes;
                                            },
                                        )
                                      : nothing
                              }
                              ${
                                  person.agreed
                                      ? this.option(
                                            'with-agreed',
                                            t('statement.with_agreed'),
                                            this.agreed,
                                            () => {
                                                this.agreed = !this.agreed;
                                            },
                                        )
                                      : nothing
                              }
                          </div>`
                        : nothing
                }
            </div>
            <div class="foot">
                ${this.failed ? html`<p class="problem" role="alert" data-testid="failed">${t('statement.failed')}</p>` : nothing}
                <button class="btn" id="send" data-testid="send" @click=${this.send}>${t('statement.send')}</button>
                <button class="quiet" id="copy" data-testid="copy" @click=${this.copy}>
                    <span role="status">${t(this.copied ? 'statement.copied' : 'statement.copy')}</span>
                </button>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-statement': StatementPage;
    }
}
