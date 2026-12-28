'use strict';

// Pure, dependency-free helpers shared by background.js and the Node tests.
// No browser / extension APIs may be used here.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.countryUtils = api;
  }
}(typeof self !== 'undefined' ? self : this, () => {
  // A YouTube channel ID is "UC" followed by 22 url-safe base64 chars.
  const CHANNEL_ID_RE = /^UC[0-9A-Za-z_-]{22}$/;

  // Parse raw blocklist.txt into a deduped array of valid channel IDs.
  function parseBlocklistText(text) {
    if (typeof text !== 'string') return [];
    const seen = new Set();
    text.split(/\r?\n/).forEach((line) => {
      const id = line.trim();
      if (!id || id.startsWith('#') || id.startsWith('//')) return;
      if (!CHANNEL_ID_RE.test(id)) return;
      seen.add(id);
    });
    return [...seen];
  }

  // ISO 3166-1 alpha-2 code -> English name, plus XK (Kosovo). A fixed table
  // rather than Intl.DisplayNames, whose English names vary between browsers.
  /* eslint-disable object-property-newline */
  const COUNTRIES = Object.freeze({
    AD: 'Andorra', AE: 'United Arab Emirates', AF: 'Afghanistan', AG: 'Antigua & Barbuda',
    AI: 'Anguilla', AL: 'Albania', AM: 'Armenia', AO: 'Angola', AQ: 'Antarctica',
    AR: 'Argentina', AS: 'American Samoa', AT: 'Austria', AU: 'Australia', AW: 'Aruba',
    AX: 'Åland Islands', AZ: 'Azerbaijan', BA: 'Bosnia & Herzegovina', BB: 'Barbados',
    BD: 'Bangladesh', BE: 'Belgium', BF: 'Burkina Faso', BG: 'Bulgaria', BH: 'Bahrain',
    BI: 'Burundi', BJ: 'Benin', BL: 'St. Barthélemy', BM: 'Bermuda', BN: 'Brunei',
    BO: 'Bolivia', BQ: 'Caribbean Netherlands', BR: 'Brazil', BS: 'Bahamas', BT: 'Bhutan',
    BV: 'Bouvet Island', BW: 'Botswana', BY: 'Belarus', BZ: 'Belize', CA: 'Canada',
    CC: 'Cocos (Keeling) Islands', CD: 'Congo - Kinshasa', CF: 'Central African Republic',
    CG: 'Congo - Brazzaville', CH: 'Switzerland', CI: "Côte d'Ivoire", CK: 'Cook Islands',
    CL: 'Chile', CM: 'Cameroon', CN: 'China', CO: 'Colombia', CR: 'Costa Rica', CU: 'Cuba',
    CV: 'Cape Verde', CW: 'Curaçao', CX: 'Christmas Island', CY: 'Cyprus', CZ: 'Czechia',
    DE: 'Germany', DJ: 'Djibouti', DK: 'Denmark', DM: 'Dominica', DO: 'Dominican Republic',
    DZ: 'Algeria', EC: 'Ecuador', EE: 'Estonia', EG: 'Egypt', EH: 'Western Sahara',
    ER: 'Eritrea', ES: 'Spain', ET: 'Ethiopia', FI: 'Finland', FJ: 'Fiji',
    FK: 'Falkland Islands', FM: 'Micronesia', FO: 'Faroe Islands', FR: 'France', GA: 'Gabon',
    GB: 'United Kingdom', GD: 'Grenada', GE: 'Georgia', GF: 'French Guiana', GG: 'Guernsey',
    GH: 'Ghana', GI: 'Gibraltar', GL: 'Greenland', GM: 'Gambia', GN: 'Guinea', GP: 'Guadeloupe',
    GQ: 'Equatorial Guinea', GR: 'Greece', GS: 'South Georgia & South Sandwich Islands',
    GT: 'Guatemala', GU: 'Guam', GW: 'Guinea-Bissau', GY: 'Guyana', HK: 'Hong Kong',
    HM: 'Heard & McDonald Islands', HN: 'Honduras', HR: 'Croatia', HT: 'Haiti', HU: 'Hungary',
    ID: 'Indonesia', IE: 'Ireland', IL: 'Israel', IM: 'Isle of Man', IN: 'India',
    IO: 'British Indian Ocean Territory', IQ: 'Iraq', IR: 'Iran', IS: 'Iceland', IT: 'Italy',
    JE: 'Jersey', JM: 'Jamaica', JO: 'Jordan', JP: 'Japan', KE: 'Kenya', KG: 'Kyrgyzstan',
    KH: 'Cambodia', KI: 'Kiribati', KM: 'Comoros', KN: 'St. Kitts & Nevis', KP: 'North Korea',
    KR: 'South Korea', KW: 'Kuwait', KY: 'Cayman Islands', KZ: 'Kazakhstan', LA: 'Laos',
    LB: 'Lebanon', LC: 'St. Lucia', LI: 'Liechtenstein', LK: 'Sri Lanka', LR: 'Liberia',
    LS: 'Lesotho', LT: 'Lithuania', LU: 'Luxembourg', LV: 'Latvia', LY: 'Libya', MA: 'Morocco',
    MC: 'Monaco', MD: 'Moldova', ME: 'Montenegro', MF: 'St. Martin', MG: 'Madagascar',
    MH: 'Marshall Islands', MK: 'North Macedonia', ML: 'Mali', MM: 'Myanmar (Burma)',
    MN: 'Mongolia', MO: 'Macao', MP: 'Northern Mariana Islands', MQ: 'Martinique',
    MR: 'Mauritania', MS: 'Montserrat', MT: 'Malta', MU: 'Mauritius', MV: 'Maldives',
    MW: 'Malawi', MX: 'Mexico', MY: 'Malaysia', MZ: 'Mozambique', NA: 'Namibia',
    NC: 'New Caledonia', NE: 'Niger', NF: 'Norfolk Island', NG: 'Nigeria', NI: 'Nicaragua',
    NL: 'Netherlands', NO: 'Norway', NP: 'Nepal', NR: 'Nauru', NU: 'Niue', NZ: 'New Zealand',
    OM: 'Oman', PA: 'Panama', PE: 'Peru', PF: 'French Polynesia', PG: 'Papua New Guinea',
    PH: 'Philippines', PK: 'Pakistan', PL: 'Poland', PM: 'St. Pierre & Miquelon',
    PN: 'Pitcairn Islands', PR: 'Puerto Rico', PS: 'Palestine', PT: 'Portugal', PW: 'Palau',
    PY: 'Paraguay', QA: 'Qatar', RE: 'Réunion', RO: 'Romania', RS: 'Serbia', RU: 'Russia',
    RW: 'Rwanda', SA: 'Saudi Arabia', SB: 'Solomon Islands', SC: 'Seychelles', SD: 'Sudan',
    SE: 'Sweden', SG: 'Singapore', SH: 'St. Helena', SI: 'Slovenia', SJ: 'Svalbard & Jan Mayen',
    SK: 'Slovakia', SL: 'Sierra Leone', SM: 'San Marino', SN: 'Senegal', SO: 'Somalia',
    SR: 'Suriname', SS: 'South Sudan', ST: 'São Tomé & Príncipe', SV: 'El Salvador',
    SX: 'Sint Maarten', SY: 'Syria', SZ: 'Eswatini', TC: 'Turks & Caicos Islands', TD: 'Chad',
    TF: 'French Southern Territories', TG: 'Togo', TH: 'Thailand', TJ: 'Tajikistan',
    TK: 'Tokelau', TL: 'Timor-Leste', TM: 'Turkmenistan', TN: 'Tunisia', TO: 'Tonga',
    TR: 'Türkiye', TT: 'Trinidad & Tobago', TV: 'Tuvalu', TW: 'Taiwan', TZ: 'Tanzania',
    UA: 'Ukraine', UG: 'Uganda', UM: 'U.S. Outlying Islands', US: 'United States',
    UY: 'Uruguay', UZ: 'Uzbekistan', VA: 'Vatican City', VC: 'St. Vincent & Grenadines',
    VE: 'Venezuela', VG: 'British Virgin Islands', VI: 'U.S. Virgin Islands', VN: 'Vietnam',
    VU: 'Vanuatu', WF: 'Wallis & Futuna', WS: 'Samoa', XK: 'Kosovo', YE: 'Yemen', YT: 'Mayotte',
    ZA: 'South Africa', ZM: 'Zambia', ZW: 'Zimbabwe',
  });
  /* eslint-enable object-property-newline */

  // Other English names people type, or that YouTube and browsers have used.
  // Ambiguous names ("Korea", "Congo") are left out so they are never guessed.
  const COUNTRY_ALIASES = Object.freeze({
    AE: ['UAE'],
    BA: ['Bosnia'],
    BN: ['Brunei Darussalam'],
    CC: ['Cocos Islands'],
    CD: ['DR Congo', 'DRC', 'Democratic Republic of the Congo', 'Congo (DRC)'],
    CG: ['Republic of the Congo', 'Congo (Republic)'],
    CI: ['Ivory Coast'],
    CV: ['Cabo Verde'],
    CZ: ['Czech Republic'],
    FK: ['Falkland Islands (Islas Malvinas)'],
    GB: ['UK', 'Great Britain'],
    HK: ['Hong Kong SAR China', 'Hong Kong SAR'],
    KP: ['DPRK'],
    KR: ['Republic of Korea'],
    LA: ['Lao PDR'],
    MD: ['Republic of Moldova'],
    MK: ['Macedonia'],
    MM: ['Myanmar', 'Burma'],
    MO: ['Macau', 'Macao SAR China', 'Macao SAR'],
    PN: ['Pitcairn'],
    PS: ['Palestinian Territories', 'State of Palestine'],
    RU: ['Russian Federation'],
    SY: ['Syrian Arab Republic'],
    SZ: ['Swaziland'],
    TL: ['East Timor'],
    TR: ['Turkey'],
    US: ['US', 'USA', 'United States of America', 'America'],
    VA: ['Holy See', 'Vatican'],
    VN: ['Viet Nam'],
  });

  // Reduce a country name to a comparable form: ignores case, accents,
  // punctuation, a leading "the" and the "&"/"and", "St."/"Saint" variants.
  function normalizeCountryName(name) {
    if (typeof name !== 'string') return '';
    return name.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/['\u2019.]/g, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim()
      .replace(/^the /, '')
      .replace(/\bst\b/g, 'saint');
  }

  // Build a function turning a country name into its code, or null if it is not
  // recognised. English always works. `locales` adds the names used in other
  // languages, because names learned from YouTube are in the user's language.
  function createCountryResolver(locales = []) {
    const codeByName = new Map();
    const add = (name, code) => {
      const key = normalizeCountryName(name);
      if (key && !codeByName.has(key)) codeByName.set(key, code);
    };
    const codes = Object.keys(COUNTRIES);
    codes.forEach((code) => add(COUNTRIES[code], code));
    codes.forEach((code) => (COUNTRY_ALIASES[code] || []).forEach((name) => add(name, code)));
    (locales || []).forEach((locale) => {
      ['long', 'short'].forEach((style) => {
        let names;
        try {
          names = new Intl.DisplayNames([locale], { type: 'region', style, fallback: 'none' });
        } catch (e) {
          return; // malformed locale
        }
        codes.forEach((code) => add(names.of(code), code));
      });
    });
    return (name) => codeByName.get(normalizeCountryName(name)) || null;
  }

  // Bring filterData to the current country format, returning a new object:
  //   blockedCountries   - country codes
  //   unmatchedCountries - typed names that match no country, kept for the user
  // Older versions stored typed names in `country`, one per line, with "//"
  // comments. Data already in the current format comes back equivalent.
  function migrateCountryFilter(filterData, resolve) {
    const {
      country, blockedCountries, unmatchedCountries, ...rest
    } = filterData || {};
    const strings = (value) => (Array.isArray(value) ? value : [])
      .filter((v) => typeof v === 'string').map((v) => v.trim()).filter((v) => v);
    const codes = new Set();
    const unmatched = new Map(); // normalized -> as typed

    const addUnmatched = (name) => {
      const key = normalizeCountryName(name) || name;
      if (!unmatched.has(key)) unmatched.set(key, name);
    };
    strings(blockedCountries).forEach((code) => {
      if (Object.hasOwn(COUNTRIES, code)) codes.add(code);
      else addUnmatched(code);
    });
    strings(unmatchedCountries).forEach(addUnmatched);
    strings(country).filter((name) => !name.startsWith('//')).forEach((name) => {
      const code = resolve(name);
      if (code) codes.add(code);
      else addUnmatched(name);
    });

    return {
      ...rest,
      blockedCountries: [...codes],
      unmatchedCountries: [...unmatched.values()],
    };
  }

  // Given the channelId->country name cache and the blocked country codes,
  // return the channel IDs whose declared country is blocked.
  function blockedChannelIdsByCountry(channelCountryMap, blockedCountries, resolve) {
    const blocked = new Set(blockedCountries);
    if (blocked.size === 0) return [];
    return Object.keys(channelCountryMap || {})
      .filter((id) => blocked.has(resolve(channelCountryMap[id])));
  }

  return {
    CHANNEL_ID_RE,
    COUNTRIES,
    COUNTRY_ALIASES,
    parseBlocklistText,
    normalizeCountryName,
    createCountryResolver,
    migrateCountryFilter,
    blockedChannelIdsByCountry,
  };
}));
