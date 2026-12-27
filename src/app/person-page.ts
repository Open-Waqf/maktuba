import {css, html, nothing} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {dayInMonth, dayText, monthText} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatMoney} from '../lib/money/amount';
import type {Balance, Line, Word} from '../lib/money/ledger';
import {
    dialable,
    GROUPS,
    type Group,
    groupOf,
    historyOf,
    owesMe,
    type Person,
    type RecordView,
} from '../lib/record';
import {fullSentence, groupSentence} from '../lib/sentences';
import {dial} from './native';
import {
    type Add,
    backIcon,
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
    forgiven_by_me: 'word.forgiven',
    forgiven_by_them: 'word.forgiven',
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
            .open {
                padding: 12px 14px;
                border: 1px solid var(--line);
                border-radius: var(--round-m);
                background: var(--card);
                font-weight: 700;
                overflow-wrap: anywhere;
            }
            .open p {
                margin: 0;
            }
            .open p + p {
                margin-top: 6px;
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
            .two .btn {
                flex: 1;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) person!: Person;
    @property({attribute: false}) saved: Saved = null;
    /** The last tap on the switch could not be saved. */
    @property({type: Boolean}) failed = false;
    @query('#which-sheet') private sheet!: HTMLDialogElement | null;
    @query('#doubtful-sheet') private doubtfulSheet!: HTMLDialogElement;

    /** Back closes the list of balances, then the page. */
    back(): void {
        if (this.sheet?.open) this.sheet.close();
        else if (this.doubtfulSheet.open) this.doubtfulSheet.close();
        else this.tell('mk-close');
    }

    private get balances(): Balance[] {
        return this.record.ledger.balances.filter((b) => b.person === this.person.id);
    }

    private pay(full: Balance) {
        this.tell<Add>('mk-add', {person: this.person, full});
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
                struck || entry.type !== 'movement'
                    ? html`<div class="item line ${struck ? 'struck' : ''}" data-testid="line">${inside}</div>`
                    : html`<button
                          class="item line"
                          data-testid="line"
                          @click=${() => this.tell('mk-correct', entry)}
                      >
                          ${inside}
                      </button>`
            }
        </li>`;
    }

    private full(balances: Balance[]) {
        const [first] = balances;
        if (!first) return nothing;
        const all = (group: Group) => balances.every((b) => groupOf(b) === group);
        const label = all('iKeep') ? 'person.returned' : all('keptForMe') ? 'person.got_back' : 'person.paid';
        return html`<button
            class="btn ghost"
            id="person-full"
            data-testid="person-full"
            @click=${() => (balances.length === 1 ? this.pay(first) : this.sheet?.showModal())}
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
            <div class="foot two">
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
                    ${balances.map(
                        (b) => html`<li>
                            <button class="item" data-testid="which" @click=${() => this.pay(b)}>
                                <span class="main">${fullSentence(person.name, b)}</span>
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
