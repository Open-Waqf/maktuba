import {html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {t} from '../lib/i18n';
import {backIcon, LocalizedElement, screenStyles} from './ui';

export type ReadableState = 'saved' | 'failed' | null;

/**
 * The whole record as a file anyone can read. The screen is the warning: it stands before the button,
 * every time. Sends "mk-readable" on the tap; the phone then asks for the fingerprint.
 */
@customElement('mk-readable')
export class ReadablePage extends LocalizedElement {
    static styles = screenStyles;

    /** The phone has a screen lock, so it can ask before the file is made. */
    @property({type: Boolean}) secure = false;
    @property({attribute: false}) result: ReadableState = null;
    @property({type: Boolean}) busy = false;

    back(): void {
        this.tell('mk-close');
    }

    render() {
        const {result} = this;
        return html`
            <header>
                <button
                    class="round"
                    id="readable-back"
                    data-testid="readable-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t('readable.title')}</h1>
            </header>
            <div class="body">
                ${
                    result === 'failed'
                        ? html`<p class="danger" role="alert" data-testid="readable-failed">${t('readable.failed')}</p>`
                        : nothing
                }
                ${
                    result === 'saved'
                        ? html`<p class="good" role="status" data-testid="readable-saved">${t('readable.saved')}</p>`
                        : nothing
                }
                <p>${t('readable.what')}</p>
                <p class="problem" data-testid="readable-warning">
                    <b>${t('readable.warn')}</b> ${t('readable.warn_what')}
                </p>
                <p class="quiet-text">${t('readable.reading')}</p>
            </div>
            <div class="foot">
                <button
                    class="btn"
                    id="readable-save"
                    data-testid="readable-save"
                    ?disabled=${this.busy}
                    @click=${() => this.tell('mk-readable')}
                >
                    ${t('readable.save')}
                </button>
                ${
                    this.secure
                        ? html`<p class="hint center" data-testid="readable-asks">${t('readable.asks')}</p>`
                        : html`<p class="danger" data-testid="readable-no-lock">${t('readable.no_lock')}</p>`
                }
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-readable': ReadablePage;
    }
}
