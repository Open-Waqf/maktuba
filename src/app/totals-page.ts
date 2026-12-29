import {css, html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {type MessageKey, t} from '../lib/i18n';
import {formatNumber, type Money} from '../lib/money/amount';
import type {Totals} from '../lib/money/ledger';
import {type RecordView, totalsOf} from '../lib/record';
import {backIcon, LocalizedElement, screenStyles} from './ui';

const GROUPS: ReadonlyArray<[keyof Totals, MessageKey]> = [
    ['iOwe', 'group.iOwe'],
    ['iKeep', 'group.iKeep'],
    ['owedToMe', 'totals.expected'],
    ['doubtful', 'totals.doubtful'],
    ['keptForMe', 'group.keptForMe'],
];

/** One line per currency in each group. Only to read: nothing is converted or added together. */
@customElement('mk-totals')
export class TotalsPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .hint {
                margin-top: 16px;
            }
            .label:first-child {
                margin-top: 4px;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;

    back(): void {
        this.tell('mk-close');
    }

    private group(name: keyof Totals, title: MessageKey, sums: readonly Money[]) {
        if (!sums.length) return nothing;
        return html`<h2 class="label" id="totals-${name}">${t(title)}</h2>
            <ul class="list" data-testid="totals-${name}" aria-labelledby="totals-${name}">
                ${sums.map(
                    (m) => html`<li>
                        <div class="item">
                            <span class="main">${m.currency}</span>
                            <span class="amount">${formatNumber(m)}</span>
                        </div>
                    </li>`,
                )}
            </ul>`;
    }

    render() {
        const totals = totalsOf(this.record);
        return html`
            <header>
                <button
                    class="round"
                    id="totals-back"
                    data-testid="totals-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t('totals.title')}</h1>
            </header>
            <!-- Nothing in it can be focused, so the list itself is: a keyboard must be able to scroll it. -->
            <div class="body" tabindex="0" role="group" aria-label=${t('totals.title')}>
                ${GROUPS.map(([name, title]) => this.group(name, title, totals[name]))}
                <p class="hint" data-testid="totals-hint">${t('totals.hint')}</p>
            </div>
            <div class="foot">
                <button
                    class="btn ghost"
                    id="totals-export"
                    data-testid="totals-export"
                    @click=${() => this.tell('mk-export')}
                >
                    ${t('export.title')}
                </button>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-totals': TotalsPage;
    }
}
