import {css, html, nothing} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {dayText} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatMoney} from '../lib/money/amount';
import {GROUPS, type Group, type RecordView, type Row, rowsOf} from '../lib/record';
import {isolate, moneyText} from '../lib/sentences';
import {LocalizedElement, plusIcon, screenStyles} from './ui';

// Written out in full so the translation check sees every key in use.
const TITLE: Record<Group, MessageKey> = {
    iOwe: 'group.iOwe',
    iKeep: 'group.iKeep',
    owedToMe: 'group.owedToMe',
    keptForMe: 'group.keptForMe',
};
const AUNT = {minor: 2_000_000, currency: 'MAD', decimals: 2};

/** Who owes what. Tapping "+" starts an entry; the person chosen is in the event. */
@customElement('mk-home')
export class HomePage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .group {
                display: flex;
                align-items: center;
                min-height: 44px;
                margin-top: 4px;
            }
            .group h2 {
                margin: 0;
            }
            .what {
                display: grid;
                place-items: center;
                width: 44px;
                height: 44px;
                padding: 0;
                border: 0;
                background: none;
                color: var(--muted);
            }
            .what span {
                display: grid;
                place-items: center;
                width: 22px;
                height: 22px;
                border: 1.5px solid currentColor;
                border-radius: 50%;
                font-size: var(--size-xs);
                font-weight: 800;
            }
            .empty {
                display: grid;
                align-content: center;
                min-height: 100%;
                text-align: center;
            }
            .empty h2 {
                margin: 6px 0;
                font-size: var(--size-xl);
                font-weight: 800;
                line-height: 1.25;
            }
            .empty p {
                margin: 0;
                font-size: var(--size-s);
                color: var(--muted);
            }
            .saved {
                flex: none;
                margin: 0 16px 10px;
                padding: 11px 14px;
                border-radius: var(--round-m);
                background: var(--text);
                color: var(--bg);
                font-size: var(--size-s);
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    /** An entry was just saved. */
    @property({type: Boolean}) saved = false;
    @query('dialog') private sheet!: HTMLDialogElement;

    /** Back closes the explanation first. */
    back(): boolean {
        if (!this.sheet?.open) return false;
        this.sheet.close();
        return true;
    }

    private row(group: Group, {person, balances, date}: Row) {
        return html`<li>
            <div class="item" data-testid="row-${group}">
                <span class="main">
                    <bdi>${person.name}</bdi>
                    <small>${dayText(date, getLocale())}</small>
                </span>
                <span>${balances.map((b) => html`<span class="amount">${formatMoney(b)}</span>`)}</span>
                <button
                    class="round add"
                    data-testid="add-with"
                    aria-label=${t('home.add_with', {name: isolate(person.name)})}
                    @click=${() => this.tell('mk-add', person)}
                >
                    ${plusIcon}
                </button>
            </div>
        </li>`;
    }

    private group(group: Group) {
        const rows = rowsOf(this.record, group);
        if (!rows.length) return nothing;
        return html`<section id="group-${group}" data-testid="group-${group}">
            <div class="group">
                <h2 class="label">${t(TITLE[group])}</h2>
                ${
                    group === 'iKeep'
                        ? html`<button
                              class="what"
                              id="what-amanah"
                              data-testid="what-amanah"
                              aria-label=${t('amanah.what')}
                              @click=${() => this.sheet.showModal()}
                          >
                              <span aria-hidden="true">?</span>
                          </button>`
                        : nothing
                }
            </div>
            <ul class="list">
                ${rows.map((r) => this.row(group, r))}
            </ul>
        </section>`;
    }

    render() {
        const empty = this.record.entries.length === 0;
        return html`
            <header><h1>${t('app.name')}</h1></header>
            <div class="body">
                ${
                    empty
                        ? html`<div class="empty">
                              <div>
                                  <h2 id="home-empty" data-testid="home-empty">${t('home.empty_title')}</h2>
                                  <p>${t('home.empty_hint')}</p>
                              </div>
                          </div>`
                        : GROUPS.map((g) => this.group(g))
                }
            </div>
            ${this.saved ? html`<div class="saved" role="status" id="saved" data-testid="saved">${t('home.saved')}</div>` : nothing}
            <div class="foot">
                <button class="btn" id="add" data-testid="add" @click=${() => this.tell('mk-add', null)}>
                    + ${t(empty ? 'home.first' : 'home.add')}
                </button>
            </div>
            <dialog aria-labelledby="amanah-title" data-testid="amanah-sheet">
                <h2 id="amanah-title">${t('group.iKeep')}</h2>
                <p>${t('amanah.1')}</p>
                <p>${t('amanah.2')}</p>
                <p class="example">${t('amanah.3', {amount: moneyText(AUNT)})}</p>
                <button class="btn ghost" id="amanah-ok" data-testid="amanah-ok" @click=${() => this.sheet.close()}>
                    ${t('amanah.ok')}
                </button>
            </dialog>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-home': HomePage;
    }
}
