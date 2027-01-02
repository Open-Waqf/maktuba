import {css, html, nothing} from 'lit';
import {customElement, property, query} from 'lit/decorators.js';
import {dayFull, dayText} from '../lib/day';
import {getLocale, type MessageKey, t} from '../lib/i18n';
import {formatMoney} from '../lib/money/amount';
import {exportLine, PART_TITLE} from '../lib/page';
import {
    dialable,
    GROUPS,
    type Group,
    namesakes,
    PARTS,
    type Part,
    type Person,
    type RecordView,
    type Row,
    rowsOf,
    settledOf,
} from '../lib/record';
import {isolate, moneyText, unreadSentence} from '../lib/sentences';
import {type CopyState, dial} from './native';
import type {Health, KeyStatus} from './record-store';
import {
    type Add,
    copyWhen,
    downIcon,
    forwardIcon,
    gearIcon,
    LocalizedElement,
    phoneIcon,
    plusIcon,
    type Saved,
    savedLine,
    screenStyles,
} from './ui';

// Written out in full so the translation check sees every key in use.
const TITLE: Record<Group, MessageKey> = {
    iOwe: 'group.iOwe',
    iKeep: 'group.iKeep',
    owedToMe: 'group.owedToMe',
    keptForMe: 'group.keptForMe',
};
const AUNT = {minor: 2_000_000, currency: 'MAD', decimals: 2};

/** Who owes what. A name opens the person, "+" starts an entry with them. */
@customElement('mk-home')
export class HomePage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .totals {
                min-height: 44px;
                padding: 0 14px;
                border: 1px solid var(--line);
                border-radius: var(--round-l);
                background: var(--card);
                color: var(--accent);
                font-size: var(--size-s);
                font-weight: 700;
            }
            .group {
                display: flex;
                align-items: center;
                min-height: 44px;
                margin-top: 4px;
            }
            .group h2 {
                margin: 0;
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
            /* The buttons go to a second line before they leave the screen. */
            header {
                flex-wrap: wrap;
            }
            .open {
                flex: 1;
                min-width: 0;
                min-height: 52px;
                display: flex;
                align-items: center;
                gap: 10px;
                margin: -10px 0;
                margin-inline-start: -12px;
                padding: 10px 0;
                padding-inline-start: 12px;
                border: 0;
                border-radius: var(--round-m);
                background: none;
                text-align: start;
            }
            .open:focus-visible {
                outline-offset: -3px;
            }
            .export {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                width: 100%;
                min-height: 44px;
                padding: 8px 11px;
                border: 0;
                border-radius: var(--round-m);
                background: var(--warn-bg);
                color: var(--warn);
                font-size: var(--size-s);
                text-align: start;
            }
            .export + .export,
            .copy + .export {
                margin-top: 8px;
            }
            .tabs {
                display: flex;
                margin: 0 0 12px;
                overflow: hidden;
                border: 1.5px solid var(--accent);
                border-radius: var(--round-m);
            }
            .tabs button {
                flex: 1;
                min-height: 44px;
                padding: 8px 4px;
                border: 0;
                background: none;
                color: var(--accent);
                font-size: var(--size-s);
                font-weight: 600;
            }
            .tabs button[aria-selected='true'] {
                background: var(--accent);
                color: var(--on-accent);
            }
            .intro h2 {
                margin: 10px 0 8px;
                font-size: var(--size-xl);
                line-height: 1.25;
            }
            .intro p {
                margin: 0 0 10px;
            }
            .scholar {
                margin: 8px 4px 0;
                color: var(--muted);
                font-size: var(--size-s);
            }
            a.round {
                color: var(--accent);
            }
            .more {
                color: var(--accent);
                font-weight: 600;
            }
            .pdf {
                margin-top: 16px;
                border: 1px solid var(--line);
                border-radius: var(--round-m);
                background: var(--card);
            }
            .open:disabled {
                color: inherit;
                opacity: 1;
            }
            .have {
                width: 100%;
                margin-top: 4px;
                text-decoration: underline;
            }
            .export u {
                font-weight: 700;
            }
            .copy {
                margin: 0 0 8px;
                padding: 10px 12px;
                border-radius: var(--round-m);
                background: var(--danger-bg);
                color: var(--danger);
                font-size: var(--size-s);
            }
            .copy.note {
                background: var(--soft);
                color: var(--text);
            }
            .copy p {
                margin: 0 0 8px;
            }
            .copy .two {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 8px;
            }
            .copy .btn {
                min-height: 44px;
                padding: 8px 10px;
                border-color: currentColor;
                color: inherit;
            }
            .gear {
                position: relative;
            }
            .gear .mark {
                position: absolute;
                top: -3px;
                inset-inline-end: -3px;
                display: grid;
                place-items: center;
                width: 20px;
                height: 20px;
                border-radius: 50%;
                background: var(--danger);
                color: var(--bg);
                font-size: var(--size-xs);
                font-weight: 800;
            }
            .unread {
                margin: 0 0 10px;
            }
            .stopped {
                display: grid;
                align-content: center;
                min-height: 100%;
            }
            .fold {
                display: flex;
                align-items: center;
                justify-content: space-between;
                width: 100%;
                min-height: 48px;
                margin-top: 14px;
                padding: 0;
                border: 0;
                background: none;
                color: var(--muted);
                font-weight: 600;
                text-align: start;
            }
            .fold[aria-expanded='true'] .svg {
                transform: scaleY(-1);
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) health: Health = {problem: null, unread: 0};
    @property({attribute: false}) keyStatus: KeyStatus = {made: false, checked: null, secure: true};
    @property({attribute: false}) saved: Saved = null;
    /** The copy outside the phone. Null where there is none to speak of (a browser). */
    @property({attribute: false}) copy: CopyState | null = null;
    /** A copy is being tried. */
    @property({type: Boolean}) copying = false;
    /** Nothing is written here, so a record can be brought back from a copy. */
    @property({type: Boolean}) canRestore = false;
    /** The day of the copy that was just brought back, until the owner has read it. */
    @property({attribute: false}) restored: string | null = null;
    /** Another phone continues this record: the day up to which this one shows it. */
    @property({attribute: false}) readOnly: string | null = null;
    /** Which half of the record is shown. Kept above, so it survives a visit to a note. */
    @property() tab: 'debts' | 'family' = 'debts';
    /** The list of settled people is unfolded. Kept above, so it survives a visit to a person. */
    @property({type: Boolean}) unfolded = false;
    @query('dialog') private sheet!: HTMLDialogElement;

    /** Back closes the explanation first. */
    back(): boolean {
        if (!this.sheet?.open) return false;
        this.sheet.close();
        return true;
    }

    /** One short line under a name: which of two namesakes, or doubtful, or the day. */
    private under(list: string, person: Person, date: string) {
        if (person.about && namesakes(this.record.people.values()).has(person.id))
            return html`<bdi>${person.about}</bdi>`;
        if (person.doubtful && list === 'owedToMe') return t('doubtful.title');
        return dayText(date, getLocale());
    }

    private row(name: string, {person, balances, date}: Row) {
        return html`<li>
            <div class="item" data-testid="row-${name}">
                <button class="open wraps" data-testid="open" @click=${() => this.tell('mk-open', person)}>
                    <span class="main">
                        <bdi>${person.name}</bdi>
                        <small>${this.under(name, person, date)}</small>
                    </span>
                    <span>${balances.map((b) => html`<span class="amount">${formatMoney(b)}</span>`)}</span>
                </button>
                <button
                    class="round add"
                    data-testid="add-with"
                    aria-label=${t('home.add_with', {name: isolate(person.name)})}
                    @click=${() => this.tell<Add>('mk-add', {person})}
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

    /** A plain row at the end: paper to make when wanted, not a warning. */
    private exportLine() {
        const text = exportLine(this.record);
        if (!text) return nothing;
        return html`<section data-testid="on-paper">
            <div class="group"><h2 class="label">${t('export.heading')}</h2></div>
            <ul class="list">
                <li>
                    <button class="item" id="open-export" data-testid="open-export" @click=${() => this.tell('mk-export')}>
                        <span class="main"><strong>${t('export.title')}</strong><small>${text}</small></span>
                        <span class="flip">${forwardIcon}</span>
                    </button>
                </li>
            </ul>
        </section>`;
    }

    /** Said once after a record was brought back, and always on a phone the record has left. */
    private restoreLines() {
        const day = (d: string) => dayFull(d, getLocale(), 'long');
        if (this.readOnly)
            return html`<div class="copy" role="alert" id="read-only" data-testid="read-only">
                <p>${t('restore.old', {day: day(this.readOnly)})}</p>
            </div>`;
        if (!this.restored) return nothing;
        return html`<div class="copy note" role="status" id="restore-done" data-testid="restore-done">
            <p>${t('restore.back', {day: day(this.restored)})}</p>
            <button class="btn ghost" id="restore-ok" data-testid="restore-ok" @click=${() => this.tell('mk-restored-ok')}>
                ${t('copy.ok')}
            </button>
        </div>`;
    }

    /** What the owner must know about the copy outside the phone. Nothing when it is written as it should. */
    private copyLines() {
        const {copy} = this;
        if (!copy || this.readOnly) return nothing;
        const note = copy.note
            ? html`<div class="copy note" role="status" id="copy-other" data-testid="copy-other">
                  <p>${t('copy.other')}</p>
                  <button class="btn ghost" id="copy-ok" data-testid="copy-ok" @click=${() => this.tell('mk-copy-noted')}>
                      ${t('copy.ok')}
                  </button>
              </div>`
            : nothing;
        if (!copy.folder)
            return html`<button class="export" id="copy-none" data-testid="copy-none" @click=${() => this.tell('mk-folder')}>
                <span>${t('copy.none')} <u>${t('copy.choose')}</u></span>
                <span class="flip">${forwardIcon}</span>
            </button>`;
        if (!copy.problem) return note;
        const gone = copy.problem === 'gone';
        return html`<div class="copy" role="alert" id="copy-problem" data-testid="copy-problem">
                <p>
                    ${t(gone ? 'copy.gone' : 'copy.failed')}
                    ${copy.last ? t('copy.last', {when: copyWhen(copy) ?? ''}) : nothing}
                </p>
                <div class="two">
                    ${
                        gone
                            ? html`<button
                                  class="btn ghost"
                                  id="copy-choose"
                                  data-testid="copy-choose"
                                  @click=${() => this.tell('mk-folder')}
                              >
                                  ${t('copy.choose')}
                              </button>`
                            : html`<button
                                  class="btn ghost"
                                  id="copy-retry"
                                  data-testid="copy-retry"
                                  ?disabled=${this.copying}
                                  @click=${() => this.tell('mk-copy-retry')}
                              >
                                  ${t('copy.retry')}
                              </button>`
                    }
                    <button class="btn ghost" id="copy-send" data-testid="copy-send" @click=${() => this.tell('mk-copy-send')}>
                        ${t('copy.send')}
                    </button>
                </div>
            </div>
            ${note}`;
    }

    /** Until the owner has proved to hold the printed key. */
    private keyLine() {
        const {made, checked} = this.keyStatus;
        if (!made || checked) return nothing;
        return html`<button class="export" id="check-key" data-testid="check-key" @click=${() => this.tell('mk-key')}>
            <span>${t('key.unchecked')}</span>
            <span class="flip">${forwardIcon}</span>
        </button>`;
    }

    /** The way to the settings. A red mark when the phone has no screen lock: the reason is said there. */
    private gear() {
        const {secure} = this.keyStatus;
        return html`<button
            class="round gear"
            id="open-settings"
            data-testid="open-settings"
            aria-label=${secure ? t('settings.title') : `${t('settings.title')}. ${t('key.nolock')}`}
            @click=${() => this.tell('mk-settings')}
        >
            ${gearIcon}
            ${secure ? nothing : html`<span class="mark" data-testid="no-lock-mark" aria-hidden="true">!</span>`}
        </button>`;
    }

    private settled() {
        const rows = settledOf(this.record);
        if (!rows.length) return nothing;
        return html`<section data-testid="settled">
            <button
                class="fold"
                id="fold"
                data-testid="fold"
                aria-expanded=${this.unfolded}
                @click=${() => this.tell('mk-fold')}
            >
                ${t('home.settled', {count: rows.length})} ${downIcon}
            </button>
            ${
                this.unfolded
                    ? html`<ul class="list">
                          ${rows.map((r) => this.row('settled', r))}
                      </ul>`
                    : nothing
            }
        </section>`;
    }

    private tabs() {
        const one = (tab: 'debts' | 'family') =>
            html`<button
                role="tab"
                id="tab-${tab}"
                data-testid="tab-${tab}"
                aria-selected=${this.tab === tab ? 'true' : 'false'}
                @click=${() => this.tell('mk-tab', tab)}
            >
                ${t(tab === 'debts' ? 'tab.debts' : 'tab.family')}
            </button>`;
        return html`<div class="tabs" role="tablist">${one('debts')} ${one('family')}</div>`;
    }

    /** What the family must find: four parts, each with its lines and one line to add. */
    private family() {
        const {family, forFamily} = this.record;
        const canWrite = !this.readOnly;
        const part = (p: Part) => {
            const notes = family[p];
            if (!notes.length && !canWrite) return nothing;
            const add = canWrite
                ? html`<li>
                      <button
                          class="item more"
                          id="add-${p}"
                          data-testid="add-${p}"
                          @click=${() => this.tell('mk-note', {part: p, old: null})}
                      >
                          + ${forFamily ? t(p === 'call' ? 'family.add_person' : 'family.add_note') : t(PART_TITLE[p])}
                      </button>
                  </li>`
                : nothing;
            const rows = notes.map((n) => {
                const number = p === 'call' ? dialable(n.phone) : '';
                const phone = p === 'call' ? n.phone : '';
                return html`<li>
                    <div class="item" data-testid="note-${p}">
                        <button
                            class="open"
                            data-testid="open-note"
                            ?disabled=${!canWrite}
                            @click=${() => this.tell('mk-note', {part: p, old: n})}
                        >
                            <span class="main">
                                <bdi>${n.title}</bdi>
                                ${
                                    n.text || phone
                                        ? html`<small>
                                              ${n.text ? html`<bdi>${n.text}</bdi>` : nothing} ${n.text && phone ? '·' : nothing}
                                              ${phone ? html`<bdi dir="ltr">${phone}</bdi>` : nothing}
                                          </small>`
                                        : nothing
                                }
                            </span>
                        </button>
                        ${
                            number
                                ? html`<a
                                      class="round"
                                      data-testid="call-note"
                                      href="tel:${number}"
                                      aria-label=${t('about.call')}
                                      @click=${(e: Event) => dial(e, number)}
                                  >
                                      ${phoneIcon}
                                  </a>`
                                : nothing
                        }
                    </div>
                </li>`;
            });
            if (!forFamily) return add;
            return html`<section id="part-${p}" data-testid="part-${p}">
                <div class="group"><h2 class="label">${t(PART_TITLE[p])}</h2></div>
                <ul class="list">
                    ${rows} ${add}
                </ul>
                ${p === 'dues' && notes.length ? html`<p class="scholar">${t('family.scholar')}</p>` : nothing}
            </section>`;
        };
        if (!forFamily)
            return html`<div class="intro">
                <h2 id="family-title" data-testid="family-title">${t('family.title')}</h2>
                <p>${t('family.intro')}</p>
                <p class="scholar">${t('family.part_of')}</p>
                <ul class="list">
                    ${PARTS.map(part)}
                </ul>
            </div>`;
        return html`${PARTS.map(part)}
            <button class="item pdf" id="family-pdf" data-testid="family-pdf" @click=${() => this.tell('mk-export')}>
                <span class="main">
                    ${t('family.pdf')}
                    <small>${t('family.pdf_what')}</small>
                </span>
                <span class="flip">${forwardIcon}</span>
            </button>`;
    }

    /** The record cannot be shown: say why, and offer nothing that would write. */
    private stopped(problem: 'unreadable' | 'newer') {
        return html`
            <header><h1>${t('app.name')}</h1></header>
            <div class="body">
                <div class="stopped">
                    <p class="problem" role="alert" id="record-problem" data-testid="record-problem">
                        ${t(problem === 'newer' ? 'record.newer' : 'record.unreadable')}
                    </p>
                </div>
            </div>
        `;
    }

    render() {
        const {problem, unread} = this.health;
        if (problem) return this.stopped(problem);
        const empty = this.record.entries.length === 0 && !unread;
        return html`
            <header>
                <h1>${t('app.name')}</h1>
                ${
                    this.record.ledger.balances.length
                        ? html`<button
                              class="totals"
                              id="open-totals"
                              data-testid="open-totals"
                              @click=${() => this.tell('mk-totals')}
                          >
                              ${t('totals.title')}
                          </button>`
                        : nothing
                }
                ${this.gear()}
            </header>
            <div class="body">
                ${this.tabs()}
                ${
                    this.tab === 'family'
                        ? html`${this.restoreLines()} ${this.copyLines()} ${this.family()}`
                        : empty
                          ? html`<div class="empty">
                              <div>
                                  <h2 id="home-empty" data-testid="home-empty">${t('home.empty_title')}</h2>
                                  <p>${t('home.empty_hint')}</p>
                              </div>
                          </div>`
                          : html`${
                                unread
                                    ? html`<p class="problem unread" role="alert" id="record-unread" data-testid="record-unread">
                                        ${unreadSentence(unread)}
                                    </p>`
                                    : nothing
                            }
                          ${this.restoreLines()} ${this.copyLines()} ${this.keyLine()} ${GROUPS.map((g) => this.group(g))} ${this.settled()} ${this.exportLine()}`
                }
            </div>
            ${savedLine(this.saved, (entry) => this.tell('mk-correct', entry))}
            ${
                this.readOnly || this.tab === 'family'
                    ? nothing
                    : html`<div class="foot">
                          <button class="btn" id="add" data-testid="add" @click=${() => this.tell<Add>('mk-add', {})}>
                              + ${t(empty ? 'home.first' : 'home.add')}
                          </button>
                          ${
                              empty && this.canRestore
                                  ? html`<button
                                        class="quiet have"
                                        id="restore-have"
                                        data-testid="restore-have"
                                        @click=${() => this.tell('mk-restore')}
                                    >
                                        ${t('restore.have')}
                                    </button>`
                                  : nothing
                          }
                      </div>`
            }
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
