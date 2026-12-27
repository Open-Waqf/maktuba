import {css, html, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {dayInMonth, dayText, monthText} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatMoney} from '../lib/money/amount';
import type {Forgiveness} from '../lib/money/entry';
import {type Balance, isFinal, type Line, type Word} from '../lib/money/ledger';
import {
    type Change,
    dialable,
    GROUPS,
    type Group,
    groupOf,
    historyOf,
    owesMe,
    type Person,
    type RecordView,
} from '../lib/record';
import {balanceSentence, fullSentence, groupSentence, moneyText, sentenceAfter} from '../lib/sentences';
import {dial} from './native';
import {
    type Add,
    backIcon,
    cancelSheet,
    forwardIcon,
    LocalizedElement,
    phoneIcon,
    type Saved,
    savedLine,
    screenStyles,
} from './ui';

const WORD: Record<Word, MessageKey> = {
    lent: 'word.lent',
    borrowed: 'word.borrowed',
    repayment: 'word.repayment',
    repayment_received: 'word.repayment_received',
    received_to_keep: 'word.received_to_keep',
    returned: 'word.returned',
    left_with_them: 'word.left_with_them',
    got_back: 'word.got_back',
    forgiven_by_me: 'word.forgiven_by_me',
    forgiven_by_them: 'word.forgiven_by_them',
};

/** One person: what is open, and everything that happened. */
@customElement('mk-person-page')
export class PersonPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            h1 {
                min-width: 0;
            }
            .who {
                display: block;
                min-width: 44px;
                min-height: 44px;
                padding: 0;
                border: 0;
                background: none;
                font-weight: 700;
                text-align: start;
                overflow-wrap: anywhere;
            }
            .who small {
                display: block;
                font-size: var(--size-xs);
                font-weight: 400;
                color: var(--muted);
            }
            .who small.link {
                font-weight: 600;
                color: var(--accent);
            }
            a.round {
                color: var(--accent);
            }
            .notes {
                margin-top: 8px;
            }
            .notes .item {
                overflow-wrap: anywhere;
            }
            .notes .text {
                white-space: pre-line;
            }
            .notes .more {
                color: var(--accent);
                font-weight: 600;
            }
            .notes .svg {
                flex: none;
                color: var(--muted);
            }
            .doubtful {
                gap: 0;
                padding-block: 0;
            }
            .switch {
                display: grid;
                place-items: center;
                width: 52px;
                height: 48px;
                margin-inline-start: auto;
                margin-inline-end: -5px;
                padding: 0;
                border: 0;
                background: none;
            }
            .switch span {
                width: 42px;
                height: 24px;
                padding: 3px;
                border-radius: 12px;
                background: var(--muted);
            }
            .switch span::before {
                content: '';
                display: block;
                width: 18px;
                height: 18px;
                border-radius: 50%;
                background: var(--card);
            }
            .switch[aria-checked='true'] span {
                background: var(--accent);
            }
            .switch[aria-checked='true'] span::before {
                margin-inline-start: auto;
            }
            .line {
                display: block;
            }
            .part {
                display: flex;
                align-items: baseline;
                justify-content: space-between;
                gap: 10px;
            }
            .line small {
                overflow-wrap: anywhere;
            }
            .struck .part {
                color: var(--muted);
            }
            .struck s {
                text-decoration-thickness: 1.5px;
            }
            .two {
                display: flex;
                gap: 8px;
            }
            .two > * {
                flex: 1;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) person!: Person;
    @property({attribute: false}) saved: Saved = null;
    /** The last tap on the switch could not be saved. */
    @property({type: Boolean}) failed = false;
    /** What the list of balances is asked for. */
    @state() private choosing: 'pay' | 'forgive' | 'forgiven' = 'pay';
    /** The line "forgiven by them" that was tapped. */
    @state() private wrong: Forgiveness | null = null;
    @query('#which-sheet') private sheet!: HTMLDialogElement | null;
    @query('#cancel-sheet') private cancelSheet!: HTMLDialogElement | null;
    @query('#doubtful-sheet') private doubtfulSheet!: HTMLDialogElement;

    /** Back closes the list of balances, then the page. */
    back(): void {
        if (this.sheet?.open) this.sheet.close();
        else if (this.cancelSheet?.open) this.cancelSheet.close();
        else if (this.doubtfulSheet.open) this.doubtfulSheet.close();
        else this.tell('mk-close');
    }

    private get balances(): Balance[] {
        return this.record.ledger.balances.filter((b) => b.person === this.person.id);
    }

    /** The balances the open question is about. Forgiving is only for debts. */
    private choices(what = this.choosing): Balance[] {
        if (what === 'pay') return this.balances;
        const group = what === 'forgive' ? 'owedToMe' : 'iOwe';
        return this.balances.filter((b) => groupOf(b) === group);
    }

    /** One balance: straight to the form. Several: ask which one. */
    private async choose(what: typeof this.choosing) {
        this.choosing = what;
        const [first, ...rest] = this.choices();
        if (first && !rest.length) return this.go(first);
        await this.updateComplete;
        this.sheet?.showModal();
    }

    private go(balance: Balance) {
        if (this.choosing === 'pay') this.tell<Add>('mk-add', {person: this.person, full: balance});
        else this.tell('mk-forgive', balance);
    }

    private async askCancel(entry: Forgiveness) {
        this.wrong = entry;
        await this.updateComplete;
        this.cancelSheet?.showModal();
    }

    private cancelling({id, person, amount}: Forgiveness) {
        const {entries, cancelled} = this.record;
        const balance = {person, kind: 'debt', currency: amount.currency} as const;
        const say = (gone: typeof cancelled) => sentenceAfter(this.person.name, balance, entries, gone);
        return cancelSheet({
            after: say(new Set([...cancelled, id])),
            now: say(cancelled),
            keep: () => this.cancelSheet?.close(),
            yes: () => {
                this.cancelSheet?.close();
                const change: Change = {type: 'cancellation', id: crypto.randomUUID(), cancels: id};
                this.tell<Change[]>('mk-cancel', [change]);
            },
        });
    }

    /** Quiet, under the two buttons: letting go of a debt, in the direction it is owed. */
    private forgiving() {
        const link = (what: 'forgive' | 'forgiven', key: MessageKey) =>
            this.choices(what).length
                ? html`<button class="quiet" id=${what} data-testid=${what} @click=${() => void this.choose(what)}>
                      ${t(key)}
                  </button>`
                : nothing;
        const links = [link('forgive', 'forgive.link'), link('forgiven', 'forgive.link_them')];
        return links.some((l) => l !== nothing) ? html`<div class="two">${links}</div>` : nothing;
    }

    private open(balances: Balance[]) {
        const sentence = (group: Group) => {
            const [first, ...rest] = balances.filter((b) => groupOf(b) === group);
            return first ? html`<p>${groupSentence(this.person.name, [first, ...rest])}</p>` : nothing;
        };
        return html`<div class="open" id="person-open" data-testid="person-open">
            ${balances.length ? GROUPS.map(sentence) : html`<p>${t('who.nothing')}</p>`}
        </div>`;
    }

    private toggleDoubtful() {
        const {doubtful, ...person} = this.person;
        this.tell<Person>('mk-person-save', doubtful ? person : {...person, doubtful: true});
    }

    private notes(open: boolean) {
        const {agreed, doubtful} = this.person;
        if (!open && !agreed) return nothing;
        const edit = () => this.tell('mk-edit', 'agreed');
        return html`<div class="list notes">
            <button class="item" id="agreed" data-testid="agreed" @click=${edit}>
                ${
                    agreed
                        ? html`<span class="main">
                                  <small>${t('agreed.title')}</small>
                                  ${agreed.text ? html`<span class="text" dir="auto">${agreed.text}</span>` : nothing}
                                  ${
                                      agreed.by
                                          ? html`<small>
                                                ${t('agreed.by_day', {day: dayText(agreed.by, getLocale())})}
                                            </small>`
                                          : nothing
                                  }
                              </span>
                              <span class="flip">${forwardIcon}</span>`
                        : html`<span class="main">${t('agreed.title')}</span>
                              <span class="more">${t('notes.add')}</span>`
                }
            </button>
            ${
                owesMe(this.record, this.person.id)
                    ? html`<div class="item doubtful">
                          <span id="doubtful-name">${t('doubtful.title')}</span>
                          <button
                              class="what"
                              id="what-doubtful"
                              data-testid="what-doubtful"
                              aria-label=${t('amanah.what')}
                              @click=${() => this.doubtfulSheet.showModal()}
                          >
                              <span aria-hidden="true">?</span>
                          </button>
                          <button
                              class="switch"
                              role="switch"
                              id="doubtful"
                              data-testid="doubtful"
                              aria-labelledby="doubtful-name"
                              aria-checked=${doubtful ? 'true' : 'false'}
                              @click=${this.toggleDoubtful}
                          >
                              <span></span>
                          </button>
                      </div>`
                    : nothing
            }
        </div>`;
    }

    private line({entry, struck, cancelled, parts}: Line) {
        const details = [dayInMonth(entry.date, getLocale())];
        if (entry.type === 'movement' && entry.settles)
            details.push(t('person.paid_with', {amount: moneyText(entry.amount)}));
        if (struck) details.push(t(cancelled ? 'person.cancelled' : 'person.corrected'));
        else if (entry.type === 'movement' && entry.means)
            details.push(t(entry.means === 'cash' ? 'entry.cash' : 'entry.transfer').toLowerCase());
        const note = !struck && entry.type === 'movement' ? entry.note : undefined;
        const inside = html`${parts.map(({word, money}) => {
            const [name, amount] = [t(WORD[word]), formatMoney(money)];
            return html`<span class="part">
                <span>${struck ? html`<s>${name}</s>` : name}</span>
                <span class="amount">${struck ? html`<s>${amount}</s>` : amount}</span>
            </span>`;
        })}<small>${details.join(' · ')}${note ? html` · <bdi>${note}</bdi>` : nothing}</small>`;
        return html`<li>
            ${
                struck || isFinal(entry)
                    ? html`<div class="item line ${struck ? 'struck' : ''}" data-testid="line">${inside}</div>`
                    : html`<button
                          class="item line"
                          data-testid="line"
                          @click=${() => (entry.type === 'movement' ? this.tell('mk-correct', entry) : void this.askCancel(entry))}
                      >
                          ${inside}
                      </button>`
            }
        </li>`;
    }

    private full(balances: Balance[]) {
        if (!balances.length) return nothing;
        const all = (group: Group) => balances.every((b) => groupOf(b) === group);
        const label = all('iKeep') ? 'person.returned' : all('keptForMe') ? 'person.got_back' : 'person.paid';
        return html`<button
            class="btn ghost"
            id="person-full"
            data-testid="person-full"
            @click=${() => void this.choose('pay')}
        >
            ${t(label)}
        </button>`;
    }

    render() {
        const {balances, person} = this;
        const number = dialable(person.phone);
        return html`
            <header>
                <button
                    class="round"
                    id="person-back"
                    data-testid="person-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>
                    <button
                        class="who"
                        id="person-about"
                        data-testid="person-about"
                        @click=${() => this.tell('mk-edit', 'about')}
                    >
                        <bdi data-testid="person-name">${person.name}</bdi>
                        ${
                            person.about
                                ? html`<small><bdi>${person.about}</bdi></small>`
                                : html`<small class="link">${t('about.title')}</small>`
                        }
                    </button>
                </h1>
                ${
                    number
                        ? html`<a class="round" id="call" data-testid="call" href="tel:${number}" @click=${(e: Event) => dial(e, number)} aria-label=${t('about.call')}>
                              ${phoneIcon}
                          </a>`
                        : nothing
                }
            </header>
            <div class="body">
                ${this.failed ? html`<p class="problem" role="alert" data-testid="failed">${t('notes.failed')}</p>` : nothing}
                ${this.open(balances)} ${this.notes(balances.length > 0)}
                ${historyOf(this.record, person.id).map(
                    ({month, lines}) => html`<h2 class="label">${monthText(month, getLocale())}</h2>
                        <ul class="list">
                            ${lines.map((l) => this.line(l))}
                        </ul>`,
                )}
            </div>
            ${savedLine(this.saved, (entry) => this.tell('mk-correct', entry))}
            <div class="foot">
                <div class="two">
                    <button
                        class="btn"
                        id="person-add"
                        data-testid="person-add"
                        @click=${() => this.tell<Add>('mk-add', {person})}
                    >
                        + ${t('person.entry')}
                    </button>
                    ${this.full(balances)}
                </div>
                ${this.forgiving()}
            </div>
            ${this.wrong ? this.cancelling(this.wrong) : nothing}
            <dialog id="doubtful-sheet" aria-labelledby="doubtful-title" data-testid="doubtful-sheet">
                <h2 id="doubtful-title">${t('doubtful.title')}</h2>
                <p>${t('doubtful.1')}</p>
                <p>${t('doubtful.2')}</p>
                <button class="btn ghost" id="doubtful-ok" data-testid="doubtful-ok" @click=${() => this.doubtfulSheet.close()}>
                    ${t('amanah.ok')}
                </button>
            </dialog>
            <dialog id="which-sheet" aria-labelledby="which-title" data-testid="which-sheet">
                <h2 id="which-title">${t('person.which')}</h2>
                <ul class="list">
                    ${this.choices().map(
                        (b) => html`<li>
                            <button class="item" data-testid="which" @click=${() => this.go(b)}>
                                <span class="main">${(this.choosing === 'pay' ? fullSentence : balanceSentence)(person.name, b)}</span>
                            </button>
                        </li>`,
                    )}
                </ul>
            </dialog>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-person-page': PersonPage;
    }
}
