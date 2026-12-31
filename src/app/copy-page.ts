import {css, html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {t} from '../lib/i18n';
import type {CopyState} from './native';
import {backIcon, copyWhen, LocalizedElement, screenStyles} from './ui';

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

/** From the settings: which folder holds the copy, when it was last written, and another folder. */
@customElement('mk-copy-folder')
export class CopyFolder extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            p {
                margin: 0 0 10px;
            }
            .list {
                margin-bottom: 12px;
            }
            .btn {
                width: 100%;
                margin-bottom: 10px;
            }
            .hint {
                color: var(--muted);
                font-size: var(--size-s);
            }
        `,
    ];

    @property({attribute: false}) copy!: CopyState;
    /** The folder screen is open, or a copy is being written. */
    @property({type: Boolean}) busy = false;

    back(): void {
        this.tell('mk-close');
    }

    render() {
        const {copy} = this;
        return html`
            <header>
                <button
                    class="round"
                    id="folder-back"
                    data-testid="folder-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t('copy.row')}</h1>
            </header>
            <div class="body">
                <p>${t('copy.here')}</p>
                <div class="list">
                    ${
                        copy.name
                            ? html`<div class="item">
                                  <span class="main">
                                      ${t('copy.folder')}
                                      <small><bdi id="folder-name" data-testid="folder-name">${copy.name}</bdi></small>
                                  </span>
                              </div>`
                            : nothing
                    }
                    <div class="item">
                        <span class="main">
                            ${t('copy.last_label')}
                            <small id="folder-last" data-testid="folder-last">${copyWhen(copy) ?? t('copy.not_yet')}</small>
                        </span>
                    </div>
                </div>
                ${
                    copy.moved
                        ? nothing
                        : html`<button
                                  class="btn ghost"
                                  id="folder-change"
                                  data-testid="folder-change"
                                  ?disabled=${this.busy}
                                  @click=${() => this.tell('mk-folder')}
                              >
                                  ${t('copy.change')}
                              </button>
                              <p class="hint">${t('copy.change_hint')}</p>`
                }
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-copy-folder': CopyFolder;
        'mk-copy': CopyPage;
    }
}
