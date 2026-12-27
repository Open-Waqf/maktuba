import {html, nothing} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {t} from '../lib/i18n';
import {namesakes, type Person, type RecordView} from '../lib/record';
import {cleanName, NAME_MAX} from '../lib/search';
import {closeIcon, LocalizedElement, screenStyles} from './ui';

const TEXT_MAX = 500;
const PHONE_MAX = 40;
type Field = 'name' | 'about' | 'phone' | 'text' | 'by';

/** What is noted about a person: who they are, or what was agreed. Sends "mk-person-save". */
@customElement('mk-person-form')
export class PersonForm extends LocalizedElement {
    static styles = screenStyles;

    @property({attribute: false}) record!: RecordView;
    @property({attribute: false}) person!: Person;
    @property() topic: 'about' | 'agreed' = 'about';
    /** Saving failed: say so, and keep everything typed. */
    @property({type: Boolean}) failed = false;
    @state() private typed: Record<Field, string> = {name: '', about: '', phone: '', text: '', by: ''};
    @query('dialog') private sheet!: HTMLDialogElement;
    @query('textarea') private text!: HTMLTextAreaElement | null;

    connectedCallback(): void {
        super.connectedCallback();
        const {name, about = '', phone = '', agreed} = this.person;
        this.typed = {name, about, phone, text: agreed?.text ?? '', by: agreed?.by ?? ''};
    }

    firstUpdated(): void {
        // A filled form is read first, without the keyboard over it.
        if (this.topic === 'agreed' && !this.person.agreed) this.text?.focus();
    }

    /** The person as it would be saved. What was emptied is left out. */
    private get edited(): Person {
        const {doubtful} = this.person;
        const name = cleanName(this.typed.name);
        const about = cleanName(this.typed.about);
        const phone = this.typed.phone.trim();
        const text = this.typed.text.trim();
        const {by} = this.typed;
        return {
            type: 'person',
            id: this.person.id,
            name,
            ...(about && {about}),
            ...(phone && {phone}),
            ...((text || by) && {agreed: {...(text && {text}), ...(by && {by})}}),
            ...(doubtful && {doubtful}),
        };
    }

    private get changed(): boolean {
        const {name, about, phone, agreed} = this.person;
        const now = this.edited;
        return (
            now.name !== name ||
            now.about !== about ||
            now.phone !== phone ||
            now.agreed?.text !== agreed?.text ||
            now.agreed?.by !== agreed?.by
        );
    }

    /** Back or close. Asks before losing what was typed. */
    back(): void {
        if (this.sheet.open) this.sheet.close();
        else if (this.changed) this.sheet.showModal();
        else this.tell('mk-close');
    }

    private set(field: Field) {
        return (e: Event) => {
            this.typed = {...this.typed, [field]: (e.target as HTMLInputElement | HTMLTextAreaElement).value};
        };
    }

    private about() {
        const {typed, edited} = this;
        const others = [...this.record.people.values()].filter((p) => p.id !== edited.id);
        const same = edited.name && namesakes([...others, edited]).has(edited.id);
        return html`
            <div class="field">
                <label class="name" for="name">${t('who.search')}</label>
                <input
                    class="input"
                    id="name"
                    data-testid="name"
                    dir=${typed.name ? 'auto' : nothing}
                    autocomplete="off"
                    autocapitalize="words"
                    maxlength=${NAME_MAX}
                    .value=${typed.name}
                    @input=${this.set('name')}
                />
            </div>
            ${same ? html`<p class="problem" role="status" data-testid="same-name">${t('about.same')}</p>` : nothing}
            <div class="field">
                <label class="name" for="about">${t('about.line')}</label>
                <input
                    class="input"
                    id="about"
                    data-testid="about"
                    dir=${typed.about ? 'auto' : nothing}
                    autocomplete="off"
                    maxlength=${NAME_MAX}
                    .value=${typed.about}
                    @input=${this.set('about')}
                />
            </div>
            <div class="field">
                <label class="name" for="phone">${t('about.phone')}</label>
                <input
                    class="input phone"
                    id="phone"
                    data-testid="phone"
                    type="tel"
                    dir=${typed.phone ? 'ltr' : nothing}
                    autocomplete="off"
                    maxlength=${PHONE_MAX}
                    .value=${typed.phone}
                    @input=${this.set('phone')}
                />
            </div>
        `;
    }

    private agreed() {
        const {typed} = this;
        return html`
            <div class="field">
                <label class="name" for="text">${t('agreed.text')}</label>
                <textarea
                    class="input"
                    id="text"
                    data-testid="text"
                    rows="3"
                    dir=${typed.text ? 'auto' : nothing}
                    maxlength=${TEXT_MAX}
                    .value=${typed.text}
                    @input=${this.set('text')}
                ></textarea>
            </div>
            <div class="field">
                <label class="name" for="by">${t('agreed.by')}</label>
                <input
                    class="input"
                    id="by"
                    data-testid="by"
                    type="date"
                    max="9999-12-31"
                    .value=${typed.by}
                    @input=${this.set('by')}
                />
            </div>
            <p class="hint">${t('agreed.hint')}</p>
        `;
    }

    render() {
        const about = this.topic === 'about';
        const ready = this.changed && this.edited.name;
        return html`
            <header>
                <button
                    class="round"
                    id="form-close"
                    data-testid="form-close"
                    aria-label=${t('nav.close')}
                    @click=${() => this.back()}
                >
                    ${closeIcon}
                </button>
                <h1>${t(about ? 'about.title' : 'agreed.title')}</h1>
            </header>
            <div class="body">${about ? this.about() : this.agreed()}</div>
            <div class="foot">
                ${this.failed ? html`<p class="problem" role="alert" data-testid="failed">${t('notes.failed')}</p>` : nothing}
                <button
                    class="btn"
                    id="form-save"
                    data-testid="form-save"
                    ?disabled=${!ready}
                    @click=${() => this.tell<Person>('mk-person-save', this.edited)}
                >
                    ${t('entry.save')}
                </button>
            </div>
            <dialog aria-labelledby="discard-title" data-testid="discard-sheet">
                <h2 id="discard-title">${t('notes.discard')}</h2>
                <button class="btn" id="keep-writing" data-testid="keep-writing" @click=${() => this.sheet.close()}>
                    ${t('entry.keep_writing')}
                </button>
                <button class="btn ghost" id="discard" data-testid="discard" @click=${() => this.tell('mk-close')}>
                    ${t('entry.discard')}
                </button>
            </dialog>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-person-form': PersonForm;
    }
}
