import {css, html, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {dayText, today} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatNumber, parseAmount} from '../lib/money/amount';
import type {Kind, Movement, Way} from '../lib/money/entry';
import {type Balance, type Cancelled, ledger, problemWith} from '../lib/money/ledger';
import {type Change, currenciesUsed, type Person, type RecordView} from '../lib/record';
import {balanceSentence, isolate, nothingSentence} from '../lib/sentences';
import './pick-currency';
import './pick-person';
import {closeIcon, downIcon, initial, LocalizedElement, screenStyles} from './ui';

const NOTE_MAX = 500;

/** Two entries that say the same thing. */
const same = (a: Movement, b: Movement): boolean =>
    a.person === b.person &&
    a.date === b.date &&
    a.way === b.way &&
    a.kind === b.kind &&
    a.amount.minor === b.amount.minor &&
    a.amount.currency === b.amount.currency &&
    a.means === b.means &&
    a.note === b.note;

/** Writing one entry, or correcting one. Sends "mk-save" with the changes, or "mk-close". */
@customElement('mk-entry')
export class EntryPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .change {
                flex: none;
                min-height: 44px;
                padding: 0 12px;
                border: 0;
                border-radius: var(--round-l);
                background: var(--soft);
                color: var(--accent);
                font-size: var(--size-s);
            }
            .seg {
                display: flex;
                overflow: hidden;
                border: 1.5px solid var(--field-line);
                border-radius: var(--round-m);
                background: var(--card);
            }
            .seg label {
                position: relative;
                flex: 1;
                display: grid;
            }
            /* The real radio covers its half, invisible, so every tap and every tool finds it. */
            .seg input {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                margin: 0;
                opacity: 0;
                cursor: pointer;
            }
            .seg span {
                display: grid;
                place-items: center;
                min-height: 46px;
                padding: 8px 6px;
                text-align: center;
            }
            .seg input:checked + span {
                background: var(--accent);
                color: var(--on-accent);
                font-weight: 700;
            }
            .money {
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 6px 12px;
                border: 1.5px solid var(--field-line);
                border-radius: var(--round-m);
                background: var(--card);
            }
            .money:focus-within {
                border-color: var(--accent);
                box-shadow: 0 0 0 3px var(--soft);
            }
            .money input {
                flex: 1;
                min-width: 0;
                min-height: 44px;
                padding: 0;
                border: 0;
                outline: none;
                background: none;
                font-size: var(--size-xl);
                font-weight: 800;
                direction: ltr;
            }
            :host-context([dir='rtl']) .money input {
                text-align: right;
            }
            .money input::placeholder {
                color: var(--muted);
                opacity: 1;
            }
            .currency {
                flex: none;
                display: flex;
                align-items: center;
                gap: 2px;
                min-height: 44px;
                padding: 0 6px 0 10px;
                border: 0;
                border-radius: var(--round-s);
                background: var(--soft);
                color: var(--accent);
                font-size: var(--size-s);
                font-weight: 700;
            }
            .after {
                margin-bottom: 12px;
                padding: 10px 12px;
                border-radius: var(--round-m);
                background: var(--soft);
                font-weight: 600;
                overflow-wrap: anywhere;
            }
            .after small {
                display: block;
                font-size: var(--size-xs);
                font-weight: 400;
                color: var(--muted);
            }
            .problem {
                margin: 0 0 12px;
                padding: 10px 12px;
                border-radius: var(--round-m);
                background: var(--warn-bg);
                color: var(--warn);
                font-size: var(--size-s);
            }
            .cancel {
                display: block;
                width: 100%;
                min-height: 48px;
                margin-top: 10px;
                border: 0;
                background: none;
                color: var(--warn);
                font-weight: 600;
            }
            .more {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 4px 8px;
                width: 100%;
                min-height: 48px;
                padding: 11px 12px;
                border: 1px dashed var(--field-line);
                border-radius: var(--round-m);
                background: var(--card);
                font-size: var(--size-s);
                text-align: start;
            }
            .more span {
                margin-inline-end: auto;
            }
            .more b {
                color: var(--accent);
            }
            .toggle {
                flex: 1;
                min-height: 46px;
                border: 0;
                background: none;
            }
            .toggle[aria-pressed='true'] {
                background: var(--accent);
                color: var(--on-accent);
                font-weight: 700;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    /** Chosen before opening (the "+" of a line), or null: then the list of people comes first. */
    @property({attribute: false}) person: Person | null = null;
    /** The entry to correct. It stays, struck through, and the new one takes its place. */
    @property({attribute: false}) old: Movement | null = null;
    /** The balance to close: the form opens with the whole of it. */
    @property({attribute: false}) full: Balance | null = null;
    /** The currency of the phone's country, for the very first entry. */
    @property() phoneCurrency = 'EUR';
    /** Saving failed: say so, and keep everything typed. */
    @property({type: Boolean}) failed = false;

    @state() private step: 'form' | 'person' | 'currency' = 'form';
    @state() private way: Way = 'gave';
    @state() private kind: Kind = 'debt';
    @state() private typed = '';
    /** Chosen by hand; otherwise the currency last used with this person. */
    @state() private picked = '';
    @state() private open = false;
    @state() private means: Movement['means'];
    @state() private note = '';
    @state() private date = today();
    @query('#amount') private amount!: HTMLInputElement | null;
    @query('#discard-sheet') private sheet!: HTMLDialogElement | null;
    @query('#cancel-sheet') private cancelSheet!: HTMLDialogElement | null;
    private readonly entryId = crypto.randomUUID();

    connectedCallback(): void {
        super.connectedCallback();
        const {old, full} = this;
        const amount = old?.amount ?? (full && {...full, minor: Math.abs(full.minor)});
        if (amount) {
            this.typed = formatNumber(amount);
            this.picked = amount.currency;
        }
        if (full) {
            this.kind = full.kind;
            this.way = full.minor > 0 ? 'received' : 'gave';
        }
        if (old) {
            this.kind = old.kind;
            this.way = old.way;
            this.date = old.date;
            this.means = old.means;
            this.note = old.note ?? '';
            this.open = Boolean(old.note);
        }
        this.asOpened = this.written;
        if (!this.person) this.step = 'person';
    }

    /** Everything on the form, to know if something was changed since it opened. */
    private asOpened = '';
    private get written(): string {
        const {person, way, kind, typed, picked, date, means, note} = this;
        return JSON.stringify([person?.id, way, kind, typed, picked, date, means, note]);
    }

    firstUpdated(): void {
        // A filled form is read first: the keyboard would hide half of it.
        if (!this.typed) this.amount?.focus();
    }

    private get currency(): string {
        if (this.picked) return this.picked;
        const {entries} = this.record;
        const withPerson = currenciesUsed(entries.filter((e) => e.person === this.person?.id));
        return withPerson[0] ?? currenciesUsed(entries)[0] ?? this.phoneCurrency;
    }

    /** The entry as it would be saved, or null while something is missing. */
    private get entry(): Movement | null {
        const amount = parseAmount(this.typed, this.currency);
        if (!this.person || !amount || !this.date || this.date > today()) return null;
        const note = this.note.trim();
        const entry: Movement = {
            type: 'movement',
            id: this.entryId,
            person: this.person.id,
            date: this.date,
            way: this.way,
            kind: this.kind,
            amount,
            ...(this.means && {means: this.means}),
            ...(note && {note}),
            ...(this.old && {replaces: this.old.id}),
        };
        if (this.old && same(this.old, entry)) return null;
        return problemWith(this.record.entries, entry, this.record.cancelled) ? null : entry;
    }

    /** Closing now would lose an amount typed by hand, or a change to a filled form. */
    private get unsaved(): boolean {
        return this.old || this.full ? this.written !== this.asOpened : Boolean(this.typed.trim());
    }

    /** Back or close: one step at a time. Asks before losing what was typed. */
    back(): void {
        if (this.sheet?.open) this.sheet.close();
        else if (this.cancelSheet?.open) this.cancelSheet.close();
        else if (this.step !== 'form' && this.person) void this.show('form');
        else if (this.step === 'form' && this.unsaved) this.sheet?.showModal();
        else this.tell('mk-close');
    }

    private async show(step: 'form' | 'person' | 'currency') {
        this.step = step;
        await this.updateComplete;
        if (step === 'form' && !this.old && !this.full) this.amount?.focus();
    }

    private save() {
        const {entry, person} = this;
        if (!entry || !person) return;
        const changes: Change[] = this.record.people.has(person.id) ? [entry] : [person, entry];
        this.tell('mk-save', changes);
    }

    private cancel(old: Movement) {
        this.cancelSheet?.close();
        this.tell<Change[]>('mk-save', [{type: 'cancellation', id: this.entryId, cancels: old.id}]);
    }

    private radios<T extends string>(
        name: string,
        label: MessageKey,
        chosen: T,
        choices: ReadonlyArray<[T, MessageKey]>,
        set: (value: T) => void,
    ) {
        return html`<div class="field seg" role="radiogroup" aria-label=${t(label)}>
            ${choices.map(
                ([value, text]) => html`<label>
                    <input
                        type="radio"
                        name=${name}
                        id="${name}-${value}"
                        data-testid="${name}-${value}"
                        .checked=${value === chosen}
                        @change=${() => set(value)}
                    />
                    <span>${t(text)}</span>
                </label>`,
            )}
        </div>`;
    }

    /** What a list of entries says about the balance this entry belongs to. */
    private say(entry: Movement, entries: Parameters<typeof ledger>[0], cancelled: Cancelled) {
        const name = this.nameOf(entry.person);
        const {kind, amount} = entry;
        const b = ledger(entries, cancelled).balances.find(
            (x) => x.person === entry.person && x.kind === kind && x.currency === amount.currency,
        );
        if (b) return balanceSentence(name, b);
        const nothing = nothingSentence(kind, amount.currency);
        // "Between you" is only clear while there is one person on the screen.
        return this.old && this.old.person !== this.person?.id ? `${isolate(name)}: ${nothing}` : nothing;
    }

    private nameOf(person: string): string {
        return (this.person?.id === person ? this.person : this.record.people.get(person))?.name ?? '';
    }

    private sentences(entry: Movement) {
        const {old} = this;
        const {entries, cancelled} = this.record;
        const all = [...entries, entry];
        // A correction can move an entry to another person, kind or currency: then both change.
        const moved =
            old &&
            (old.person !== entry.person ||
                old.kind !== entry.kind ||
                old.amount.currency !== entry.amount.currency);
        return (moved ? [entry, old] : [entry]).map(
            (e, i) => html`<div
                class="after"
                role="status"
                id=${i ? 'after-old' : 'after'}
                data-testid=${i ? 'after-old' : 'after'}
            >
                <span>${t('entry.after', {what: this.say(e, all, cancelled)})}</span>
                <small>${t('entry.now', {what: this.say(e, entries, cancelled)})}</small>
            </div>`,
        );
    }

    /** Typed something that is not an amount. Quiet while it can still become one ("0", "12."). */
    private get unclear(): boolean {
        const text = this.typed.trim();
        return (
            !/^[0\u0660]*[.,\u066b]?[0\u0660]*$|^[^.,\u066b]*\d[.,\u066b]$/.test(text) &&
            !parseAmount(text, this.currency)
        );
    }

    private details() {
        const day = dayText(this.date || today(), getLocale());
        const how = this.means
            ? ` · ${t(this.means === 'cash' ? 'entry.cash' : 'entry.transfer').toLowerCase()}`
            : '';
        if (!this.open) {
            return html`<button
                class="more"
                id="more"
                data-testid="more"
                aria-expanded="false"
                @click=${() => {
                    this.open = true;
                }}
            >
                <span>${this.date === today() ? t('entry.today', {day}) : day}${how}</span>
                <b>+ ${t('entry.more')}</b>
            </button>`;
        }
        const toggle = (value: 'cash' | 'transfer', text: MessageKey) => html`<button
            class="toggle"
            id="means-${value}"
            data-testid="means-${value}"
            aria-pressed=${this.means === value}
            @click=${() => {
                this.means = this.means === value ? undefined : value;
            }}
        >
            ${t(text)}
        </button>`;
        return html`
            <div class="field">
                <span class="name" id="how-name">${t('entry.how')}</span>
                <div class="seg" role="group" aria-labelledby="how-name">${toggle('cash', 'entry.cash')} ${toggle('transfer', 'entry.transfer')}</div>
            </div>
            <div class="field">
                <label class="name" for="note">${t('entry.note')}</label>
                <input
                    class="input"
                    id="note"
                    data-testid="note"
                    dir=${this.note ? 'auto' : nothing}
                    autocomplete="off"
                    maxlength=${NOTE_MAX}
                    .value=${this.note}
                    @input=${(e: Event) => {
                        this.note = (e.target as HTMLInputElement).value;
                    }}
                />
            </div>
            <div class="field">
                <label class="name" for="date">${t('entry.date')}</label>
                <input
                    class="input"
                    id="date"
                    data-testid="date"
                    type="date"
                    max=${today()}
                    .value=${this.date}
                    @input=${(e: Event) => {
                        this.date = (e.target as HTMLInputElement).value;
                    }}
                />
            </div>
        `;
    }

    render() {
        if (this.step === 'person') {
            return html`<mk-pick-person
                .record=${this.record}
                @mk-close=${this.closeStep}
                @mk-person=${(e: CustomEvent<Person>) => {
                    this.person = e.detail;
                    void this.show('form');
                }}
            ></mk-pick-person>`;
        }
        if (this.step === 'currency') {
            return html`<mk-pick-currency
                .chosen=${this.currency}
                .yours=${[...new Set([...currenciesUsed(this.record.entries), this.phoneCurrency])]}
                @mk-close=${this.closeStep}
                @mk-currency=${(e: CustomEvent<string>) => {
                    this.picked = e.detail;
                    void this.show('form');
                }}
            ></mk-pick-currency>`;
        }
        const {entry, person} = this;
        if (!person) return nothing;
        return html`
            <header>
                <button
                    class="round"
                    id="entry-close"
                    data-testid="entry-close"
                    aria-label=${t('nav.close')}
                    @click=${() => this.back()}
                >
                    ${closeIcon}
                </button>
                <h1>${t(this.old ? 'correct.title' : 'entry.title')}</h1>
            </header>
            <div class="body">
                <div class="field">
                    <span class="name">${t('entry.who')}</span>
                    <div class="list">
                        <div class="item">
                            <span class="badge" aria-hidden="true">${initial(person.name)}</span>
                            <span class="main" data-testid="entry-person"><bdi>${person.name}</bdi></span>
                            <button
                                class="change"
                                id="change-person"
                                data-testid="change-person"
                                @click=${() => void this.show('person')}
                            >
                                ${t('entry.change')}
                            </button>
                        </div>
                    </div>
                </div>
                ${this.radios(
                    'way',
                    'entry.way',
                    this.way,
                    [
                        ['gave', 'entry.gave'],
                        ['received', 'entry.received'],
                    ],
                    (v) => {
                        this.way = v;
                    },
                )}
                ${this.radios(
                    'kind',
                    'entry.kind',
                    this.kind,
                    [
                        ['debt', 'entry.debt'],
                        ['amanah', 'entry.amanah'],
                    ],
                    (v) => {
                        this.kind = v;
                    },
                )}
                <div class="field money">
                    <input
                        id="amount"
                        data-testid="amount"
                        inputmode="decimal"
                        autocomplete="off"
                        placeholder="0"
                        aria-label=${t('entry.amount')}
                        .value=${this.typed}
                        @input=${(e: Event) => {
                            this.typed = (e.target as HTMLInputElement).value;
                        }}
                    />
                    <button
                        class="currency"
                        id="currency"
                        data-testid="currency"
                        aria-label="${t('currency.title')}: ${this.currency}"
                        @click=${() => void this.show('currency')}
                    >
                        ${this.currency} ${downIcon}
                    </button>
                </div>
                ${this.unclear ? html`<p class="problem" role="status" data-testid="unclear">${t('entry.unclear')}</p>` : nothing}
                ${entry ? this.sentences(entry) : nothing} ${this.details()}
                ${
                    this.old
                        ? html`<button
                              class="cancel"
                              id="cancel"
                              data-testid="cancel"
                              @click=${() => this.cancelSheet?.showModal()}
                          >
                              ${t('cancel.link')}
                          </button>`
                        : nothing
                }
            </div>
            <div class="foot">
                ${this.failed ? html`<p class="problem" role="alert" data-testid="failed">${t('entry.failed')}</p>` : nothing}
                <button class="btn" id="save" data-testid="save" ?disabled=${!entry} @click=${this.save}>
                    ${t('entry.save')}
                </button>
            </div>
            ${this.old ? this.cancelling(this.old) : nothing}
            <dialog id="discard-sheet" aria-labelledby="discard-title" data-testid="discard-sheet">
                <h2 id="discard-title">${t('entry.discard_title')}</h2>
                <button class="btn" id="keep-writing" data-testid="keep-writing" @click=${() => this.sheet?.close()}>
                    ${t('entry.keep_writing')}
                </button>
                <button class="btn ghost" id="discard" data-testid="discard" @click=${() => this.tell('mk-close')}>
                    ${t('entry.discard')}
                </button>
            </dialog>
        `;
    }

    private cancelling(old: Movement) {
        const {entries, cancelled} = this.record;
        return html`<dialog id="cancel-sheet" aria-labelledby="cancel-title" data-testid="cancel-sheet">
            <h2 id="cancel-title">${t('cancel.title')}</h2>
            <p>${t('cancel.stays')}</p>
            <div class="after" data-testid="cancel-after">
                <span>${t('cancel.after', {what: this.say(old, entries, new Set([...cancelled, old.id]))})}</span>
                <small>${t('entry.now', {what: this.say(old, entries, cancelled)})}</small>
            </div>
            <button class="btn" id="cancel-keep" data-testid="cancel-keep" @click=${() => this.cancelSheet?.close()}>
                ${t('cancel.keep')}
            </button>
            <button class="btn ghost" id="cancel-yes" data-testid="cancel-yes" @click=${() => this.cancel(old)}>
                ${t('cancel.yes')}
            </button>
        </dialog>`;
    }

    /** "Close" on a list goes back one step, and must not close the whole entry. */
    private closeStep(e: Event) {
        e.stopPropagation();
        this.back();
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-entry': EntryPage;
    }
}
