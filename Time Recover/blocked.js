// blocked.js — Time Recover Extension v5

const BLOCKED_TRANSLATIONS = {
  pl: {
    timeTitle:    'Czas minął!',
    subtitle:     'Osiągnąłeś dzienny limit dla',
    focusTitle:   'Tryb skupienia',
    focusSubtitle:'Ta strona jest tymczasowo zablokowana',
    spent:        'Spędzono',
    limit:        'Limit',
    resetsIn:     'Reset za',
    alwaysText:   'Ta strona jest zawsze zablokowana',
    timeMessage:  'Wróć jutro i spędź ten czas na czymś znaczącym.',
    focusMessage: 'Jesteś w trybie skupienia — wróć do pracy! Strona będzie dostępna po zakończeniu trybu skupienia.',
    back:         'Wróć',
    focusActive:  s => `Tryb skupienia aktywny — pozostało ${s}`,
    focusEnded:   'Tryb skupienia zakończony — odśwież stronę.',
    blockedTitle: d => `Zablokowano: ${d} – Time Recover`,
  },
  en: {
    timeTitle:    "Time's up!",
    subtitle:     "You've reached your daily limit for",
    focusTitle:   'Focus mode',
    focusSubtitle:'This site is temporarily blocked',
    spent:        'Time spent',
    limit:        'Limit',
    resetsIn:     'Resets in',
    alwaysText:   'This site is always blocked',
    timeMessage:  'Come back tomorrow and spend that time on something meaningful.',
    focusMessage: "You're in focus mode — get back to work! This site will be available when focus mode ends.",
    back:         'Go back',
    focusActive:  s => `Focus mode active — ${s} remaining`,
    focusEnded:   'Focus mode ended — refresh the page.',
    blockedTitle: d => `Blocked: ${d} – Time Recover`,
  }
};

const QUOTES = {
  pl: [
    '"Czas to jedyna rzecz, której nie można odzyskać." — Warren Buffett',
    '"Zarządzanie czasem jest zarządzaniem życiem." — Alan Lakein',
    '"Skoncentruj się na byciu produktywnym zamiast zajętym." — Tim Ferriss',
    '"Najlepszą inwestycją jest inwestycja w siebie." — Warren Buffett',
    '"Zrób dziś to, co inni nie chcą, a jutro będziesz żył tak, jak inni nie mogą."',
    '"Każda minuta wydana na planowanie oszczędza dziesięć minut pracy." — Brian Tracy',
  ],
  en: [
    '"Time is the only resource you can\'t get back." — Warren Buffett',
    '"Time management is life management." — Alan Lakein',
    '"Focus on being productive instead of busy." — Tim Ferriss',
    '"The best investment you can make is in yourself." — Warren Buffett',
    '"Do today what others won\'t, so tomorrow you can do what others can\'t."',
    '"Every minute spent planning saves ten minutes of work." — Brian Tracy',
  ]
};

document.getElementById('backBtn').addEventListener('click', () => history.back());

(async function init() {
  // Load language preference alongside site data
  const data    = await chrome.storage.local.get(['sites', 'usage', 'focusModeUntil', 'lang']);
  const lang    = data.lang || 'pl';
  const T       = BLOCKED_TRANSLATIONS[lang] || BLOCKED_TRANSLATIONS.pl;
  const quotes  = QUOTES[lang] || QUOTES.pl;

  const params  = new URLSearchParams(window.location.search);
  const domain  = params.get('domain') || '—';
  const reason  = params.get('reason') || 'time';
  const isFocus = reason === 'focus';

  // Apply base translations
  document.getElementById('domainChip').textContent = domain;
  document.title = T.blockedTitle(domain);
  document.getElementById('quote').textContent = quotes[Math.floor(Math.random() * quotes.length)];
  document.getElementById('backBtn').textContent = T.back;

  if (isFocus) {
    document.getElementById('title').textContent    = T.focusTitle;
    document.getElementById('subtitle').textContent = T.focusSubtitle;
    document.getElementById('message').textContent  = T.focusMessage;
  } else {
    document.getElementById('title').textContent    = T.timeTitle;
    document.getElementById('subtitle').textContent = T.subtitle;
    document.getElementById('message').textContent  = T.timeMessage;
  }

  // Stats labels
  const statLabels = document.querySelectorAll('.stat-label');
  if (statLabels[0]) statLabels[0].textContent = T.spent;
  if (statLabels[1]) statLabels[1].textContent = T.limit;
  if (statLabels[2]) statLabels[2].textContent = T.resetsIn;

  // Data-driven content
  const sites      = data.sites      || [];
  const usage      = data.usage      || {};
  const focusUntil = data.focusModeUntil || 0;
  const focusActive= focusUntil > Date.now();

  // Find site — match by domain key OR by base name (TLD-agnostic)
  const site = sites.find(s => {
    if (s.domain === domain) return true;
    const base = extractBaseName(domain);
    return base.length > 0 && base === (s.baseName || extractBaseName(s.domain));
  });

  if (isFocus && focusActive) {
    document.getElementById('stats').style.display  = 'none';
    document.querySelector('.progress-wrap').style.display = 'none';

    const alwaysEl = document.getElementById('alwaysBlocked');
    alwaysEl.classList.remove('hidden');
    alwaysEl.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
        <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2"/>
        <path d="M3 12h3M18 12h3M12 3v3M12 18v3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
      </svg>
      <span id="focusCountdownWrap"></span>
    `;
    renderFocusCountdown(T, focusUntil);
    setInterval(() => renderFocusCountdown(T, focusUntil), 1000);

  } else if (site) {
    const today    = getToday();
    const usedSec  = (usage[today]?.[site.domain]) || 0;
    const usedMin  = Math.floor(usedSec / 60);
    const limitMin = site.limitMinutes;

    if (limitMin === 0) {
      document.getElementById('stats').style.display  = 'none';
      document.querySelector('.progress-wrap').style.display = 'none';
      const alwaysEl = document.getElementById('alwaysBlocked');
      alwaysEl.classList.remove('hidden');
      alwaysEl.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" width="14" height="14">
          <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" stroke-width="2"/>
          <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" stroke-width="2"/>
        </svg>
        ${T.alwaysText}
      `;
    } else {
      const pct = Math.min(100, Math.round((usedSec / (limitMin * 60)) * 100));
      document.getElementById('statUsed').textContent  = formatMinutes(usedMin, lang);
      document.getElementById('statLimit').textContent = formatMinutes(limitMin, lang);
      document.getElementById('statReset').textContent = timeUntilMidnight();
      document.getElementById('progressFill').style.width = pct + '%';
      document.getElementById('progressPct').textContent  = pct + '%';
    }
  } else {
    document.getElementById('stats').style.display  = 'none';
    document.querySelector('.progress-wrap').style.display = 'none';
  }

  // Auto-update reset timer every minute
  setInterval(() => {
    const el = document.getElementById('statReset');
    if (el) el.textContent = timeUntilMidnight();
  }, 60000);
})();

function renderFocusCountdown(T, until) {
  const el = document.getElementById('focusCountdownWrap');
  if (!el) return;
  const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
  if (remaining <= 0) {
    el.textContent = T.focusEnded;
    return;
  }
  const m = Math.floor(remaining / 60), s = remaining % 60;
  const fmt = `${m}:${String(s).padStart(2, '0')}`;
  el.textContent = T.focusActive(fmt);
}

// Must match extractBaseName() in background.js and popup.js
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

function getToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function formatMinutes(min, lang) {
  if (lang === 'en') {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60), m = min % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function timeUntilMidnight() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diff = Math.floor((midnight - now) / 1000);
  const h = Math.floor(diff / 3600), m = Math.floor((diff % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m} min`;
}
