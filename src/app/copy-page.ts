import {css, html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {t} from '../lib/i18n';
import {LocalizedElement, screenStyles} from './ui';

/**
 * Asked once, after the first saved entry: where the encrypted copy of the record is kept. The owner
 * may say "Not now": home then keeps a line until a folder is chosen.
 */
@customElement('mk-copy')
export class CopyPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            h2 {
                margin: 10px 0 8px;
                font-size: var(--size-xl);
                line-height: 1.25;
            }
            p {
                margin: 0 0 10px;
            }
            .hint {
                color: var(--muted);
                font-size: var(--size-s);
            }
            .foot {
                display: grid;
                gap: 8px;
            }
            .quiet {
                text-decoration: underline;
            }
        `,
    ];

    /** The phone could not open its folder screen. */
    @property({type: Boolean}) failed = false;
    /** The folder screen is open, or the first copy is being written. */
    @property({type: Boolean}) busy = false;

    back(): void {
        this.tell('mk-close');
    }

    render() {
        return html`
            <header><h1>${t('copy.title')}</h1></header>
            <div class="body" tabindex="0" role="group" aria-label=${t('copy.title')}>
                <h2 id="copy-ask" data-testid="copy-ask">${t('copy.ask')}</h2>
                <p>${t('copy.what')}</p>
                <p>${t('copy.loss')}</p>
                <p class="hint">${t('copy.offline')}</p>
                ${
                    this.failed
                        ? html`<p class="problem" role="alert" id="folder-problem" data-testid="folder-problem">
                              ${t('copy.no_screen')}
                          </p>`
                        : nothing
                }
            </div>
            <div class="foot">
                <button
                    class="btn"
                    id="copy-folder"
                    data-testid="copy-folder"
                    ?disabled=${this.busy}
                    @click=${() => this.tell('mk-folder')}
                >
                    ${t('copy.choose')}
                </button>
                <button class="quiet" id="copy-later" data-testid="copy-later" @click=${() => this.back()}>
                    ${t('copy.later')}
                </button>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-copy': CopyPage;
    }
}
