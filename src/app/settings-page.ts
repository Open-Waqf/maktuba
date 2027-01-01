import {css, html, nothing} from 'lit';
import {customElement, property} from 'lit/decorators.js';
import {
    CALENDARS,
    type Calendar,
    dayText,
    hasHijri,
    hijriDay,
    SHIFTS,
    type Shift,
    showDates,
    shownDates,
    today,
} from '../lib/day';
import {
    chooseLocale,
    getLocale,
    LOCALE_NAMES,
    LOCALES,
    type Locale,
    type MessageKey,
    savedLocale,
    t,
} from '../lib/i18n';
import {applyTheme, savedTheme, THEMES, type Theme} from '../lib/theme';
import {type CopyState, matchPhone} from './native';
import type {KeyStatus} from './record-store';
import {backIcon, copyWhen, forwardIcon, LocalizedElement, screenStyles} from './ui';

const CALENDAR_NAMES: Record<Calendar, MessageKey> = {
    gregorian: 'settings.dates_gregorian',
    hijri: 'settings.dates_hijri',
};

// Written left to right in Arabic too, so that the sign stays in front of the number.
const SHIFT_NAMES: Record<Shift, string> = {'-1': '\u2066\u22121\u2069', '0': '0', '1': '\u2066+1\u2069'};

const THEME_NAMES: Record<Theme, MessageKey> = {
    system: 'settings.theme_system',
    light: 'settings.theme_light',
    dark: 'settings.theme_dark',
};

/** What the owner can look after: the key, the copy outside the phone, the language and the theme. */
@customElement('mk-settings')
export class SettingsPage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            h2 {
                margin: 14px 4px 6px;
                font-size: var(--size-s);
                color: var(--muted);
            }
            .value {
                flex: none;
                color: var(--muted);
                font-size: var(--size-s);
            }
            .missing {
                color: var(--danger);
            }
            .theme {
                display: block;
                min-height: 0;
            }
            .seg {
                display: flex;
                margin-top: 8px;
                overflow: hidden;
                border: 1.5px solid var(--accent);
                border-radius: var(--round-m);
            }
            .seg button {
                flex: 1;
                min-height: 44px;
                padding: 8px 4px;
                border: 0;
                background: none;
                color: var(--accent);
                font-size: var(--size-s);
                font-weight: 600;
            }
            .seg button[aria-checked='true'] {
                background: var(--accent);
                color: var(--on-accent);
            }
            .theme small {
                display: block;
                margin-top: 8px;
                color: var(--muted);
                font-size: var(--size-s);
                font-weight: 400;
            }
            .theme .now {
                color: var(--text);
            }
        `,
    ];

    @property({attribute: false}) status!: KeyStatus;
    /** The copy outside the phone. Null where there is none to speak of. */
    @property({attribute: false}) copy: CopyState | null = null;
    /** Old records can be brought in: this phone may write. */
    @property({type: Boolean}) canImport = false;
    /** There is a record on this phone that can be sent. */
    @property({type: Boolean}) record = false;

    back(): void {
        this.tell('mk-close');
    }

    private theme(theme: Theme) {
        applyTheme(theme, true);
        matchPhone(theme);
        this.requestUpdate();
    }

    private dates(next: {calendar: Calendar; shift: Shift}) {
        showDates(next, true);
        // Every screen that is open writes its dates again.
        window.dispatchEvent(new CustomEvent('mk-locale'));
    }

    /** The calendar of the dates and, in Hijri, the correction of one day. Not shown where the phone has no Hijri calendar. */
    private datesRows() {
        if (!hasHijri()) return nothing;
        const {calendar, shift} = shownDates();
        return html`<div class="item theme">
                <span id="dates-label">${t('settings.dates')}</span>
                <div class="seg" role="radiogroup" aria-labelledby="dates-label">
                    ${CALENDARS.map(
                        (one) =>
                            html`<button
                                role="radio"
                                id="dates-${one}"
                                data-testid="dates-${one}"
                                aria-checked=${one === calendar ? 'true' : 'false'}
                                @click=${() => this.dates({calendar: one, shift})}
                            >
                                ${t(CALENDAR_NAMES[one])}
                            </button>`,
                    )}
                </div>
            </div>
            ${
                calendar === 'hijri'
                    ? html`<div class="item theme" data-testid="hijri-day">
                          <span id="shift-label">${t('settings.hijri_day')}</span>
                          <div class="seg" role="radiogroup" aria-labelledby="shift-label">
                              ${SHIFTS.map(
                                  (one) =>
                                      html`<button
                                          role="radio"
                                          id="shift-${one}"
                                          data-testid="shift-${one}"
                                          aria-checked=${one === shift ? 'true' : 'false'}
                                          @click=${() => this.dates({calendar, shift: one})}
                                      >
                                          ${SHIFT_NAMES[one]}
                                      </button>`,
                              )}
                          </div>
                          <small class="now" role="status" data-testid="hijri-today">
                              ${t('settings.hijri_today', {day: hijriDay(today(), getLocale())})}
                          </small>
                          <small>${t('settings.hijri_hint')}</small>
                      </div>`
                    : nothing
            }`;
    }

    private copyRow() {
        const {copy} = this;
        if (!copy) return nothing;
        const when = copyWhen(copy);
        return html`<button
            class="item"
            id="open-folder"
            data-testid="open-folder"
            @click=${() => this.tell(copy.folder ? 'mk-copy-folder' : 'mk-copy-ask')}
        >
            <span class="main">
                ${t('copy.row')}
                ${
                    copy.folder
                        ? html`${copy.name ? html`<small><bdi>${t('copy.row_folder', {name: copy.name})}</bdi></small>` : nothing}
                              <small>${when ? t('copy.row_last', {when}) : t('copy.not_yet')}</small>`
                        : html`<small class="missing">${t('copy.row_none')}</small>`
                }
            </span>
            <span class="flip">${forwardIcon}</span>
        </button>`;
    }

    render() {
        const {secure, checked} = this.status;
        const chosen = savedLocale();
        const theme = savedTheme();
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
                <h2>${t('settings.record')}</h2>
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
                    ${this.copyRow()}
                    ${
                        this.record
                            ? html`<button
                                  class="item"
                                  id="send-backup"
                                  data-testid="send-backup"
                                  @click=${() => this.tell('mk-copy-send')}
                              >
                                  <span class="main">
                                      ${t('copy.send')}
                                      <small>${t('copy.send_what')}</small>
                                  </span>
                                  <span class="flip">${forwardIcon}</span>
                              </button>`
                            : nothing
                    }
                </div>
                <h2>${t('settings.app')}</h2>
                <div class="list">
                    <button
                        class="item"
                        id="open-language"
                        data-testid="open-language"
                        @click=${() => this.tell('mk-language')}
                    >
                        <span class="main">${t('settings.language')}</span>
                        <span class="value" data-testid="language-now">
                            ${chosen ? LOCALE_NAMES[chosen] : t('settings.same_language')}
                        </span>
                        <span class="flip">${forwardIcon}</span>
                    </button>
                    <div class="item theme">
                        <span id="theme-label">${t('settings.theme')}</span>
                        <div class="seg" role="radiogroup" aria-labelledby="theme-label">
                            ${THEMES.map(
                                (one) =>
                                    html`<button
                                        role="radio"
                                        id="theme-${one}"
                                        data-testid="theme-${one}"
                                        aria-checked=${one === theme ? 'true' : 'false'}
                                        @click=${() => this.theme(one)}
                                    >
                                        ${t(THEME_NAMES[one])}
                                    </button>`,
                            )}
                        </div>
                    </div>
                    ${this.datesRows()}
                </div>
                ${
                    this.canImport
                        ? html`<h2>${t('settings.advanced')}</h2>
                              <div class="list">
                                  <button
                                      class="item"
                                      id="open-import"
                                      data-testid="open-import"
                                      @click=${() => this.tell('mk-open-import')}
                                  >
                                      <span class="main">
                                          ${t('import.title')}
                                          <small>${t('import.row_what')}</small>
                                      </span>
                                      <span class="flip">${forwardIcon}</span>
                                  </button>
                              </div>`
                        : nothing
                }
            </div>
        `;
    }
}

/** The languages of the app, each in its own words. A new language is one more line. */
@customElement('mk-language')
export class LanguagePage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .dot {
                flex: none;
                width: 20px;
                height: 20px;
                border: 2px solid var(--muted);
                border-radius: 50%;
            }
            [aria-checked='true'] .dot {
                border: 6px solid var(--accent);
            }
        `,
    ];

    back(): void {
        this.tell('mk-close');
    }

    private row(choice: Locale | null, name: string, chosen: Locale | null) {
        return html`<button
            class="item"
            role="radio"
            id="language-${choice ?? 'phone'}"
            data-testid="language-${choice ?? 'phone'}"
            lang=${choice ?? nothing}
            aria-checked=${choice === chosen ? 'true' : 'false'}
            @click=${() => chooseLocale(choice)}
        >
            <span class="dot"></span>
            <span class="main">${name}</span>
        </button>`;
    }

    render() {
        const chosen = savedLocale();
        return html`
            <header>
                <button
                    class="round"
                    id="language-back"
                    data-testid="language-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t('settings.language')}</h1>
            </header>
            <div class="body">
                <div class="list" role="radiogroup" aria-label=${t('settings.language')}>
                    ${this.row(null, t('settings.same_language'), chosen)}
                    ${LOCALES.map((l) => this.row(l, LOCALE_NAMES[l], chosen))}
                </div>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-settings': SettingsPage;
        'mk-language': LanguagePage;
    }
}
