// ui.ts: small pieces shared by the screens.
import {css, html, LitElement, nothing, svg, type TemplateResult} from 'lit';
import {ref} from 'lit/directives/ref.js';
import {clockText, dayText} from '../lib/day';
import {getLocale, t} from '../lib/i18n';
import {grouped, typedDigits} from '../lib/key';
import type {Movement} from '../lib/money/entry';
import type {Balance} from '../lib/money/ledger';
import type {Person} from '../lib/record';

/** A Lit element that redraws when the language changes. */
export class LocalizedElement extends LitElement {
    private onLocale = () => this.requestUpdate();

    connectedCallback(): void {
        super.connectedCallback();
        window.addEventListener('mk-locale', this.onLocale);
    }

    disconnectedCallback(): void {
        window.removeEventListener('mk-locale', this.onLocale);
        super.disconnectedCallback();
    }

    /** Sends an event to the screen above. */
    protected tell<T>(name: string, detail?: T): void {
        this.dispatchEvent(new CustomEvent<T>(name, {detail, bubbles: true, composed: true}));
    }
}

/** The first letter of a name, for the round badge. */
export const initial = (name: string): string => ([...name][0] ?? '').toUpperCase();

const icon = (paths: TemplateResult) =>
    html`<svg class="svg" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;
export const closeIcon = icon(svg`<path d="M6 6l12 12M18 6L6 18" />`);
export const plusIcon = icon(svg`<path d="M12 5v14M5 12h14" />`);
export const downIcon = icon(svg`<path d="M7 10l5 5 5-5" />`);
export const backIcon = icon(svg`<path d="M15 5l-7 7 7 7" />`);
export const forwardIcon = icon(svg`<path d="M9 5l7 7-7 7" />`);
export const phoneIcon = icon(
    svg`<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />`,
);
export const gearIcon = icon(
    svg`<path d="M10.5 4.5L10.9 2.1L13.1 2.1L13.5 4.5L16.2 5.7L18.3 4.2L19.8 5.7L18.3 7.8L19.5 10.5L21.9 10.9L21.9 13.1L19.5 13.5L18.3 16.2L19.8 18.3L18.3 19.8L16.2 18.3L13.5 19.5L13.1 21.9L10.9 21.9L10.5 19.5L7.8 18.3L5.7 19.8L4.2 18.3L5.7 16.2L4.5 13.5L2.1 13.1L2.1 10.9L4.5 10.5L5.7 7.8L4.2 5.7L5.7 4.2L7.8 5.7z" /><circle cx="12" cy="12" r="3" />`,
);
export const checkIcon = icon(svg`<path d="M5 12.5l4.5 4.5L19 7.5" />`);

/** Sent with "mk-add": the person when already known, and the balance to pay in full or the entry to write again. */
export interface Add {
    readonly person?: Person;
    readonly full?: Balance;
    readonly like?: Movement;
}

/** What the last tap on Save did. The entry is the one that "Correct" opens; a forgiven debt has none. */
export type Saved = {readonly entry: Movement} | {readonly brought: number} | 'forgiven' | 'cancelled' | null;

/** The short line after a save. */
export const savedLine = (saved: Saved, correct: (entry: Movement) => void) =>
    saved
        ? html`<div class="saved" role="status" id="saved" data-testid="saved">
              <span>
                  ${
                      typeof saved === 'object' && 'brought' in saved
                          ? t('import.done', {count: saved.brought})
                          : t(saved === 'cancelled' ? 'home.cancelled' : 'home.saved')
                  }
              </span>
              ${
                  typeof saved === 'string' || 'brought' in saved
                      ? nothing
                      : html`<button id="saved-correct" data-testid="saved-correct" @click=${() => correct(saved.entry)}>
                            ${t('home.correct')}
                        </button>`
              }
          </div>`
        : nothing;

/** The question before cancelling an entry. The page opens it with `showModal`. */
export const cancelSheet = (ask: {after: string; now: string; keep: () => void; yes: () => void}) =>
    html`<dialog id="cancel-sheet" aria-labelledby="cancel-title" data-testid="cancel-sheet">
        <h2 id="cancel-title">${t('cancel.title')}</h2>
        <p>${t('cancel.stays')}</p>
        <div class="after" data-testid="cancel-after">
            <span>${t('cancel.after', {what: ask.after})}</span>
            <small>${t('entry.now', {what: ask.now})}</small>
        </div>
        <button class="btn" id="cancel-keep" data-testid="cancel-keep" @click=${ask.keep}>${t('cancel.keep')}</button>
        <button class="btn ghost" id="cancel-yes" data-testid="cancel-yes" @click=${ask.yes}>
            ${t('cancel.yes')}
        </button>
    </dialog>`;

/** The field for an amount, with its currency. */
export const moneyStyles = css`
    .money {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        border: 1.5px solid var(--field-line);
        border-radius: var(--round-m);
        background: var(--card);
    }
    .money:focus-within {
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--soft);
    }
    .money input {
        flex: 1;
        min-width: 0;
        min-height: 44px;
        padding: 0;
        border: 0;
        outline: none;
        background: none;
        font-size: var(--size-xl);
        font-weight: 800;
        direction: ltr;
    }
    :host-context([dir='rtl']) .money input {
        text-align: right;
    }
    .money input::placeholder {
        color: var(--muted);
        opacity: 1;
    }
    .currency {
        flex: none;
        display: flex;
        align-items: center;
        gap: 2px;
        min-height: 44px;
        padding: 0 6px 0 10px;
        border: 0;
        border-radius: var(--round-s);
        background: var(--soft);
        color: var(--accent);
        font-size: var(--size-s);
        font-weight: 700;
    }
`;

/** Two or more choices side by side, or one per line with "up". */
export const segStyles = css`
    .seg {
        display: flex;
        overflow: hidden;
        border: 1.5px solid var(--field-line);
        border-radius: var(--round-m);
        background: var(--card);
    }
    .seg label {
        position: relative;
        flex: 1;
        display: grid;
    }
    /* The real radio covers its half, invisible, so every tap and every tool finds it. */
    .seg input {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        opacity: 0;
        cursor: pointer;
    }
    .seg span {
        display: grid;
        place-items: center;
        min-height: 46px;
        padding: 8px 6px;
        text-align: center;
        overflow-wrap: anywhere;
    }
    /* Halves, unless a word needs more room. Never a word cut in two. */
    .seg:not(.up) {
        flex-wrap: wrap;
    }
    .seg:not(.up) label {
        min-width: min-content;
    }
    .seg:not(.up) span {
        overflow-wrap: normal;
    }
    /* One choice per line, when each one is a sentence. */
    .seg.up {
        flex-direction: column;
    }
    .seg.up label + label {
        border-top: 1px solid var(--line);
    }
    .seg input:checked + span {
        background: var(--accent);
        color: var(--on-accent);
        font-weight: 700;
    }
`;

export const switchStyles = css`
    .switch {
        display: grid;
        place-items: center;
        width: 52px;
        height: 48px;
        margin-inline-start: auto;
        margin-inline-end: -5px;
        padding: 0;
        border: 0;
        background: none;
    }
    .switch span {
        width: 42px;
        height: 24px;
        padding: 3px;
        border-radius: 12px;
        background: var(--muted);
    }
    .switch span::before {
        content: '';
        display: block;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: var(--card);
    }
    .switch[aria-checked='true'] span {
        background: var(--accent);
    }
    .switch[aria-checked='true'] span::before {
        margin-inline-start: auto;
    }
`;

/** An on/off switch. Its name is the element with the id "<id>-name". */
export const switchButton = (id: string, on: boolean | undefined, change: () => void) =>
    html`<button
        class="switch"
        role="switch"
        id=${id}
        data-testid=${id}
        aria-labelledby="${id}-name"
        aria-checked=${on ? 'true' : 'false'}
        @click=${change}
    >
        <span></span>
    </button>`;

/** The parts every screen is made of, from the approved mockup. Nothing tappable is under 44 px. */
export const screenStyles = css`
    * {
        box-sizing: border-box;
    }
    /* "hidden" must beat any display rule. */
    [hidden] {
        /* biome-ignore lint/complexity/noImportantStyles: on purpose, see above */
        display: none !important;
    }
    :host {
        display: flex;
        flex-direction: column;
        height: 100%;
    }
    header {
        flex: none;
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 68px;
        padding: 12px 16px;
    }
    h1 {
        margin: 0;
        margin-inline-end: auto;
        font-size: var(--size-m);
        font-weight: 700;
    }
    .body {
        flex: 1;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: 4px 16px 16px;
    }
    .foot {
        flex: none;
        display: grid;
        gap: 8px;
        padding: 10px 16px 16px;
        border-top: 1px solid var(--line);
    }
    button,
    input,
    textarea {
        font: inherit;
        color: inherit;
    }
    button {
        cursor: pointer;
    }
    button:focus-visible,
    a:focus-visible,
    .seg input:focus-visible + span {
        outline: 2px solid var(--accent);
        outline-offset: 2px;
    }
    .svg {
        display: block;
        width: 20px;
        height: 20px;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
    }
    .round {
        flex: none;
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        padding: 0;
        border: 1px solid var(--line);
        border-radius: 50%;
        background: var(--card);
    }
    .round.add {
        color: var(--accent);
    }
    .btn {
        min-height: 48px;
        padding: 12px 14px;
        border: 0;
        border-radius: var(--round-m);
        background: var(--accent);
        color: var(--on-accent);
        font-weight: 600;
    }
    .btn.ghost {
        border: 1.5px solid var(--accent);
        background: transparent;
        color: var(--accent);
    }
    .btn[disabled] {
        opacity: 0.4;
        cursor: default;
    }
    .label {
        margin: 16px 0 6px;
        font-size: var(--size-xs);
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: var(--muted);
    }
    :host-context([dir='rtl']) .label {
        font-size: var(--size-s);
        letter-spacing: 0;
    }
    .list {
        margin: 0;
        padding: 0;
        list-style: none;
        overflow: hidden;
        border: 1px solid var(--line);
        border-radius: var(--round-m);
        background: var(--card);
    }
    .item {
        display: flex;
        align-items: center;
        gap: 10px;
        width: 100%;
        min-height: 52px;
        padding: 10px 12px;
        border: 0;
        border-bottom: 1px solid var(--line);
        background: none;
        text-align: start;
    }
    li:last-child > .item,
    .item:last-child:not(li > *) {
        border-bottom: 0;
    }
    .item .main {
        min-width: 0;
        margin-inline-end: auto;
        overflow-wrap: anywhere;
    }
    /* With a large system text, what follows goes under the name when the longest word does not fit
       beside it. Only a word wider than the whole row is cut. */
    .wraps {
        flex-wrap: wrap;
    }
    .wraps > .main {
        flex: 1 1 min-content;
        max-width: 100%;
        overflow-wrap: break-word;
    }
    .item small {
        display: block;
        font-size: var(--size-xs);
        color: var(--muted);
    }
    .what {
        flex: none;
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        padding: 0;
        border: 0;
        background: none;
        color: var(--muted);
    }
    .what span {
        display: grid;
        place-items: center;
        width: 22px;
        height: 22px;
        border: 1.5px solid currentColor;
        border-radius: 50%;
        font-size: var(--size-xs);
        font-weight: 800;
    }
    .problem {
        margin: 0 0 12px;
        padding: 10px 12px;
        border-radius: var(--round-m);
        background: var(--warn-bg);
        color: var(--warn);
        font-size: var(--size-s);
    }
    .good {
        margin: 0 0 12px;
        padding: 10px 12px;
        border-radius: var(--round-m);
        background: var(--soft);
        color: var(--accent);
        font-size: var(--size-s);
    }
    .quiet-text {
        color: var(--muted);
        font-size: var(--size-s);
    }
    .danger {
        margin: 0 0 12px;
        padding: 10px 12px;
        border-radius: var(--round-m);
        background: var(--danger-bg);
        color: var(--danger);
        font-size: var(--size-s);
        font-weight: 600;
    }
    /* The key: always 0-9, left to right, in groups of four. */
    .key {
        margin: 0;
        padding: 10px;
        border: 1.5px solid var(--line);
        border-radius: var(--round-m);
        background: var(--card);
        direction: ltr;
        unicode-bidi: isolate;
        font:
            700 1rem/1.9 ui-monospace,
            Menlo,
            Consolas,
            monospace;
        letter-spacing: 0.05em;
        text-align: center;
        white-space: pre-line;
    }
    textarea.key {
        display: block;
        width: 100%;
        min-height: 112px;
        padding: 12px;
        border-color: var(--field-line);
        resize: none;
        text-align: left;
    }
    textarea.key:focus {
        outline: none;
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--soft);
    }
    .after {
        margin-bottom: 12px;
        padding: 10px 12px;
        border-radius: var(--round-m);
        background: var(--soft);
        font-weight: 600;
        overflow-wrap: anywhere;
    }
    .after small {
        display: block;
        font-size: var(--size-xs);
        font-weight: 400;
        color: var(--muted);
    }
    .open {
        padding: 12px 14px;
        border: 1px solid var(--line);
        border-radius: var(--round-m);
        background: var(--card);
        font-weight: 700;
        overflow-wrap: anywhere;
    }
    .open p {
        margin: 0;
    }
    .open p + p {
        margin-top: 6px;
    }
    .quiet {
        min-height: 44px;
        padding: 0 14px;
        border: 0;
        background: none;
        color: var(--muted);
    }
    .badge {
        flex: none;
        display: grid;
        place-items: center;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: var(--soft);
        color: var(--accent);
        font-weight: 700;
    }
    .amount {
        display: block;
        direction: ltr;
        unicode-bidi: isolate;
        text-align: end;
        font-weight: 700;
        white-space: nowrap;
    }
    :host-context([dir='rtl']) .amount {
        text-align: start;
    }
    .saved {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        min-height: 48px;
        margin: 0 16px 10px;
        padding: 0 14px;
        border-radius: var(--round-m);
        background: var(--text);
        color: var(--bg);
        font-size: var(--size-s);
    }
    .saved button {
        min-width: 44px;
        min-height: 44px;
        padding: 0;
        border: 0;
        background: none;
        font-weight: 700;
        text-decoration: underline;
    }
    .saved button:focus-visible {
        outline-color: currentColor;
    }
    :host-context([dir='rtl']) .flip {
        transform: scaleX(-1);
    }
    .field {
        margin: 0 0 12px;
    }
    .name {
        display: block;
        margin-bottom: 4px;
        font-size: var(--size-s);
        font-weight: 600;
    }
    .input {
        display: block;
        width: 100%;
        min-height: 48px;
        padding: 12px;
        border: 1.5px solid var(--field-line);
        border-radius: var(--round-m);
        background: var(--card);
    }
    textarea.input {
        resize: none;
        min-height: 96px;
    }
    /* A phone number reads left to right, and starts where the page starts. */
    :host-context([dir='rtl']) .input.phone {
        text-align: right;
    }
    .hint {
        margin: 0;
        padding: 9px 11px;
        border: 1px dashed var(--field-line);
        border-radius: var(--round-m);
        font-size: var(--size-s);
        color: var(--muted);
    }
    .input::placeholder {
        color: var(--muted);
        opacity: 1;
    }
    /* A field you type in shows focus on its own border. Browsers count every tap on a text
       field as "focus-visible", so an outline there would draw a second box. */
    .input:focus {
        outline: none;
        border-color: var(--accent);
        box-shadow: 0 0 0 3px var(--soft);
    }
    .date {
        position: relative;
    }
    .date-hint {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 13.5px;
        display: none;
        align-items: center;
        color: var(--muted);
        pointer-events: none;
    }
    .date[data-empty]:not([data-typing]) .date-hint {
        display: flex;
    }
    .date[data-empty]:not([data-typing]) input::-webkit-datetime-edit {
        opacity: 0;
    }
    dialog {
        width: 100%;
        max-width: 560px;
        margin: auto auto 0;
        padding: 18px 18px calc(18px + var(--inset-bottom));
        border: 0;
        border-radius: var(--round-l) var(--round-l) 0 0;
        background: var(--card);
        color: var(--text);
    }
    dialog::backdrop {
        background: rgb(0 0 0 / 0.45);
    }
    dialog h2 {
        margin: 0 0 8px;
        font-size: var(--size-m);
    }
    dialog p {
        margin: 0 0 10px;
    }
    dialog .example {
        font-size: var(--size-s);
        color: var(--muted);
    }
    dialog .btn {
        width: 100%;
        margin-top: 8px;
    }
`;

/** The key in rows of four groups, as on the printed sheet. */
export const keyRows = (digits: string): string[] => grouped(digits).match(/(?:\d{1,4} ?){1,4}/g) ?? [];

/** Where the owner types the printed key. Any digits go in, Arabic ones too; the groups make themselves. */
export const keyField = (typed: string, change: (typed: string) => void) =>
    html`<label class="name" for="key-typed">${t('key.check_hint')}</label>
        <textarea
            class="key"
            id="key-typed"
            data-testid="key-typed"
            inputmode="numeric"
            autocomplete="off"
            spellcheck="false"
            .value=${typed}
            @input=${(e: Event) => {
                const field = e.target as HTMLTextAreaElement;
                // Only while typing at the end: a correction in the middle keeps its place.
                if (field.selectionStart === field.value.length)
                    field.value = grouped(typedDigits(field.value).slice(0, 40));
                change(field.value);
            }}
        ></textarea>`;

/**
 * On an Arabic phone the browser draws a date field right to left, also when the app is in English.
 * The hint takes the side of the field, or it would lie over the calendar icon.
 */
const sameSide = (field?: Element) => {
    // Lit calls this just before the field is on the page, where it has no style yet.
    if (field)
        queueMicrotask(() => {
            const box = field.parentElement;
            if (box) box.dir = getComputedStyle(field).direction;
        });
};

/**
 * A date field. When it is empty, the browser writes "dd/mm/yyyy" in it in the phone's language, and in
 * Arabic with the letters of each word in the wrong order («موي» for «يوم»). So the app hides those words
 * and says it itself. Someone who types the date with keys sees the browser's own parts while typing.
 */
export const dateField = (id: string, value: string, max: string, change: (value: string) => void) =>
    html`<div class="date" ?data-empty=${!value}>
        <input
            class="input"
            id=${id}
            data-testid=${id}
            type="date"
            ${ref(sameSide)}
            max=${max}
            .value=${value}
            @input=${(e: Event) => change((e.target as HTMLInputElement).value)}
            @keydown=${(e: KeyboardEvent) => {
                if (!['Tab', 'Enter', 'Escape'].includes(e.key))
                    (e.target as HTMLElement).parentElement?.toggleAttribute('data-typing', true);
            }}
            @blur=${(e: Event) => {
                const field = e.target as HTMLInputElement;
                // A date half typed is not a value yet: it stays in sight.
                if (!field.validity.badInput) field.parentElement?.removeAttribute('data-typing');
            }}
        />
        <span class="date-hint" id="${id}-hint" data-testid="${id}-hint" aria-hidden="true">${t('date.choose')}</span>
    </div>`;

/** "31 December, 14:05": when the last copy outside the phone was written. Null when there is none. */
export const copyWhen = (copy: {last: string | null; at: string | null}): string | null =>
    copy.last && copy.at
        ? t('copy.when', {day: dayText(copy.last, getLocale()), time: clockText(copy.at)})
        : null;
