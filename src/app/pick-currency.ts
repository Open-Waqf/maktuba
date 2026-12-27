import {css, html, nothing} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {getLocale, t} from '../lib/i18n';
import {CURRENCIES, currencyName} from '../lib/money/currencies';
import {matches} from '../lib/search';
import {checkIcon, closeIcon, LocalizedElement, screenStyles} from './ui';

/** Any currency of the world. The ones already used come first. */
@customElement('mk-pick-currency')
export class PickCurrency extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .code {
                flex: none;
                min-width: 44px;
                font-weight: 800;
            }
            .item .svg {
                color: var(--accent);
            }
            .none {
                color: var(--muted);
            }
        `,
    ];

    @property() chosen = '';
    @property({attribute: false}) yours: readonly string[] = [];
    @state() private typed = '';

    private list(title: string, codes: readonly string[]) {
        if (!codes.length) return nothing;
        return html`<h2 class="label">${title}</h2>
            <ul class="list">
                ${codes.map(
                    (code) => html`<li>
                        <button
                            class="item"
                            data-testid="currency-${code}"
                            aria-current=${code === this.chosen ? 'true' : nothing}
                            @click=${() => this.tell('mk-currency', code)}
                        >
                            <span class="code">${code}</span>
                            <span class="main">${currencyName(code, getLocale())}</span>
                            ${code === this.chosen ? checkIcon : nothing}
                        </button>
                    </li>`,
                )}
            </ul>`;
    }

    render() {
        // The English name too: "dollar" typed on an Arabic keyboard phone still finds USD.
        const wanted = (code: string) =>
            matches(`${code} ${currencyName(code, getLocale())} ${currencyName(code, 'en')}`, this.typed);
        const yours = this.yours.filter(wanted);
        const others = CURRENCIES.filter((c) => !this.yours.includes(c) && wanted(c));
        return html`
            <header>
                <button
                    class="round"
                    id="currency-close"
                    data-testid="currency-close"
                    aria-label=${t('nav.close')}
                    @click=${() => this.tell('mk-close')}
                >
                    ${closeIcon}
                </button>
                <h1>${t('currency.title')}</h1>
            </header>
            <div class="body">
                <input
                    class="input"
                    id="currency-search"
                    data-testid="currency-search"
                    dir=${this.typed ? 'auto' : nothing}
                    autocomplete="off"
                    aria-label=${t('currency.search')}
                    placeholder=${t('currency.search')}
                    @input=${(e: Event) => {
                        this.typed = (e.target as HTMLInputElement).value;
                    }}
                />
                ${this.list(t('currency.yours'), yours)} ${this.list(t('currency.all'), others)}
                ${yours.length + others.length ? nothing : html`<p class="none" role="status">${t('currency.none')}</p>`}
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-pick-currency': PickCurrency;
    }
}
