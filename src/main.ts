import './app/app-root';
import {matchPhone} from './app/native';
import {applyLocale, initialLocale} from './lib/i18n';
import {applyTheme, savedTheme} from './lib/theme';

const theme = savedTheme();
applyTheme(theme);
matchPhone(theme);
applyLocale(initialLocale());
