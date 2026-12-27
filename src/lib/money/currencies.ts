// currencies.ts: the world's currencies in use (ISO 4217) and how many decimals each one has.
// Names are not stored here: the phone knows them in every language.
const TWO_DECIMALS =
    'AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CNY COP ' +
    'CRC CUP CVE CZK DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GTQ GYD HKD HNL HTG HUF IDR ILS ' +
    'INR IRR JMD KES KGS KHR KPW KYD KZT LAK LBP LKR LRD LSL MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN ' +
    'MYR MZN NAD NGN NIO NOK NPR NZD PAB PEN PGK PHP PKR PLN QAR RON RSD RUB SAR SBD SCR SDG SEK SGD SHP SLE ' +
    'SOS SRD SSP STN SVC SYP SZL THB TJS TMT TOP TRY TTD TWD TZS UAH USD UYU UZS VED VES WST XCD XCG YER ZAR ' +
    'ZMW ZWG';
const NO_DECIMALS = 'BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF';
const THREE_DECIMALS = 'BHD IQD JOD KWD LYD OMR TND';

const DECIMALS = new Map<string, number>([
    ...TWO_DECIMALS.split(' ').map((c): [string, number] => [c, 2]),
    ...NO_DECIMALS.split(' ').map((c): [string, number] => [c, 0]),
    ...THREE_DECIMALS.split(' ').map((c): [string, number] => [c, 3]),
]);

/** Every currency code, in alphabetical order. */
export const CURRENCIES: readonly string[] = [...DECIMALS.keys()].sort();

/** How many decimals the currency has, or null when the app does not know it. */
export const decimalsOf = (currency: string): number | null => DECIMALS.get(currency) ?? null;

/** "Moroccan dirham", in the language asked. Falls back to the code. */
export function currencyName(currency: string, locale: string): string {
    try {
        return new Intl.DisplayNames([locale], {type: 'currency'}).of(currency) ?? currency;
    } catch {
        return currency;
    }
}
