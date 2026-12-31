import {css, html, nothing} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {t} from '../lib/i18n';
import type {Typed} from './record-store';
import {keyField, LocalizedElement, screenStyles} from './ui';

/**
 * In front of the record until the phone has seen the fingerprint or the screen lock. Android's own
 * prompt comes over it. When the phone lost its key, the owner types the printed one here.
 */
@customElement('mk-lock')
export class LockPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .closed {
                display: grid;
                align-content: center;
                min-height: 100%;
                text-align: center;
            }
            .closed p {
                margin: 0;
            }
        `,
    ];

    /** The phone can no longer open the record by itself. */
    @property({type: Boolean}) lost = false;
    /** Why the key typed last was not taken. */
    @property({attribute: false}) result: Typed | null = null;
    @state() private typed = '';

    private body() {
        if (!this.lost)
            return html`<div class="closed"><p id="lock-text" data-testid="lock-text">${t('lock.text')}</p></div>`;
        return html`<p class="problem" role="alert" id="lock-lost" data-testid="lock-lost">${t('lock.lost')}</p>
            ${keyField(this.typed, (typed) => {
                this.typed = typed;
            })}
            ${
                this.result
                    ? html`<p class="problem" role="alert" data-testid="key-problem" style="margin-top:10px">
                          ${t(this.result === 'other' ? 'lock.other' : 'key.digit')}
                      </p>`
                    : nothing
            }`;
    }

    render() {
        return html`
            <header><h1>${t('app.name')}</h1></header>
            <div class="body">${this.body()}</div>
            <div class="foot">
                <button
                    class="btn"
                    id="unlock"
                    data-testid="unlock"
                    ?disabled=${this.lost && !this.typed.trim()}
                    @click=${() => (this.lost ? this.tell('mk-typed', this.typed) : this.tell('mk-unlock'))}
                >
                    ${t('lock.open')}
                </button>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-lock': LockPage;
    }
}
