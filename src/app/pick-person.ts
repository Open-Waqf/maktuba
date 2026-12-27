import {html, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {dayText} from '../lib/day';
import {getLocale, t} from '../lib/i18n';
import type {Person, RecordView} from '../lib/record';
import {cleanName, matches} from '../lib/search';
import {balanceShort, isolate} from '../lib/sentences';
import {closeIcon, initial, LocalizedElement, screenStyles} from './ui';

/** Choosing the person of an entry: a list to search, or a new name. */
@customElement('mk-pick-person')
export class PickPerson extends LocalizedElement {
    static styles = screenStyles;

    @property({attribute: false}) record!: RecordView;
    @state() private typed = '';
    @query('input') private field!: HTMLInputElement;

    firstUpdated(): void {
        this.field.focus();
    }

    private choose(person: Person) {
        this.tell('mk-person', person);
    }

    private row(person: Person, detail: string) {
        return html`<li>
            <button class="item" data-testid="person" @click=${() => this.choose(person)}>
                <span class="badge" aria-hidden="true">${initial(person.name)}</span>
                <span class="main"><bdi>${person.name}</bdi><small>${person.about ? html`<bdi>${person.about}</bdi> · ` : nothing}${detail}</small></span>
            </button>
        </li>`;
    }

    private found(name: string) {
        const open = (p: Person) =>
            this.record.ledger.balances
                .filter((b) => b.person === p.id)
                .map(balanceShort)
                .join(' · ');
        const people = this.record.recent.filter((p) => matches(`${p.name} ${p.about ?? ''}`, name));
        return html`<ul class="list">
            ${people.map((p) => this.row(p, open(p) || t('who.nothing')))}
            <li>
                <button
                    class="item"
                    id="person-new"
                    data-testid="person-new"
                    @click=${() => this.choose({type: 'person', id: crypto.randomUUID(), name})}
                >
                    <span class="badge" aria-hidden="true">+</span>
                    <span class="main">${t('who.new', {name: isolate(name)})}</span>
                </button>
            </li>
        </ul>`;
    }

    private recent() {
        const {recent, ledger} = this.record;
        if (!recent.length) return nothing;
        const dates = new Map(ledger.lines.map((l) => [l.entry.person, l.entry.date]));
        return html`<h2 class="label">${t('who.recent')}</h2>
            <ul class="list">
                ${recent.map((p) => this.row(p, dayText(dates.get(p.id) ?? '', getLocale())))}
            </ul>`;
    }

    render() {
        const name = cleanName(this.typed);
        return html`
            <header>
                <button
                    class="round"
                    id="who-close"
                    data-testid="who-close"
                    aria-label=${t('nav.close')}
                    @click=${() => this.tell('mk-close')}
                >
                    ${closeIcon}
                </button>
                <h1>${t('who.title')}</h1>
            </header>
            <div class="body">
                <div class="field">
                    <input
                        class="input"
                        id="who-search"
                        data-testid="who-search"
                        dir=${this.typed ? 'auto' : nothing}
                        autocomplete="off"
                        autocapitalize="words"
                        aria-label=${t('who.search')}
                        placeholder=${t('who.search')}
                        .value=${this.typed}
                        @input=${(e: Event) => {
                            this.typed = (e.target as HTMLInputElement).value;
                        }}
                    />
                </div>
                ${name ? this.found(name) : this.recent()}
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-pick-person': PickPerson;
    }
}
