import {css, html, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {dayText, hijriDay, today} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatNumber, isUnclear, parseAmount} from '../lib/money/amount';
import type {Entry, Kind, Movement, Way} from '../lib/money/entry';
import {type Balance, type Cancelled, counted, problemWith} from '../lib/money/ledger';
import {
    type Change,
    currenciesUsed,
    debtsPaidBy,
    lastWith,
    type Person,
    type RecordView,
} from '../lib/record';
import {isolate, moneyText, nothingSentence, sentenceAfter} from '../lib/sentences';
import './pick-currency';
import './pick-person';
import {
    cancelSheet,
    closeIcon,
    downIcon,
    forwardIcon,
    initial,
    LocalizedElement,
    moneyStyles,
    screenStyles,
    segStyles,
} from './ui';

const NOTE_MAX = 500;

/** Two entries that say the same thing. */
const same = (a: Movement, b: Movement): boolean =>
    a.person === b.person &&
    a.date === b.date &&
    a.way === b.way &&
    a.kind === b.kind &&
    a.amount.minor === b.amount.minor &&
    a.amount.currency === b.amount.currency &&
    a.settles?.minor === b.settles?.minor &&
    a.settles?.currency === b.settles?.currency &&
    a.means === b.means &&
    a.note === b.note;

/** Writing one entry, or correcting one. Sends "mk-save" with the changes, or "mk-close". */
@customElement('mk-entry')
export class EntryPage extends LocalizedElement {
    static styles = [
        screenStyles,
        moneyStyles,
        segStyles,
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
            .again {
                display: flex;
                align-items: center;
                gap: 8px;
                width: 100%;
                min-height: 48px;
                margin-bottom: 12px;
                padding: 8px 12px;
                border: 0;
                border-radius: var(--round-m);
                background: var(--soft);
                color: var(--accent);
                text-align: start;
            }
            .again .what-again {
                min-width: 0;
                margin-inline-end: auto;
                overflow-wrap: anywhere;
            }
            .again small {
                display: block;
                font-size: var(--size-xs);
            }
            .again .svg {
                flex: none;
            }
            .rate {
                margin-bottom: 12px;
            }
            .hijri {
                margin: 6px 4px 0;
                color: var(--muted);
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
    /** An entry to write again: the form opens with what it says, on today's date. */
    @property({attribute: false}) like: Movement | null = null;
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
    /** What the money is for, when it could pay back a debt in another currency: the currency of
     *  that debt, "same" for everything else, or "" while nothing is chosen. */
    @state() private purpose = '';
    /** How much of that debt it settles. */
    @state() private typedSettles = '';
    @state() private open = false;
    @state() private means: Movement['means'];
    @state() private note = '';
    @state() private date = today();
    /** The form was filled from an earlier entry. */
    @state() private copied = false;
    @query('#amount') private amount!: HTMLInputElement | null;
    @query('#settles') private settlesInput!: HTMLInputElement | null;
    @query('#save') private saveButton!: HTMLButtonElement | null;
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
            this.purpose = 'same';
        }
        if (old) {
            this.kind = old.kind;
            this.way = old.way;
            this.date = old.date;
            this.means = old.means;
            this.note = old.note ?? '';
            this.open = Boolean(old.note);
            this.purpose = old.settles?.currency ?? 'same';
            this.typedSettles = old.settles ? formatNumber(old.settles) : '';
        }
        if (this.like) this.copy(this.like);
        this.asOpened = this.written;
        // The keyboard makes the window smaller.
        window.addEventListener('resize', this.showSettles);
        if (!this.person) this.step = 'person';
    }

    /** Everything an earlier entry says, but not its day, nor the debt it paid: that one may have changed. */
    private copy(like: Movement) {
        this.way = like.way;
        this.kind = like.kind;
        this.typed = formatNumber(like.amount);
        this.picked = like.amount.currency;
        this.means = like.means;
        this.note = like.note ?? '';
        this.open = Boolean(like.note);
        this.purpose = '';
        this.typedSettles = '';
        this.copied = true;
        this.asOpened = this.written;
    }

    /** The last entry with this person, in one tap. Only while nothing would be written over. */
    private again(person: Person) {
        if (this.old || this.full || this.copied || this.typed.trim() || this.note || this.means)
            return nothing;
        const like = lastWith(this.record, person.id);
        if (!like) return nothing;
        const what = [
            t(like.way === 'gave' ? 'entry.gave' : 'entry.received'),
            t(like.kind === 'debt' ? 'entry.debt' : 'entry.amanah'),
        ];
        return html`<button
            class="again"
            id="again"
            data-testid="again"
            @click=${async () => {
                this.copy(like);
                await this.updateComplete;
                // Not the amount: the keyboard would hide what was just filled in.
                this.saveButton?.focus();
            }}
        >
            <span class="what-again">
                <small>${t('entry.again')}</small>
                <strong>${what.join(' · ')} · ${moneyText(like.amount)}</strong>
            </span>
            <span class="flip">${forwardIcon}</span>
        </button>`;
    }

    /** The second amount in the middle, so the sentence under it is not behind the keyboard. */
    private readonly showSettles = () => {
        const input = this.settlesInput;
        if (input && this.shadowRoot?.activeElement === input) input.scrollIntoView({block: 'center'});
    };

    /** Everything on the form, to know if something was changed since it opened. */
    private asOpened = '';
    private get written(): string {
        const {person, way, kind, typed, picked, purpose, typedSettles, date, means, note} = this;
        const all = [person?.id, way, kind, typed, picked, purpose, typedSettles, date, means, note];
        return JSON.stringify(all);
    }

    disconnectedCallback(): void {
        window.removeEventListener('resize', this.showSettles);
        super.disconnectedCallback();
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

    /** The debts this money could pay back, in every currency. */
    private get debts(): Balance[] {
        if (!this.person || this.kind !== 'debt') return [];
        return debtsPaidBy(this.record, this.person.id, this.way, this.old);
    }

    /** The debt in another currency that was chosen. */
    private get paid(): Balance | undefined {
        return this.debts.find((b) => b.currency === this.purpose && b.currency !== this.currency);
    }

    /** Only a debt in another currency makes it unclear what the money is for. */
    private get asks(): boolean {
        return this.debts.some((b) => b.currency !== this.currency);
    }

    /** Another person, direction or currency: what was chosen may no longer be true. */
    private askAgain() {
        if (this.purpose === 'same' || !this.paid) this.purpose = '';
    }

    /** The entry as it would be saved, or null while something is missing or wrong. */
    private get entry(): Movement | null {
        const entry = this.draft;
        if (!entry || (this.old && same(this.old, entry))) return null;
        return problemWith(this.record.entries, entry, this.record.cancelled) ? null : entry;
    }

    private get draft(): Movement | null {
        const amount = parseAmount(this.typed, this.currency);
        if (!this.person || !amount || !this.date || this.date > today()) return null;
        const {paid} = this;
        const settles = paid && parseAmount(this.typedSettles, paid.currency);
        if (this.asks && !(settles || (this.purpose === 'same' && !paid))) return null;
        const note = this.note.trim();
        return {
            type: 'movement',
            id: this.entryId,
            person: this.person.id,
            date: this.date,
            way: this.way,
            kind: this.kind,
            amount,
            ...(settles && {settles}),
            ...(this.means && {means: this.means}),
            ...(note && {note}),
            ...(this.old && {replaces: this.old.id}),
        };
    }

    /** Closing now would lose an amount typed by hand, or a change to a filled form. */
    private get unsaved(): boolean {
        return this.old || this.full || this.copied
            ? this.written !== this.asOpened
            : Boolean(this.typed.trim());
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
        if (step === 'form' && !this.old && !this.full && !this.copied) this.amount?.focus();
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
            ${choices.map(([value, text]) =>
                this.radio(name, value, t(text), value === chosen, () => set(value)),
            )}
        </div>`;
    }

    private radio(name: string, value: string, text: string, checked: boolean, choose: () => void) {
        return html`<label>
            <input
                type="radio"
                name=${name}
                id="${name}-${value}"
                data-testid="${name}-${value}"
                .checked=${checked}
                @change=${choose}
            />
            <span>${text}</span>
        </label>`;
    }

    /** What a list of entries says about the balance this entry belongs to. */
    private say(entry: Movement, entries: readonly Entry[], cancelled: Cancelled) {
        const {person, kind} = entry;
        const name = this.nameOf(person);
        const {currency} = counted(entry);
        const said = sentenceAfter(name, {person, kind, currency}, entries, cancelled);
        // "Between you" is only clear while there is one person on the screen.
        const other = this.old && this.old.person !== this.person?.id;
        return other && said === nothingSentence(kind, currency) ? `${isolate(name)}: ${said}` : said;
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
                counted(old).currency !== counted(entry).currency);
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

    /** What the money is for, and how much of the chosen debt it settles. */
    private purposes(person: Person) {
        const {debts, paid, currency} = this;
        const vars = {name: isolate(person.name)};
        const [repay, start]: [MessageKey, MessageKey] =
            this.way === 'received'
                ? ['purpose.they_repay', 'purpose.borrow']
                : ['purpose.you_repay', 'purpose.lend'];
        const others = debts.filter((b) => b.currency !== currency);
        const repays = (code: string) =>
            debts.length === 1
                ? t(repay, vars)
                : t('purpose.which', {what: t(repay, vars), currency: `\u2066${code}\u2069`});
        const choices: Array<[string, string]> = others.map((b) => [b.currency, repays(b.currency)]);
        choices.push(['same', debts.length > others.length ? repays(currency) : t(start, vars)]);
        return html`<span class="name" id="purpose-name">${t('purpose.title')}</span>
            <div class="field seg up" role="radiogroup" aria-labelledby="purpose-name" data-testid="purpose">
                ${choices.map(([value, text]) =>
                    this.radio('purpose', value, text, this.purpose === value, () => void this.choose(value)),
                )}
            </div>
            ${paid ? this.settling(paid) : nothing}`;
    }

    private async choose(purpose: string) {
        this.purpose = purpose;
        await this.updateComplete;
        if (!this.typedSettles) this.settlesInput?.focus();
    }

    private settling(paid: Balance) {
        const {typedSettles: typed, draft, record} = this;
        const wrong = isUnclear(typed, paid.currency);
        const more = draft && problemWith(record.entries, draft, record.cancelled) === 'settles_too_much';
        return html`<label class="name" for="settles">
                ${t('purpose.how_much', {amount: moneyText({...paid, minor: Math.abs(paid.minor)})})}
            </label>
            <div class="field money">
                <input
                    id="settles"
                    data-testid="settles"
                    inputmode="decimal"
                    autocomplete="off"
                    placeholder="0"
                    .value=${typed}
                    @focus=${this.showSettles}
                    @input=${(e: Event) => {
                        this.typedSettles = (e.target as HTMLInputElement).value;
                    }}
                />
                <span class="currency">${paid.currency}</span>
            </div>
            ${
                wrong || more
                    ? html`<p class="problem" role="status" data-testid="settles-problem">
                          ${t(wrong ? 'entry.unclear' : 'entry.too_much')}
                      </p>`
                    : nothing
            }`;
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
        const hijri = this.date && hijriDay(this.date, getLocale());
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
                ${hijri ? html`<p class="hijri" data-testid="date-hijri">${hijri}</p>` : nothing}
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
                    this.askAgain();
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
                    if (e.detail !== this.currency) {
                        this.picked = e.detail;
                        this.askAgain();
                    }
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
                            <span class="main">
                                <bdi data-testid="entry-person">${person.name}</bdi>
                                ${person.about ? html`<small><bdi>${person.about}</bdi></small>` : nothing}
                            </span>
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
                ${this.again(person)}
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
                        this.askAgain();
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
                        this.askAgain();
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
                ${isUnclear(this.typed, this.currency) ? html`<p class="problem" role="status" data-testid="unclear">${t('entry.unclear')}</p>` : nothing}
                ${this.asks && this.typed.trim() ? this.purposes(person) : nothing}
                ${entry ? this.sentences(entry) : nothing}
                ${this.paid ? html`<p class="hint rate">${t('purpose.hint')}</p>` : nothing} ${this.details()}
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
        return cancelSheet({
            after: this.say(old, entries, new Set([...cancelled, old.id])),
            now: this.say(old, entries, cancelled),
            keep: () => this.cancelSheet?.close(),
            yes: () => this.cancel(old),
        });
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
