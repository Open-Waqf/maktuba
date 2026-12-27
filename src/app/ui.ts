// ui.ts: small pieces shared by the screens.
import {css, LitElement} from 'lit';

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
}

/**
 * "hidden" must beat any display rule. Page-level CSS does not reach into a
 * component's shadow tree, so every component includes this.
 */
export const hiddenStyles = css`
    [hidden] {
        /* biome-ignore lint/complexity/noImportantStyles: on purpose, see above */
        display: none !important;
    }
`;
