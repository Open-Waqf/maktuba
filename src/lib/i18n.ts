// All texts of the app, in every language, in one file.
// scripts/check-i18n.mjs checks that every language has every text and every text is used.

export type Locale = 'en' | 'ar';
export const LOCALES: readonly Locale[] = ['en', 'ar'];
const STORAGE_KEY = 'maktuba.locale';

const EN_MESSAGES = {
    'app.name': 'Maktuba',
    'home.empty_title': 'Nothing written yet',
    'home.empty_hint': 'Start with the first thing you owe, or the first thing you keep for someone.',
    'home.first': 'Add the first entry',
    'home.add': 'Add an entry',
    'home.add_with': 'New entry: {{name}}',
    'home.saved': 'Entry saved',
    'home.cancelled': 'Entry cancelled',
    'home.correct': 'Correct',
    'home.settled': 'Settled ({{count}})',
    'group.iOwe': 'I owe',
    'group.iKeep': 'Kept for others (amanah)',
    'group.owedToMe': 'I am owed',
    'group.keptForMe': 'Kept for me by others',
    'amanah.what': 'What does it mean?',
    'amanah.1': 'Money or a thing that someone left with you, to keep or to pass on to someone else.',
    'amanah.2': 'It stays theirs. The app never counts it as yours, and never adds it to what you owe.',
    'amanah.3': 'Example: your aunt gives you {{amount}} to hand to her son when he marries.',
    'amanah.ok': 'Understood',
    'entry.title': 'New entry',
    'entry.who': 'Who',
    'entry.change': 'Change',
    'entry.way': 'Direction',
    'entry.gave': 'I gave',
    'entry.received': 'I received',
    'entry.kind': 'Kind',
    'entry.debt': 'Debt',
    'entry.amanah': 'To keep (amanah)',
    'entry.amount': 'Amount',
    'entry.unclear': 'This amount is not clear. Write 1500 or \u20661\u00a0500\u2069.',
    'entry.after': 'After saving: {{what}}',
    'entry.now': 'Now: {{what}}',
    'entry.today': 'Today, {{day}}',
    'entry.more': 'How, note, date',
    'entry.how': 'How',
    'entry.cash': 'Cash',
    'entry.transfer': 'Transfer',
    'entry.note': 'Note',
    'entry.date': 'Date',
    'entry.save': 'Save',
    'entry.failed': 'The entry could not be saved. It is still here: try again.',
    'entry.discard_title': 'Discard this entry?',
    'entry.discard': 'Discard',
    'entry.keep_writing': 'Keep writing',
    'who.title': 'With whom?',
    'who.search': 'Name',
    'who.recent': 'Recent',
    'who.new': 'New person: “{{name}}”',
    'who.nothing': 'Nothing open',
    'currency.title': 'Currency',
    'currency.search': 'Search: dollar, lira, USD…',
    'currency.yours': 'Yours',
    'currency.all': 'All currencies',
    'currency.none': 'No currency found',
    'nav.close': 'Close',
    'nav.back': 'Back',
    'person.entry': 'Entry',
    'person.paid': 'Paid in full',
    'person.returned': 'Returned in full',
    'person.got_back': 'Got back in full',
    'person.which': 'Which balance?',
    'person.corrected': 'corrected',
    'person.cancelled': 'cancelled',
    'notes.add': 'Add',
    'notes.failed': 'The change could not be saved. It can be tried again.',
    'notes.discard': 'Discard the changes?',
    'agreed.title': 'How we agreed',
    'agreed.text': 'What you agreed',
    'agreed.by': 'By (optional)',
    'agreed.by_day': 'By {{day}}',
    'agreed.hint': 'Kept here for you to read. The app sends no reminder.',
    'doubtful.title': 'Doubtful',
    'doubtful.1': 'Money you are not sure to get back. The totals show it on its own line.',
    'doubtful.2': 'The debt stays the same. Only you see this mark.',
    'about.title': 'About the person',
    'about.line': 'Short description (neighbour, my aunt)',
    'about.phone': 'Phone number',
    'about.call': 'Call',
    'about.same': 'Someone already has this name. A short description helps to tell them apart.',
    'full.owes_you': '{{name}} pays you {{amount}}',
    'full.you_owe': 'You pay {{name}} {{amount}}',
    'full.you_keep': 'You return {{amount}} to {{name}}',
    'full.keeps_for_you': '{{name}} returns {{amount}} to you',
    'correct.title': 'Correct the entry',
    'cancel.link': 'Cancel this entry',
    'cancel.title': 'Cancel this entry?',
    'cancel.stays': 'It stays in the history, struck through, and no longer counts.',
    'cancel.after': 'After: {{what}}',
    'cancel.keep': 'Keep it',
    'cancel.yes': 'Cancel the entry',
    'forgive.link': 'Forgive…',
    'forgive.link_them': 'Forgiven by them…',
    'forgive.title': 'Forgive a debt',
    'forgive.title_them': '{{name}} forgives you a debt',
    'forgive.how_much': 'How much?',
    'forgive.all': 'All of it',
    'forgive.part': 'A part',
    'forgive.too_much': 'This is more than the debt.',
    'forgive.verse':
        '“And if someone is in hardship, then [let there be] postponement until [a time of] ease. But if you give [from your right as] charity, then it is better for you, if you only knew.”',
    'forgive.verse_from': 'Al-Baqarah 280 (meaning, Saheeh International)',
    'forgive.final': 'Forgiving is final. It cannot be undone.',
    'forgive.confirm': 'Confirm forgiving',
    'forgive.more_time': 'Give more time instead',
    'forgive.only_if': 'Write this only if {{name}} said it to you.',
    'word.lent': 'Lent',
    'word.borrowed': 'Borrowed',
    'word.repayment': 'Repayment',
    'word.repayment_received': 'Repayment received',
    'word.received_to_keep': 'Received to keep',
    'word.returned': 'Returned',
    'word.left_with_them': 'Left to keep',
    'word.got_back': 'Got back',
    'word.forgiven_by_me': 'Forgiven by me',
    'word.forgiven_by_them': 'Forgiven by them',
    'say.owes_you': '{{name}} owes you {{amount}}',
    'say.you_owe': 'You owe {{name}} {{amount}}',
    'say.you_keep': 'You keep {{amount}} for {{name}}',
    'say.keeps_for_you': '{{name}} keeps {{amount}} for you',
    'say.no_debt': 'No debt between you in {{currency}}',
    'say.nothing_kept': 'Nothing kept between you in {{currency}}',
    'short.owes_you': 'Owes you {{amount}}',
    'short.you_owe': 'You owe {{amount}}',
    'short.you_keep': 'You keep {{amount}}',
    'short.keeps_for_you': 'Keeps {{amount}} for you',
};

export type MessageKey = keyof typeof EN_MESSAGES;
type Messages = Record<MessageKey, string>;

const AR_MESSAGES: Messages = {
    'app.name': 'مكتوبة',
    'home.empty_title': 'لم يُكتب شيء بعد',
    'home.empty_hint': 'ابدأ بأول دَين عليك، أو بأول أمانة عندك.',
    'home.first': 'إضافة أول معاملة',
    'home.add': 'إضافة معاملة',
    'home.add_with': 'معاملة جديدة: {{name}}',
    'home.saved': 'تم حفظ المعاملة',
    'home.cancelled': 'تم إلغاء المعاملة',
    'home.correct': 'تصحيح',
    'home.settled': 'الحسابات المسدَّدة ({{count}})',
    'group.iOwe': 'ما عليّ',
    'group.iKeep': 'أمانات عندي',
    'group.owedToMe': 'ما لي عند الآخرين',
    'group.keptForMe': 'أماناتي عند الآخرين',
    'amanah.what': 'ما معنى هذا؟',
    'amanah.1': 'مال أو شيء تركه أحد عندك، لحفظه أو إيصاله إلى غيره.',
    'amanah.2': 'يبقى ملكًا لصاحبه. التطبيق لا يحسبه من مالك ولا يضيفه إلى ديونك.',
    'amanah.3': 'مثال: تعطيك خالتك {{amount}} لتسليمها لابنها عند زواجه.',
    'amanah.ok': 'فهمت',
    'entry.title': 'معاملة جديدة',
    'entry.who': 'مع من',
    'entry.change': 'تغيير',
    'entry.way': 'الاتجاه',
    'entry.gave': 'أعطيتُ',
    'entry.received': 'استلمتُ',
    'entry.kind': 'النوع',
    'entry.debt': 'دَين',
    'entry.amanah': 'أمانة',
    'entry.amount': 'المبلغ',
    'entry.unclear': 'المبلغ غير واضح. مثال: 1500 أو \u20661\u00a0500\u2069.',
    'entry.after': 'بعد الحفظ: {{what}}',
    'entry.now': 'حاليًا: {{what}}',
    'entry.today': 'اليوم، {{day}}',
    'entry.more': 'الطريقة، ملاحظة، التاريخ',
    'entry.how': 'الطريقة',
    'entry.cash': 'نقدًا',
    'entry.transfer': 'تحويل',
    'entry.note': 'ملاحظة',
    'entry.date': 'التاريخ',
    'entry.save': 'حفظ',
    'entry.failed': 'تعذّر حفظ المعاملة. ما زالت هنا، ويمكن إعادة المحاولة.',
    'entry.discard_title': 'تجاهل هذه المعاملة؟',
    'entry.discard': 'تجاهل',
    'entry.keep_writing': 'متابعة الكتابة',
    'who.title': 'مع من؟',
    'who.search': 'الاسم',
    'who.recent': 'الأحدث',
    'who.new': 'شخص جديد: «{{name}}»',
    'who.nothing': 'لا دَين ولا أمانة',
    'currency.title': 'العملة',
    'currency.search': 'بحث: دولار، ليرة، USD…',
    'currency.yours': 'عملاتك',
    'currency.all': 'كل العملات',
    'currency.none': 'لا توجد عملة بهذا الاسم',
    'nav.close': 'إغلاق',
    'nav.back': 'رجوع',
    'person.entry': 'معاملة',
    'person.paid': 'سداد كامل',
    'person.returned': 'ردّ الأمانة كاملة',
    'person.got_back': 'استرداد الأمانة كاملة',
    'person.which': 'أيّ رصيد؟',
    'person.corrected': 'تم التصحيح',
    'person.cancelled': 'ملغاة',
    'notes.add': 'إضافة',
    'notes.failed': 'تعذّر حفظ التغيير. يمكن إعادة المحاولة.',
    'notes.discard': 'تجاهل التغييرات؟',
    'agreed.title': 'الاتفاق',
    'agreed.text': 'ما اتفقتما عليه',
    'agreed.by': 'الموعد (اختياري)',
    'agreed.by_day': 'الموعد: {{day}}',
    'agreed.hint': 'للاطّلاع فقط. التطبيق لا يرسل أي تذكير.',
    'doubtful.title': 'قد لا يُسدَّد',
    'doubtful.1': 'مال قد لا يعود إليك. يظهر في الإجمالي في سطر مستقلّ.',
    'doubtful.2': 'الدَّين يبقى كما هو. هذه العلامة تظهر لك وحدك.',
    'about.title': 'بيانات الشخص',
    'about.line': 'وصف قصير (الجار، خالتي)',
    'about.phone': 'رقم الهاتف',
    'about.call': 'اتصال',
    'about.same': 'يوجد شخص بهذا الاسم. الوصف القصير يساعد على التمييز بينهما.',
    'full.owes_you': 'سداد من {{name}}: {{amount}}',
    'full.you_owe': 'سداد إلى {{name}}: {{amount}}',
    'full.you_keep': 'ردّ أمانة إلى {{name}}: {{amount}}',
    'full.keeps_for_you': 'استرداد أمانة من {{name}}: {{amount}}',
    'correct.title': 'تصحيح المعاملة',
    'cancel.link': 'إلغاء هذه المعاملة',
    'cancel.title': 'إلغاء هذه المعاملة؟',
    'cancel.stays': 'تبقى في السجلّ مشطوبة، ولا تُحتسب بعد ذلك.',
    'cancel.after': 'بعد الإلغاء: {{what}}',
    'cancel.keep': 'الإبقاء عليها',
    'cancel.yes': 'إلغاء المعاملة',
    'forgive.link': 'تنازل…',
    'forgive.link_them': 'تنازل لي…',
    'forgive.title': 'التنازل عن الدَّين',
    'forgive.title_them': 'تنازل {{name}} لك',
    'forgive.how_much': 'ما المبلغ؟',
    'forgive.all': 'الكل',
    'forgive.part': 'جزء منه',
    'forgive.too_much': 'المبلغ أكبر من الدَّين.',
    'forgive.verse': '﴿وَإِن كَانَ ذُو عُسْرَةٍ فَنَظِرَةٌ إِلَىٰ مَيْسَرَةٍ ۚ وَأَن تَصَدَّقُوا۟ خَيْرٌ لَّكُمْ ۖ إِن كُنتُمْ تَعْلَمُونَ﴾',
    'forgive.verse_from': 'البقرة: 280',
    'forgive.final': 'التنازل نهائي ولا يمكن التراجع عنه.',
    'forgive.confirm': 'تأكيد التنازل',
    'forgive.more_time': 'تمديد الأجل بدلًا من ذلك',
    'forgive.only_if': 'يُسجَّل بعد التأكّد من تنازل {{name}} عن الدَّين.',
    'word.lent': 'إقراض',
    'word.borrowed': 'اقتراض',
    'word.repayment': 'سداد',
    'word.repayment_received': 'استلام سداد',
    'word.received_to_keep': 'استلام أمانة',
    'word.returned': 'ردّ أمانة',
    'word.left_with_them': 'إيداع أمانة',
    'word.got_back': 'استرداد أمانة',
    'word.forgiven_by_me': 'تنازل منّي',
    'word.forgiven_by_them': 'تنازل لي',
    'say.owes_you': 'لك دَين عند {{name}}: {{amount}}',
    'say.you_owe': 'عليك دَين لصالح {{name}}: {{amount}}',
    'say.you_keep': 'عندك أمانة من {{name}}: {{amount}}',
    'say.keeps_for_you': 'لك أمانة عند {{name}}: {{amount}}',
    'say.no_debt': 'لا دَين بينكما بعملة {{currency}}',
    'say.nothing_kept': 'لا أمانة بينكما بعملة {{currency}}',
    'short.owes_you': 'لك {{amount}}',
    'short.you_owe': 'عليك {{amount}}',
    'short.you_keep': 'عندك أمانة: {{amount}}',
    'short.keeps_for_you': 'لك أمانة: {{amount}}',
};

const MESSAGES: Record<Locale, Messages> = {en: EN_MESSAGES, ar: AR_MESSAGES};
let current: Locale = 'en';

/** The text in the current language. {{name}} is replaced by vars.name. */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
    return MESSAGES[current][key].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(vars[name] ?? ''));
}

export const getLocale = (): Locale => current;
export const dirOf = (locale: Locale): 'rtl' | 'ltr' => (locale === 'ar' ? 'rtl' : 'ltr');

/** First supported language from the saved choice, then the phone's languages, else English. */
export function pickLocale(saved: string | null, preferred: readonly string[]): Locale {
    const ok = (code: string) => LOCALES.find((l) => l === code.toLowerCase().split('-')[0]);
    for (const code of saved ? [saved, ...preferred] : preferred) {
        const found = ok(code);
        if (found) return found;
    }
    return 'en';
}

export function initialLocale(): Locale {
    let saved: string | null = null;
    try {
        saved = localStorage.getItem(STORAGE_KEY);
    } catch {
        // Storage can be blocked; the phone's language is still used.
    }
    return pickLocale(saved, navigator.languages ?? [navigator.language]);
}

/** Switches the language, sets lang and dir on <html>, and tells the app to redraw. */
export function applyLocale(locale: Locale, save = false): void {
    current = locale;
    document.documentElement.lang = locale;
    document.documentElement.dir = dirOf(locale);
    if (save) {
        try {
            localStorage.setItem(STORAGE_KEY, locale);
        } catch {
            // Not saved; the choice still applies until the app closes.
        }
    }
    window.dispatchEvent(new CustomEvent('mk-locale'));
}
