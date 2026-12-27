import {css, html} from 'lit';
import {customElement} from 'lit/decorators.js';
import {t} from '../lib/i18n';
import {onBackButton} from './native';
import {hiddenStyles, LocalizedElement} from './ui';

@customElement('mk-app')
export class AppRoot extends LocalizedElement {
    static styles = [
        hiddenStyles,
        css`
            :host {
                display: flex;
                flex-direction: column;
                box-sizing: border-box;
                min-height: 100%;
                max-width: 560px;
                margin: 0 auto;
                padding-top: var(--inset-top);
                padding-bottom: var(--inset-bottom);
            }
            header {
                display: flex;
                align-items: center;
                min-height: 44px;
                padding: 14px 16px 10px;
            }
            h1 {
                margin: 0;
                font-size: var(--size-m);
                font-weight: 700;
            }
            main {
                flex: 1;
                display: grid;
                align-content: center;
                padding: 4px 16px 16px;
                text-align: center;
            }
            h2 {
                margin: 6px 0;
                font-size: var(--size-xl);
                font-weight: 800;
                line-height: 1.25;
            }
            p {
                margin: 0 0 14px;
                font-size: var(--size-s);
                color: var(--muted);
            }
        `,
    ];

    firstUpdated(): void {
        // The startup test reads this mark (tests/e2e/startup.spec.ts).
        performance.mark('mk-ready');
        // Android Back: nothing is open on the home screen, so it leaves the app.
        onBackButton(() => false);
    }

    render() {
        return html`
            <header><h1>${t('app.name')}</h1></header>
            <main id="app" data-testid="app">
                <h2 id="home-empty" data-testid="home-empty">${t('home.empty_title')}</h2>
                <p>${t('home.empty_hint')}</p>
            </main>
        `;
    }
}

declare global {
    interface HTMLElementTagNameMap {
        'mk-app': AppRoot;
    }
}
