import {css, html, nothing} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {clockText, dayFull, dayOf} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import type {NotRestored} from './record-store';
import {backIcon, keyField, LocalizedElement, screenStyles} from './ui';

/** Why the last try brought nothing back. "none" and "no_camera" are about the photo of the key. */
export type RestoreProblem = NotRestored | 'none' | 'no_camera';

const SAYS: Record<RestoreProblem, MessageKey> = {
    short: 'key.digit',
    wrong: 'key.digit',
    other: 'lock.other',
    unreadable: 'restore.not_record',
    newer: 'record.newer',
    damaged: 'restore.damaged',
    failed: 'restore.damaged',
    none: 'key.photo_none',
    no_camera: 'key.photo_failed',
};

/**
 * Brings a record back: the owner chooses the copy, then gives the key, by a photo of the printed sheet
 * or by typing. When Android brought the record back by itself, the key alone is enough; a copy can
 * still be chosen, because Android's backup may be older than the copy in the folder. Nothing is written
 * on the phone before the key has opened the copy.
 */
@customElement('mk-restore')
export class RestorePage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            h2 {
                margin: 14px 0 6px;
                color: var(--muted);
                font-size: var(--size-s);
            }
            p {
                margin: 0 0 10px;
            }
            .done {
                padding: 8px 12px;
                border-radius: var(--round-m);
                background: var(--soft);
            }
            .btn {
                width: 100%;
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

    /** The moment the record that Android brought back with the phone was written, when it did. */
    @property({attribute: false}) came: string | null = null;
    /** The moment the chosen copy was written. Its time tells a copy from the one before it, of the same day. */
    @property({attribute: false}) day: string | null = null;
    @property({attribute: false}) problem: RestoreProblem | null = null;
    /** A file is being read, or the copy is being opened. */
    @property({type: Boolean}) busy = false;
    @state() private typing = false;
    @state() private typed = '';

    /** One step back: out of the typing, then out of the screen. Not out when a record waits for its key. */
    back(): boolean {
        if (this.typing) {
            this.typing = false;
            return true;
        }
        if (this.came) return false;
        this.tell('mk-close');
        return true;
    }

    private says(...about: RestoreProblem[]) {
        const {problem} = this;
        if (!problem || !about.includes(problem)) return nothing;
        return html`<p class="problem" role="alert" id="restore-problem" data-testid="restore-problem">
            ${t(SAYS[problem])}
        </p>`;
    }

    private copy() {
        const day = this.day ?? this.came;
        return html`
            ${
                this.came && !this.day
                    ? html`<p class="done" id="restore-came" data-testid="restore-came">${t('restore.came')}</p>`
                    : html`<h2>${t('restore.copy_label')}</h2>`
            }
            ${
                day
                    ? html`<p class="done" role="status" id="restore-day" data-testid="restore-day">
                          ${t('restore.picked', {day: dayFull(dayOf(day), getLocale(), 'long'), time: clockText(day)})}
                      </p>`
                    : html`<p>${t('restore.copy_text')}</p>`
            }
            <button
                class="btn ghost"
                id="restore-pick"
                data-testid="restore-pick"
                ?disabled=${this.busy}
                @click=${() => this.tell('mk-pick')}
            >
                ${t('restore.pick')}
            </button>
            ${this.says('unreadable', 'newer', 'damaged', 'failed')}
        `;
    }

    render() {
        const ready = (this.day ?? this.came) !== null;
        const closable = !this.came || this.typing;
        return html`
            <header>
                ${
                    closable
                        ? html`<button
                              class="round"
                              id="restore-back"
                              data-testid="restore-back"
                              aria-label=${t('nav.back')}
                              @click=${() => this.back()}
                          >
                              <span class="flip">${backIcon}</span>
                          </button>`
                        : nothing
                }
                <h1>${t('restore.title')}</h1>
            </header>
            <div class="body" tabindex="0" role="group" aria-label=${t('restore.title')}>
                ${
                    this.typing
                        ? html`${keyField(this.typed, (typed) => {
                              this.typed = typed;
                          })}
                          <div style="margin-top:10px">${this.says('short', 'wrong', 'other', 'newer', 'damaged', 'failed')}</div>`
                        : html`${this.copy()}
                              <h2>${t('restore.key_label')}</h2>
                              <p>${t('restore.key_text')}</p>
                              ${this.says('short', 'wrong', 'other', 'none', 'no_camera')}`
                }
            </div>
            <div class="foot">
                ${
                    this.typing
                        ? html`<button
                              class="btn"
                              id="restore-open"
                              data-testid="restore-open"
                              ?disabled=${this.busy || !this.typed.trim()}
                              @click=${() => this.tell('mk-typed', this.typed)}
                          >
                              ${t('restore.open')}
                          </button>`
                        : html`<button
                                  class="btn"
                                  id="restore-photo"
                                  data-testid="restore-photo"
                                  ?disabled=${this.busy || !ready}
                                  @click=${() => this.tell('mk-photo')}
                              >
                                  ${t('restore.photo')}
                              </button>
                              <button
                                  class="quiet"
                                  id="restore-type"
                                  data-testid="restore-type"
                                  ?disabled=${!ready}
                                  @click=${() => {
                                      this.typing = true;
                                      this.tell('mk-typing');
                                  }}
                              >
                                  ${t('restore.type')}
                              </button>`
                }
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-restore': RestorePage;
    }
}
