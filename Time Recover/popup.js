// popup.js — Time Recover Extension v5

// ─── Translations ─────────────────────────────────────────────────────────────
const TRANSLATIONS = {
  pl: {
    editIn:              s => `Edytuj za ${s}s`,
    editUnlocked:        'Edytowanie odblokowane',
    monitored:           'Monitorowane strony',
    noSites:             'Brak monitorowanych stron',
    addFirst:            'Dodaj pierwszą stronę poniżej',
    addSite:             'Dodaj stronę',
    focusModeLabel:      n => `Tryb skupienia \u2014 ${n}\u00a0min`,
    focusDurationSetting:'Czas trybu skupienia',
    minutes:             'minut',
    save:                'Zapisz',
    cancel:              'Anuluj',
    addSiteModal:        'Dodaj stronę',
    editLimitModal:      'Edytuj limit',
    domain:              'Domena',
    domainPlaceholder:   'np. facebook.com, youtube.com',
    domainHint:          'Bez "www." i "https://"',
    dailyLimit:          'Dzienny limit (minuty)',
    perDay:              'min / dzień',
    zeroHint:            '<strong>0</strong> = zawsze zablokowana',
    alwaysLabel:         'Zawsze zablokowana',
    badgeActive:         'AKTYWNA',
    badgeBlocked:        'ZABLOKOWANA',
    badgeAlways:         'ZAWSZE',
    badgeFocus:          'SKUPIENIE',
    focusActive:         'Tryb skupienia aktywny',
    focusSitesBlocked:   'Monitorowane strony zablokowane',
    focusSettingsTitle:  'Zmień czas skupienia',
    errMinRange:         'Podaj limit od 0 do 1440 minut',
    errDomain:           'Podaj prawidłową domenę, np. facebook.com',
    errDuplicate:        'Ta strona już jest na liście',
    toastFocusDurationErr:'Podaj czas od 1 do 480 minut',
    toastFocusSet:       n => `Tryb skupienia: ${n} min`,
  },
  en: {
    editIn:              s => `Edit in ${s}s`,
    editUnlocked:        'Editing unlocked',
    monitored:           'Monitored sites',
    noSites:             'No monitored sites',
    addFirst:            'Add your first site below',
    addSite:             'Add site',
    focusModeLabel:      n => `Focus mode \u2014 ${n}\u00a0min`,
    focusDurationSetting:'Focus mode duration',
    minutes:             'minutes',
    save:                'Save',
    cancel:              'Cancel',
    addSiteModal:        'Add site',
    editLimitModal:      'Edit limit',
    domain:              'Domain',
    domainPlaceholder:   'e.g. facebook.com, youtube.com',
    domainHint:          'Without "www." and "https://"',
    dailyLimit:          'Daily limit (minutes)',
    perDay:              'min / day',
    zeroHint:            '<strong>0</strong> = always blocked',
    alwaysLabel:         'Always blocked',
    badgeActive:         'ACTIVE',
    badgeBlocked:        'BLOCKED',
    badgeAlways:         'ALWAYS',
    badgeFocus:          'FOCUS',
    focusActive:         'Focus mode active',
    focusSitesBlocked:   'Monitored sites blocked',
    focusSettingsTitle:  'Change focus duration',
    errMinRange:         'Enter a limit from 0 to 1440 minutes',
    errDomain:           'Enter a valid domain, e.g. facebook.com',
    errDuplicate:        'This site is already on the list',
    toastFocusDurationErr:'Enter duration from 1 to 480 minutes',
    toastFocusSet:       n => `Focus mode: ${n} min`,
  }
};

let currentLang = 'pl';

function t(key, arg) {
  const val = TRANSLATIONS[currentLang]?.[key] ?? TRANSLATIONS.pl[key];
  return typeof val === 'function' ? val(arg) : (val ?? key);
}

function applyTranslations() {
  // data-i18n → textContent
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    const val = TRANSLATIONS[currentLang]?.[key];
    if (typeof val === 'string') el.textContent = val;
  });
  // data-i18n-html → innerHTML (for entries with <strong> etc.)
  document.querySelectorAll('[data-i18n-html]').forEach(el => {
    const key = el.dataset.i18nHtml;
    const val = TRANSLATIONS[currentLang]?.[key];
    if (typeof val === 'string') el.innerHTML = val;
  });
  // data-i18n-placeholder → placeholder attribute
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const key = el.dataset.i18nPlaceholder;
    const val = TRANSLATIONS[currentLang]?.[key];
    if (typeof val === 'string') el.placeholder = val;
  });

  // Dynamic elements
  focusBtnLabel.textContent = t('focusModeLabel', focusDuration);
  focusSettingsBtn.title    = t('focusSettingsTitle');
  langToggle.textContent    = currentLang === 'pl' ? 'EN' : 'PL';
  document.documentElement.lang = currentLang;
}

// ─── State ────────────────────────────────────────────────────────────────────
let sites          = [];
let usage          = {};
let blockedSites   = [];
let focusModeUntil = 0;
let focusDuration  = 25;

let editingDomain  = null;
let editUnlocked   = false;
let tickInterval   = null;
let unlockInterval = null;

// ─── DOM ──────────────────────────────────────────────────────────────────────
const sitesList    = document.getElementById('sitesList');
const sitesCount   = document.getElementById('sitesCount');
const emptyState   = document.getElementById('emptyState');
const addSiteBtn   = document.getElementById('addSiteBtn');
const langToggle   = document.getElementById('langToggle');

const focusBtn        = document.getElementById('focusBtn');
const focusBtnLabel   = document.getElementById('focusBtnLabel');
const focusSettingsBtn= document.getElementById('focusSettingsBtn');
const focusSettings   = document.getElementById('focusSettings');
const focusDurationInput    = document.getElementById('focusDurationInput');
const saveFocusDurationBtn  = document.getElementById('saveFocusDurationBtn');

const focusBadge     = document.getElementById('focusBadge');
const focusBadgeTime = document.getElementById('focusBadgeTime');
const focusBanner    = document.getElementById('focusBanner');
const focusRemaining = document.getElementById('focusRemaining');

const unlockSection = document.getElementById('unlockSection');
const unlockLabel   = document.getElementById('unlockLabel');
const unlockFill    = document.getElementById('unlockFill');
const unlockSuccess = document.getElementById('unlockSuccess');

const modalOverlay = document.getElementById('modalOverlay');
const modalTitle   = document.getElementById('modalTitle');
const domainGroup  = document.getElementById('domainGroup');
const domainInput  = document.getElementById('domainInput');
const limitInput   = document.getElementById('limitInput');
const saveBtn      = document.getElementById('saveBtn');
const cancelBtn    = document.getElementById('cancelBtn');
const modalClose   = document.getElementById('modalClose');

// ─── Init ─────────────────────────────────────────────────────────────────────
async function init() {
  await loadData();
  applyTranslations();
  render();
  startUnlockCountdown();
  startTickLoop();
}

async function loadData() {
  const d = await chrome.storage.local.get(
    ['sites', 'usage', 'blockedSites', 'focusModeUntil', 'focusDuration', 'lang']
  );
  sites          = d.sites          || [];
  usage          = d.usage          || {};
  blockedSites   = d.blockedSites   || [];
  focusModeUntil = d.focusModeUntil || 0;
  focusDuration  = d.focusDuration  || 25;
  if (d.lang && d.lang !== currentLang) {
    currentLang = d.lang;
  }
}

// ─── Language toggle ──────────────────────────────────────────────────────────
async function toggleLang() {
  currentLang = currentLang === 'pl' ? 'en' : 'pl';
  await chrome.storage.local.set({ lang: currentLang });
  applyTranslations();
  render(); // re-render badges and labels
}

// ─── 15-second unlock countdown ───────────────────────────────────────────────
function startUnlockCountdown() {
  let remaining = 15;
  unlockFill.style.width = '0%';
  unlockLabel.textContent = t('editIn', remaining);

  unlockInterval = setInterval(() => {
    remaining--;
    const pct = ((15 - remaining) / 15) * 100;
    unlockFill.style.width = pct + '%';

    if (remaining <= 0) {
      clearInterval(unlockInterval);
      onEditUnlocked();
    } else {
      unlockLabel.textContent = t('editIn', remaining);
    }
  }, 1000);
}

function onEditUnlocked() {
  editUnlocked = true;
  unlockSection.classList.add('hidden');
  unlockSuccess.classList.remove('hidden');

  document.querySelectorAll('.btn-icon.edit-action, .btn-icon.delete-action').forEach(btn => {
    btn.classList.add('visible');
  });

  setTimeout(() => unlockSuccess.classList.add('hidden'), 2000);
  render();
}

// ─── Render ───────────────────────────────────────────────────────────────────
function render() {
  renderSites();
  renderFocusMode();
}

function renderSites() {
  sitesCount.textContent = sites.length;
  if (sites.length === 0) {
    sitesList.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }
  emptyState.classList.add('hidden');

  const existingDomains = [...sitesList.querySelectorAll('.site-card')].map(c => c.dataset.domain);
  if (JSON.stringify(existingDomains) !== JSON.stringify(sites.map(s => s.domain))) {
    sitesList.innerHTML = '';
    sites.forEach(s => sitesList.appendChild(createSiteCard(s)));
    return;
  }
  sites.forEach(s => {
    const card = sitesList.querySelector(`[data-domain="${s.domain}"]`);
    if (card) updateSiteCard(card, s);
  });
}

function createSiteCard(site) {
  const div = document.createElement('div');
  div.className = 'site-card';
  div.dataset.domain = site.domain;

  div.innerHTML = `
    <div class="site-top">
      <div class="site-info">
        <div class="site-dot"></div>
        <span class="site-domain" title="${site.domain}">${site.domain}</span>
        <span class="site-badge"></span>
      </div>
      <div class="site-actions">
        <button class="btn-icon edit-action${editUnlocked ? ' visible' : ''}" title="Edit">
          <svg viewBox="0 0 24 24" fill="none">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
        <button class="btn-icon delete delete-action${editUnlocked ? ' visible' : ''}" title="Delete">
          <svg viewBox="0 0 24 24" fill="none">
            <polyline points="3 6 5 6 21 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
            <path d="M10 11v6M14 11v6M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="site-progress-area">
      <div class="progress-track"><div class="progress-fill"></div></div>
      <span class="site-time"></span>
    </div>
    <div class="site-always-label hidden"></div>
  `;

  updateSiteCard(div, site);

  div.querySelector('.edit-action').addEventListener('click', () => {
    if (!editUnlocked) return;
    openEditModal(site.domain);
  });
  div.querySelector('.delete-action').addEventListener('click', () => {
    if (!editUnlocked) return;
    deleteSite(site.domain);
  });

  return div;
}

function updateSiteCard(card, site) {
  const today     = getToday();
  const usedSec   = (usage[today]?.[site.domain]) || 0;
  const limitMin  = site.limitMinutes;
  const always    = limitMin === 0;
  const focusNow  = Date.now() < focusModeUntil;
  const blocked   = always
    || blockedSites.includes(site.domain)
    || (limitMin > 0 && usedSec >= limitMin * 60)
    || focusNow;
  const pct       = limitMin > 0 ? Math.min(100, (usedSec / (limitMin * 60)) * 100) : 0;

  card.classList.toggle('is-blocked',        blocked && !always);
  card.classList.toggle('is-always-blocked', always);

  const dot     = card.querySelector('.site-dot');
  const badge   = card.querySelector('.site-badge');
  const fill    = card.querySelector('.progress-fill');
  const track   = card.querySelector('.progress-track');
  const timeEl  = card.querySelector('.site-time');
  const alwayEl = card.querySelector('.site-always-label');

  dot.classList.toggle('blocked', blocked);

  if (always) {
    badge.textContent = t('badgeAlways');   badge.className = 'site-badge badge-always';
  } else if (focusNow && !blockedSites.includes(site.domain) && usedSec < limitMin * 60) {
    badge.textContent = t('badgeFocus');    badge.className = 'site-badge badge-focus';
  } else if (blocked) {
    badge.textContent = t('badgeBlocked');  badge.className = 'site-badge badge-blocked';
  } else {
    badge.textContent = t('badgeActive');   badge.className = 'site-badge badge-ok';
  }

  if (always) {
    track.style.display  = 'none';
    timeEl.style.display = 'none';
    alwayEl.classList.remove('hidden');
    alwayEl.textContent = t('alwaysLabel');
  } else {
    track.style.display  = '';
    timeEl.style.display = '';
    alwayEl.classList.add('hidden');

    fill.style.width  = pct + '%';
    fill.className    = 'progress-fill' + (pct >= 100 ? ' danger' : pct >= 75 ? ' warn' : '');
    timeEl.textContent = `${formatTimeSec(usedSec)} / ${formatMin(limitMin)}`;
  }

  card.querySelectorAll('.edit-action, .delete-action').forEach(btn => {
    btn.classList.toggle('visible', editUnlocked);
  });
}

// ─── Focus mode UI ────────────────────────────────────────────────────────────
function renderFocusMode() {
  const now    = Date.now();
  const active = now < focusModeUntil;
  const rem    = Math.max(0, Math.ceil((focusModeUntil - now) / 1000));
  const fmt    = formatCountdown(rem);

  focusBtnLabel.textContent = t('focusModeLabel', focusDuration);

  if (active) {
    focusBadge.classList.remove('hidden');
    focusBadgeTime.textContent = fmt;
    focusBanner.classList.remove('hidden');
    focusRemaining.textContent = fmt;
    focusBtn.classList.add('active');
    focusBtn.disabled = true;
  } else {
    focusBadge.classList.add('hidden');
    focusBanner.classList.add('hidden');
    focusBtn.classList.remove('active');
    focusBtn.disabled = false;
  }
}

// ─── Focus mode actions ───────────────────────────────────────────────────────
async function activateFocusMode() {
  const until = Date.now() + focusDuration * 60 * 1000;
  focusModeUntil = until;
  try {
    await chrome.runtime.sendMessage({ type: 'ACTIVATE_FOCUS', until });
  } catch (_) {
    await chrome.storage.local.set({ focusModeUntil: until });
    await chrome.runtime.sendMessage({ type: 'SYNC_RULES' }).catch(() => {});
  }
  await loadData();
  render();
}

// ─── Focus settings ───────────────────────────────────────────────────────────
function toggleFocusSettings() {
  const open = !focusSettings.classList.contains('hidden');
  focusSettings.classList.toggle('hidden', open);
  focusSettingsBtn.classList.toggle('active', !open);
  if (!open) {
    focusDurationInput.value = focusDuration;
    setTimeout(() => focusDurationInput.focus(), 50);
  }
}

async function saveFocusDurationFn() {
  const val = parseInt(focusDurationInput.value, 10);
  if (isNaN(val) || val < 1 || val > 480) {
    showToast(t('toastFocusDurationErr'));
    return;
  }
  focusDuration = val;
  await chrome.storage.local.set({ focusDuration: val });
  focusSettings.classList.add('hidden');
  focusSettingsBtn.classList.remove('active');
  applyTranslations(); // updates focusBtnLabel with new duration
  showToast(t('toastFocusSet', val));
}

// ─── Modal ────────────────────────────────────────────────────────────────────
function openAddModal() {
  editingDomain = null;
  modalTitle.textContent = t('addSiteModal');
  domainGroup.classList.remove('hidden');
  domainInput.value = '';
  limitInput.value  = '60';
  showModal();
  setTimeout(() => domainInput.focus(), 50);
}

function openEditModal(domain) {
  if (!editUnlocked) return;
  const site = sites.find(s => s.domain === domain);
  if (!site) return;
  editingDomain = domain;
  modalTitle.textContent = t('editLimitModal');
  domainGroup.classList.add('hidden');
  limitInput.value = site.limitMinutes;
  showModal();
  setTimeout(() => limitInput.focus(), 50);
}

function showModal() { modalOverlay.classList.remove('hidden'); }
function hideModal()  { modalOverlay.classList.add('hidden'); editingDomain = null; }

// ─── CRUD ─────────────────────────────────────────────────────────────────────
async function handleSave() {
  const limit = parseInt(limitInput.value, 10);
  if (isNaN(limit) || limit < 0 || limit > 1440) {
    showToast(t('errMinRange')); return;
  }

  if (editingDomain) {
    const idx = sites.findIndex(s => s.domain === editingDomain);
    if (idx === -1) return;
    sites[idx].limitMinutes = limit;

    const today   = getToday();
    const usedSec = (usage[today]?.[editingDomain]) || 0;
    if (limit > 0 && usedSec < limit * 60) {
      blockedSites = blockedSites.filter(d => d !== editingDomain);
    }
    if (limit === 0 && !blockedSites.includes(editingDomain)) blockedSites.push(editingDomain);
  } else {
    const raw = domainInput.value.trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];

    if (!raw || !raw.includes('.')) {
      showToast(t('errDomain')); return;
    }
    if (sites.find(s => s.domain === raw)) {
      showToast(t('errDuplicate')); return;
    }
    // Store baseName for TLD-agnostic matching in background
    sites.push({ domain: raw, baseName: extractBaseName(raw), limitMinutes: limit });
    if (limit === 0 && !blockedSites.includes(raw)) blockedSites.push(raw);
  }

  await saveAndSync();
  hideModal();
}

async function deleteSite(domain) {
  if (!editUnlocked) return;
  sites        = sites.filter(s => s.domain !== domain);
  blockedSites = blockedSites.filter(d => d !== domain);
  await saveAndSync();
}

async function saveAndSync() {
  await chrome.storage.local.set({ sites, blockedSites });
  try { await chrome.runtime.sendMessage({ type: 'SYNC_RULES' }); } catch (_) {}
  await loadData();
  render();
}

// ─── Tick loop ────────────────────────────────────────────────────────────────
function startTickLoop() {
  tickInterval = setInterval(async () => {
    await loadData();
    render();
  }, 1000);
}

// ─── Utilities ────────────────────────────────────────────────────────────────
function getToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// Extract core name from domain, ignoring subdomains and TLD.
// Must match the logic in background.js extractBaseName().
function extractBaseName(hostname) {
  if (!hostname) return '';
  let h = hostname.toLowerCase().replace(/^(www|m|mobile|web|app)\./i, '');
  const parts = h.split('.');
  if (parts.length < 2) return h;
  const compound = [
    'co.uk','co.jp','co.nz','co.za','co.in','co.id',
    'com.au','com.pl','com.br','com.mx','com.ar','com.sg',
    'org.uk','net.au','me.uk','gov.uk','ac.uk','edu.pl',
  ];
  const last2 = parts.slice(-2).join('.');
  if (compound.includes(last2) && parts.length >= 3) return parts[parts.length - 3];
  return parts[parts.length - 2];
}

function formatTimeSec(sec) {
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatMin(min) {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60), m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatCountdown(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function showToast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2500);
}

// ─── Event listeners ──────────────────────────────────────────────────────────
addSiteBtn.addEventListener('click', openAddModal);
langToggle.addEventListener('click', toggleLang);
focusBtn.addEventListener('click', activateFocusMode);
focusSettingsBtn.addEventListener('click', toggleFocusSettings);
saveFocusDurationBtn.addEventListener('click', saveFocusDurationFn);
saveBtn.addEventListener('click', handleSave);
cancelBtn.addEventListener('click', hideModal);
modalClose.addEventListener('click', hideModal);
modalOverlay.addEventListener('click', e => { if (e.target === modalOverlay) hideModal(); });

limitInput.addEventListener('keydown',         e => { if (e.key === 'Enter') handleSave(); });
domainInput.addEventListener('keydown',        e => { if (e.key === 'Enter') limitInput.focus(); });
focusDurationInput.addEventListener('keydown', e => { if (e.key === 'Enter') saveFocusDurationFn(); });

window.addEventListener('unload', () => {
  if (tickInterval)   clearInterval(tickInterval);
  if (unlockInterval) clearInterval(unlockInterval);
});

// ─── Boot ─────────────────────────────────────────────────────────────────────
init();
