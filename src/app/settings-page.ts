import {html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {dayText} from '../lib/day';
import {getLocale, t} from '../lib/i18n';
import type {KeyStatus} from './record-store';
import {backIcon, forwardIcon, LocalizedElement, screenStyles} from './ui';

/** What the owner can look after. For now: the key, and whether the phone protects it. */
@customElement('mk-settings')
export class SettingsPage extends LocalizedElement {
    static styles = [screenStyles];

    @property({attribute: false}) status!: KeyStatus;

    back(): void {
        this.tell('mk-close');
    }

    render() {
        const {secure, checked} = this.status;
        return html`
            <header>
                <button
                    class="round"
                    id="settings-back"
                    data-testid="settings-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t('settings.title')}</h1>
            </header>
            <div class="body">
                ${
                    secure
                        ? nothing
                        : html`<p class="danger" role="alert" id="no-lock" data-testid="no-lock">${t('key.nolock')}</p>`
                }
                <div class="list">
                    <button class="item" id="open-key" data-testid="open-key" @click=${() => this.tell('mk-key')}>
                        <span class="main">
                            ${t('key.title')}
                            <small>
                                ${
                                    checked
                                        ? t('key.checked', {day: dayText(checked, getLocale())})
                                        : t('key.unchecked')
                                }
                            </small>
                        </span>
                        <span class="flip">${forwardIcon}</span>
                    </button>
                </div>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-settings': SettingsPage;
    }
}
