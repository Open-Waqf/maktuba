import {css, html, nothing} from 'lit';
import {customElement, property, state} from 'lit/decorators.js';
import {type MessageKey, t} from '../lib/i18n';
import {PART_TITLE} from '../lib/page';
import {holdsSecret, type Note, type Part, type Person, type RecordView} from '../lib/record';
import {cleanName, fold, NAME_MAX} from '../lib/search';
import {backIcon, LocalizedElement, screenStyles} from './ui';

const PHONE_MAX = 40;
const TEXT_MAX = 500;
type Field = 'title' | 'text' | 'phone';

/** One line of what the family must find: a person to call, or a note with a title and details. */
@customElement('mk-note')
export class NotePage extends LocalizedElement {
    static styles = [
        screenStyles,
        css`
            .known {
                display: grid;
                gap: 6px;
                margin: 0 0 12px;
            }
            .known button {
                min-height: 44px;
                padding: 8px 12px;
                border: 1px solid var(--line);
                border-radius: var(--round-m);
                background: var(--card);
                text-align: start;
            }
            .hint {
                color: var(--muted);
                font-size: var(--size-s);
            }
            .remove {
                width: 100%;
                margin-top: 8px;
                color: var(--danger);
                text-decoration: underline;
            }
        `,
    ];

    @property({attribute: false}) record!: RecordView;
    @property() kind: Part = 'papers';
    /** The note being changed. Null for a new one. */
    @property({attribute: false}) old: Note | null = null;
    @property({type: Boolean}) failed = false;
    @state() private typed: Partial<Record<Field, string>> = {};
    /** "Remove" was tapped once: the next tap removes. */
    @state() private sure = false;
    private readonly id_ = crypto.randomUUID();

    back(): void {
        this.tell('mk-close');
    }

    private value(field: Field): string {
        return this.typed[field] ?? this.old?.[field] ?? '';
    }

    private set(field: Field) {
        return (e: Event) => {
            this.typed = {...this.typed, [field]: (e.target as HTMLInputElement | HTMLTextAreaElement).value};
            this.sure = false;
        };
    }

    /** The note as it would be written. Null while it has no title. */
    private note(): Note | null {
        const title = cleanName(this.value('title'));
        if (!title) return null;
        const text = this.value('text').trim().slice(0, TEXT_MAX);
        const phone = this.kind === 'call' ? this.value('phone').trim() : '';
        return {
            type: 'note',
            id: this.old?.id ?? this.id_,
            part: this.kind,
            title,
            ...(text ? {text} : {}),
            ...(phone ? {phone} : {}),
        };
    }

    /** A full card or account number must not be written where the money is. */
    private get secret(): boolean {
        return this.kind === 'money' && holdsSecret(`${this.value('title')} ${this.value('text')}`);
    }

    /** People of the record whose name starts like what is typed, for a person to call. */
    private known(): Person[] {
        const typed = fold(this.value('title'));
        if (this.kind !== 'call' || this.old || typed.length < 2) return [];
        return [...this.record.people.values()]
            .filter((p) => fold(p.name).includes(typed) && fold(p.name) !== typed)
            .slice(0, 3);
    }

    private save() {
        const note = this.note();
        if (note && !this.secret) this.tell('mk-save', [note]);
    }

    private takeOff() {
        if (!this.sure) {
            this.sure = true;
            return;
        }
        if (this.old) this.tell('mk-save', [{...this.old, gone: true}]);
    }

    private field(field: Field, label: MessageKey, tall = false) {
        const value = this.value(field);
        const common = {id: field, testid: field};
        return html`<div class="field">
            <label class="name" for=${common.id}>${t(label)}</label>
            ${
                tall
                    ? html`<textarea
                          class="input"
                          id=${common.id}
                          data-testid=${common.testid}
                          rows="4"
                          dir=${value ? 'auto' : nothing}
                          maxlength=${TEXT_MAX}
                          .value=${value}
                          @input=${this.set(field)}
                      ></textarea>`
                    : html`<input
                          class="input ${field === 'phone' ? 'phone' : ''}"
                          id=${common.id}
                          data-testid=${common.testid}
                          type=${field === 'phone' ? 'tel' : 'text'}
                          dir=${value ? (field === 'phone' ? 'ltr' : 'auto') : nothing}
                          autocomplete="off"
                          maxlength=${field === 'phone' ? PHONE_MAX : NAME_MAX}
                          .value=${value}
                          @input=${this.set(field)}
                      />`
            }
        </div>`;
    }

    render() {
        const call = this.kind === 'call';
        const known = this.known();
        return html`
            <header>
                <button
                    class="round"
                    id="note-back"
                    data-testid="note-back"
                    aria-label=${t('nav.back')}
                    @click=${() => this.back()}
                >
                    <span class="flip">${backIcon}</span>
                </button>
                <h1>${t(PART_TITLE[this.kind])}</h1>
            </header>
            <div class="body">
                ${this.field('title', call ? 'who.search' : 'note.title')}
                ${
                    known.length
                        ? html`<div class="known" data-testid="known">
                              ${known.map(
                                  (p) =>
                                      html`<button
                                          data-testid="known-person"
                                          @click=${() => {
                                              this.typed = {
                                                  title: p.name,
                                                  text: p.about ?? '',
                                                  phone: p.phone ?? '',
                                              };
                                          }}
                                      >
                                          <bdi>${p.name}</bdi>
                                      </button>`,
                              )}
                          </div>`
                        : nothing
                }
                ${this.field('text', call ? 'about.line' : 'note.details', !call)}
                ${call ? this.field('phone', 'about.phone') : nothing}
                ${call && !this.old ? html`<p class="hint">${t('note.known')}</p>` : nothing}
                ${
                    this.secret
                        ? html`<p class="problem" role="alert" id="note-secret" data-testid="note-secret">
                              ${t('note.secret')}
                          </p>`
                        : nothing
                }
                ${
                    this.failed
                        ? html`<p class="problem" role="alert" data-testid="failed">${t('notes.failed')}</p>`
                        : nothing
                }
                ${
                    this.old
                        ? html`<button class="quiet remove" id="note-remove" data-testid="note-remove" @click=${() => this.takeOff()}>
                              ${t(this.sure ? 'note.remove_sure' : 'note.remove')}
                          </button>`
                        : nothing
                }
            </div>
            <div class="foot">
                <button
                    class="btn"
                    id="note-save"
                    data-testid="note-save"
                    ?disabled=${!this.note() || this.secret}
                    @click=${() => this.save()}
                >
                    ${t('entry.save')}
                </button>
            </div>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-note': NotePage;
    }
}
