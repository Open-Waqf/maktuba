import {css, html, nothing} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {dayInMonth, monthText} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatMoney} from '../lib/money/amount';
import type {Balance, Line, Word} from '../lib/money/ledger';
import {GROUPS, type Group, groupOf, historyOf, type Person, type RecordView} from '../lib/record';
import {fullSentence, groupSentence} from '../lib/sentences';
import {type Add, backIcon, LocalizedElement, type Saved, savedLine, screenStyles} from './ui';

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
                overflow-wrap: anywhere;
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
    @query('dialog') private sheet!: HTMLDialogElement | null;

    /** Back closes the list of balances, then the page. */
    back(): void {
        if (this.sheet?.open) this.sheet.close();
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
                <h1 id="person-name" data-testid="person-name"><bdi>${person.name}</bdi></h1>
            </header>
            <div class="body">
                ${this.open(balances)}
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
            <dialog aria-labelledby="which-title" data-testid="which-sheet">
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
