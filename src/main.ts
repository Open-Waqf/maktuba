import './app/app-root';
import {matchPhone} from './app/native';
import {savedDates, showDates} from './lib/day';
import {applyLocale, initialLocale} from './lib/i18n';
import {applyTheme, savedTheme} from './lib/theme';

const theme = savedTheme();
applyTheme(theme);
matchPhone(theme);
showDates(savedDates());
applyLocale(initialLocale());
