import {css, html, nothing, type PropertyValues} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {today} from '../lib/day';
import {type MessageKey, t} from '../lib/i18n';
import {formatNumber, isUnclear, parseAmount} from '../lib/money/amount';
import type {Forgiveness} from '../lib/money/entry';
import {type Balance, problemWith} from '../lib/money/ledger';
import type {Change, Person, RecordView} from '../lib/record';
import {balanceSentence, isolate, sentenceAfter} from '../lib/sentences';
import {closeIcon, LocalizedElement, moneyStyles, screenStyles} from './ui';

/**
 * Letting go of a debt, whole or in part. Theirs: my own word, so it is final. Mine: I write down
 * what they told me, so it can be cancelled later. Sends "mk-save", "mk-close", or "mk-edit" to
 * give more time instead.
 */
@customElement('mk-forgive')
export class ForgivePage extends LocalizedElement {
    static styles = [
        screenStyles,
        moneyStyles,
        css`
            h1 {
                min-width: 0;
                overflow-wrap: anywhere;
            }
            .open {
                margin-bottom: 12px;
            }
            .chips {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                margin-bottom: 12px;
            }
            .chips button {
                min-width: 44px;
                min-height: 44px;
                padding: 8px 14px;
                border: 1.5px solid var(--field-line);
                border-radius: var(--round-l);
                background: var(--card);
                font-size: var(--size-s);
            }
            .chips button[aria-pressed='true'] {
                border-color: var(--accent);
                background: var(--soft);
                color: var(--accent);
                font-weight: 700;
            }
            .verse {
                margin: 16px 0 0;
                line-height: 1.9;
                text-align: center;
            }
            .verse + .hint {
                margin-top: 16px;
            }
            .verse small {
                display: block;
                font-size: var(--size-xs);
                line-height: 1.4;
                color: var(--muted);
            }
            .check {
                margin: 0;
                font-size: var(--size-s);
                text-align: center;
                color: var(--muted);
            }
            /* With the keyboard open, the sentence under the amount needs this room. */
            @media (max-height: 520px) {
                .foot .quiet {
                    display: none;
                }
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) person!: Person;
    /** The debt. Above zero I forgive it, below zero they do. */
    @property({attribute: false}) balance!: Balance;
    /** Saving failed: say so, and keep the amount. */
    @property({type: Boolean}) failed = false;
    @state() private typed = '';
    @query('#amount') private amount!: HTMLInputElement;
    @query('dialog') private sheet!: HTMLDialogElement;
    private readonly entryId = crypto.randomUUID();

    connectedCallback(): void {
        super.connectedCallback();
        this.typed = this.whole;
    }

    private get mine(): boolean {
        return this.balance.minor > 0;
    }

    private get whole(): string {
        return formatNumber(this.balance);
    }

    /** The line as it would be saved, or null while the amount is missing or wrong. */
    private get entry(): Forgiveness | null {
        const amount = parseAmount(this.typed, this.balance.currency);
        if (!amount) return null;
        const entry: Forgiveness = {
            type: 'forgiveness',
            id: this.entryId,
            person: this.person.id,
            date: today(),
            by: this.mine ? 'me' : 'them',
            amount,
        };
        return problemWith(this.record.entries, entry, this.record.cancelled) ? null : entry;
    }

    /** Why the button is off, when the amount alone does not make it plain. */
    private get problem(): MessageKey | null {
        const {currency, minor, decimals} = this.balance;
        if (isUnclear(this.typed, currency)) return 'entry.unclear';
        const amount = parseAmount(this.typed, currency);
        const more = amount && amount.minor / 10 ** amount.decimals > Math.abs(minor) / 10 ** decimals;
        return more ? 'entry.too_much' : null;
    }

    /**
     * With the keyboard open little room is left above the button, less still on a narrow phone or with a
     * wide font. The sentence under the amount is what the owner reads while typing: it stays in sight.
     */
    protected updated(changed: PropertyValues): void {
        if (!changed.has('typed')) return;
        this.renderRoot.querySelector('#after, #unclear')?.scrollIntoView({block: 'nearest'});
    }

    /** Back or close. Asks before losing an amount typed by hand. */
    back(): void {
        if (this.sheet.open) this.sheet.close();
        else if (this.typed.trim() && this.typed !== this.whole) this.sheet.showModal();
        else this.tell('mk-close');
    }

    private async aPart() {
        this.typed = '';
        await this.updateComplete;
        this.amount.focus();
    }

    private save() {
        const {entry} = this;
        if (entry) this.tell<Change[]>('mk-save', [entry]);
    }

    private chip(id: string, text: MessageKey, on: boolean, choose: () => void) {
        return html`<button id=${id} data-testid=${id} aria-pressed=${on} @click=${choose}>${t(text)}</button>`;
    }

    render() {
        const {balance, entry, mine, person, problem, record} = this;
        const all = this.typed === this.whole;
        const name = isolate(person.name);
        return html`
            <header>
                <button
                    class="round"
                    id="forgive-close"
                    data-testid="forgive-close"
                    aria-label=${t('nav.close')}
                    @click=${() => this.back()}
                >
                    ${closeIcon}
                </button>
                <h1>${mine ? t('forgive.title') : t('forgive.title_them', {name})}</h1>
            </header>
            <div class="body">
                <div class="open" data-testid="forgive-now">
                    <p>${balanceSentence(person.name, balance)}</p>
                </div>
                <label class="name" for="amount">${t('forgive.how_much')}</label>
                <div class="field money">
                    <input
                        id="amount"
                        data-testid="amount"
                        inputmode="decimal"
                        autocomplete="off"
                        placeholder="0"
                        .value=${this.typed}
                        @input=${(e: Event) => {
                            this.typed = (e.target as HTMLInputElement).value;
                        }}
                    />
                    <span class="currency" data-testid="forgive-currency">${balance.currency}</span>
                </div>
                <div class="chips">
                    ${this.chip('forgive-all', 'forgive.all', all, () => {
                        this.typed = this.whole;
                    })}
                    ${this.chip('forgive-part', 'forgive.part', !all, () => void this.aPart())}
                </div>
                ${problem ? html`<p class="problem" role="status" id="unclear" data-testid="unclear">${t(problem)}</p>` : nothing}
                ${
                    entry
                        ? html`<div class="after" role="status" id="after" data-testid="after">
                              ${t('entry.after', {
                                  what: sentenceAfter(
                                      person.name,
                                      balance,
                                      [...record.entries, entry],
                                      record.cancelled,
                                  ),
                              })}
                          </div>`
                        : nothing
                }
                ${
                    mine
                        ? html`<p class="verse" data-testid="verse">
                              ${t('forgive.verse')}<small>${t('forgive.verse_from')}</small>
                          </p>
                          <p class="hint" data-testid="stays">${t('forgive.stays', {name})}</p>`
                        : html`<p class="hint" data-testid="only-if">${t('forgive.only_if', {name})}</p>`
                }
            </div>
            <div class="foot">
                ${this.failed ? html`<p class="problem" role="alert" data-testid="failed">${t('entry.failed')}</p>` : nothing}
                ${mine ? html`<p class="check" data-testid="forgive-check">${t('forgive.check')}</p>` : nothing}
                <button
                    class="btn"
                    id="forgive-save"
                    data-testid="forgive-save"
                    ?disabled=${!entry}
                    @click=${this.save}
                >
                    ${t(mine ? 'forgive.confirm' : 'entry.save')}
                </button>
                ${
                    mine
                        ? html`<button
                              class="quiet"
                              id="more-time"
                              data-testid="more-time"
                              @click=${() => this.tell('mk-edit', 'agreed')}
                          >
                              ${t('forgive.more_time')}
                          </button>`
                        : nothing
                }
            </div>
            <dialog aria-labelledby="discard-title" data-testid="discard-sheet">
                <h2 id="discard-title">${t('entry.discard_title')}</h2>
                <button class="btn" id="keep-writing" data-testid="keep-writing" @click=${() => this.sheet.close()}>
                    ${t('entry.keep_writing')}
                </button>
                <button class="btn ghost" id="discard" data-testid="discard" @click=${() => this.tell('mk-close')}>
                    ${t('entry.discard')}
                </button>
            </dialog>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-forgive': ForgivePage;
    }
}
