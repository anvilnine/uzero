// Strings come from Strings.js, generated from i18n/*/app.json (scripts/i18n.mjs).
const settings = document.getElementById('settings');
const status = document.getElementById('status');
const instructions = document.getElementById('instructions');
const REPORT_URL = 'https://github.com/anvilnine/uzero/issues/new';
const TABLE = window.UZERO_STRINGS || {};
let lang = 'en';

// Same rules as matchLocale in src/lib/i18n.ts.
function matchLocale(wanted) {
    const tags = Object.keys(TABLE);
    for (const raw of wanted) {
        if (!raw) continue;
        const w = String(raw).replace(/_/g, '-');
        const exact = tags.find((t) => t.toLowerCase() === w.toLowerCase());
        if (exact) return exact;
        const parts = w.toLowerCase().split('-');
        const base = parts[0];
        if (base === 'zh') {
            return parts.some((p) => p === 'hant' || p === 'tw' || p === 'hk' || p === 'mo') ? 'zh-Hant' : 'zh-Hans';
        }
        if (base === 'pt') return 'pt-BR';
        if (tags.includes(base)) return base;
    }
    return 'en';
}
function t(key) {
    return (TABLE[lang] && TABLE[lang][key]) || (TABLE.en && TABLE.en[key]) || '';
}
function reportLink(platform) {
    const u = new URL(REPORT_URL);
    u.searchParams.set('template', 'mistranslation.yml');
    u.searchParams.set('title', `[${lang}] Mistranslation`);
    u.searchParams.set('language', lang);
    u.searchParams.set('browser', platform === 'mac' ? 'Safari (Mac)' : 'Safari (iPhone or iPad)');
    u.searchParams.set('where', 'Safari app setup screen');
    return u.toString();
}
// Swift calls this first with the app's preferred languages.
function setLanguages(wanted, platform) {
    lang = matchLocale(wanted || []);
    document.documentElement.lang = lang;
    for (const el of document.querySelectorAll('[data-i18n]')) {
        const text = t(el.dataset.i18n);
        if (text) el.textContent = text;
    }
    document.getElementById('ai').hidden = lang === 'en';
    document.getElementById('report').href = reportLink(platform);
}
function show(platform, enabled, canOpenSettings) {
    instructions.textContent = t(platform === 'mac' ? 'stepOpenMac' : 'stepOpenIos');
    settings.hidden = !canOpenSettings;
    status.textContent = platform === 'mac' && typeof enabled === 'boolean'
        ? t(enabled ? 'statusOn' : 'statusOff')
        : t('statusReturn');
}
function settingsError() {
    status.textContent = t('settingsError');
}
settings.addEventListener('click', () => {
    webkit.messageHandlers.controller.postMessage('open-preferences');
});
