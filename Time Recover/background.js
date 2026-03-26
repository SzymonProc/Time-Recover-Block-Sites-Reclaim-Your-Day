// background.js — Time Recover Extension — Service Worker v5
// Time counting: heartbeat from content.js (5s intervals, only when tab visible).
// Domain matching: TLD-agnostic via extractBaseName().

const ALARM        = 'time-recover-tick';
const ALARM_PERIOD = 1;     // minutes — for daily reset + focus expiry only
const MAX_HB_SEC   = 10;    // ignore heartbeats claiming more than this

let _hbLock = false; // prevents concurrent heartbeats from double-counting

// ─── Top-level listeners ──────────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener(onInstalled);
chrome.runtime.onStartup.addListener(onStartup);
chrome.alarms.onAlarm.addListener(onAlarm);
chrome.tabs.onUpdated.addListener(onTabUpdated);
chrome.runtime.onMessage.addListener(onMessage);

// ─── Init ─────────────────────────────────────────────────────────────────────
async function onInstalled() {
  const d = await chrome.storage.local.get(['sites']);
  if (!d.sites) await chrome.storage.local.set(freshState());
  setupAlarm();
  await checkDailyReset();
  await syncBlockingRules();
}

async function onStartup() {
  setupAlarm();
  await checkDailyReset();
  await syncBlockingRules();
}

function freshState() {
  return {
    sites: [], usage: {}, blockedSites: [],
    lastReset: getToday(), focusModeUntil: 0, focusDuration: 25, lang: 'pl',
  };
}

function setupAlarm() {
  chrome.alarms.get(ALARM, alarm => {
    if (!alarm) chrome.alarms.create(ALARM, { periodInMinutes: ALARM_PERIOD });
  });
}

// ─── Alarm ────────────────────────────────────────────────────────────────────
async function onAlarm(alarm) {
  if (alarm.name !== ALARM) return;
  await checkDailyReset();
  await checkFocusModeExpiry();
}

// ─── Tab updated — immediate redirect check ───────────────────────────────────
async function onTabUpdated(tabId, changeInfo, tab) {
  if (changeInfo.status === 'loading' && tab.url && !tab.url.startsWith('chrome-extension://')) {
    await maybeRedirect(tabId, tab.url);
  }
}

// ─── Messages ─────────────────────────────────────────────────────────────────
function onMessage(message, sender, sendResponse) {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch(e => sendResponse({ error: e.message }));
  return true;
}

async function handleMessage(message, sender) {
  switch (message.type) {

    // ── Heartbeat from content script ──────────────────────────────────────
    case 'HEARTBEAT': {
      const tabUrl = sender?.tab?.url;
      if (!tabUrl || tabUrl.startsWith('chrome-extension://')) return { ok: false };

      const domain = await getTrackedDomain(tabUrl);
      if (!domain) return { ok: false };

      if (_hbLock) return { ok: false };
      _hbLock = true;
      try {
        const interval = Math.min(message.interval || 5, MAX_HB_SEC);
        const d = await chrome.storage.local.get(['usage', 'sites', 'blockedSites', 'focusModeUntil']);

        const result = addTimeToUsage(domain, interval, d);
        await chrome.storage.local.set(result.updates);

        if (result.limitExceeded) {
          await syncBlockingRules();
          await redirectTabsForDomain(domain, 'time');
        }
      } finally {
        _hbLock = false;
      }
      return { ok: true };
    }

    case 'SYNC_RULES':
      await syncBlockingRules();
      return { success: true };

    case 'ACTIVATE_FOCUS': {
      const { until } = message;
      await chrome.storage.local.set({ focusModeUntil: until });
      await syncBlockingRules();
      const d = await chrome.storage.local.get('sites');
      for (const site of (d.sites || [])) {
        await redirectTabsForDomain(site.domain, 'focus');
      }
      return { success: true };
    }

    // Internal: called when focus timer expires
    case 'DEACTIVATE_FOCUS':
      await chrome.storage.local.set({ focusModeUntil: 0 });
      await syncBlockingRules();
      return { success: true };

    default:
      return { error: 'Unknown message type' };
  }
}

// ─── Time math ────────────────────────────────────────────────────────────────
function addTimeToUsage(domain, elapsed, storageData) {
  const today = getToday();
  const usage  = JSON.parse(JSON.stringify(storageData.usage || {}));
  if (!usage[today]) usage[today] = {};
  usage[today][domain] = (usage[today][domain] || 0) + elapsed;

  const sites        = storageData.sites || [];
  const blockedSites = [...(storageData.blockedSites || [])];
  const site         = sites.find(s => s.domain === domain);

  if (site?.limitMinutes > 0) {
    const limitSec = site.limitMinutes * 60;
    if (usage[today][domain] >= limitSec && !blockedSites.includes(domain)) {
      blockedSites.push(domain);
      return { updates: { usage, blockedSites }, limitExceeded: true };
    }
  }
  return { updates: { usage }, limitExceeded: false };
}

// ─── TLD-agnostic domain matching ─────────────────────────────────────────────
//
// extractBaseName("tiktok.com")  → "tiktok"
// extractBaseName("tiktok.pl")   → "tiktok"
// extractBaseName("m.youtube.com") → "youtube"
// extractBaseName("bbc.co.uk")   → "bbc"
//
function extractBaseName(hostname) {
  if (!hostname) return '';
  let h = hostname.toLowerCase()
    .replace(/^(www|m|mobile|web|app)\./i, '');
  const parts = h.split('.');
  if (parts.length < 2) return h;

  // Compound second-level TLDs (e.g. co.uk, com.pl, com.au …)
  const compound = [
    'co.uk','co.jp','co.nz','co.za','co.in','co.id',
    'com.au','com.pl','com.br','com.mx','com.ar','com.sg',
    'org.uk','net.au','me.uk','gov.uk','ac.uk','edu.pl',
  ];
  const last2 = parts.slice(-2).join('.');
  if (compound.includes(last2) && parts.length >= 3) {
    return parts[parts.length - 3];
  }
  return parts[parts.length - 2];
}

// Returns true if the given URL hostname belongs to the stored site record.
// Checks: exact domain, subdomain match, AND TLD-agnostic base name match.
function siteMatchesHostname(site, hostname) {
  const stored = site.domain;
  if (hostname === stored || hostname.endsWith('.' + stored)) return true;
  const urlBase  = extractBaseName(hostname);
  const siteBase = site.baseName || extractBaseName(stored);
  return urlBase.length > 0 && urlBase === siteBase;
}

function getDomainFromUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return null; }
}

async function getTrackedDomain(url) {
  const hostname = getDomainFromUrl(url);
  if (!hostname) return null;
  const d    = await chrome.storage.local.get('sites');
  const site = (d.sites || []).find(s => siteMatchesHostname(s, hostname));
  return site?.domain || null;
}

// ─── Blocking / redirecting ───────────────────────────────────────────────────
async function maybeRedirect(tabId, url) {
  try {
    const d = await chrome.storage.local.get(['blockedSites', 'sites', 'usage', 'focusModeUntil']);
    const hostname = getDomainFromUrl(url);
    if (!hostname) return;

    const site = (d.sites || []).find(s => siteMatchesHostname(s, hostname));
    if (!site) return;

    const today       = getToday();
    const usedSec     = (d.usage?.[today]?.[site.domain]) || 0;
    const focusActive = (d.focusModeUntil || 0) > Date.now();

    const blocked =
      site.limitMinutes === 0
      || (d.blockedSites || []).includes(site.domain)
      || (site.limitMinutes > 0 && usedSec >= site.limitMinutes * 60)
      || focusActive;

    if (blocked) {
      const reason = focusActive && usedSec < (site.limitMinutes || 1) * 60 ? 'focus' : 'time';
      chrome.tabs.update(tabId, {
        url: chrome.runtime.getURL('blocked.html') +
          `?domain=${encodeURIComponent(site.domain)}&reason=${reason}`
      }).catch(() => {});
    }
  } catch (_) {}
}

async function redirectTabsForDomain(domain, reason = 'time') {
  try {
    const d    = await chrome.storage.local.get('sites');
    const site = (d.sites || []).find(s => s.domain === domain);
    if (!site) return;

    const tabs = await chrome.tabs.query({});
    const base = chrome.runtime.getURL('blocked.html');
    for (const tab of tabs) {
      if (!tab.url || tab.url.startsWith('chrome-extension://')) continue;
      const hostname = getDomainFromUrl(tab.url);
      if (hostname && siteMatchesHostname(site, hostname)) {
        chrome.tabs.update(tab.id, {
          url: `${base}?domain=${encodeURIComponent(domain)}&reason=${reason}`
        }).catch(() => {});
      }
    }
  } catch (_) {}
}

async function syncBlockingRules() {
  try {
    const d = await chrome.storage.local.get(
      ['sites', 'blockedSites', 'usage', 'focusModeUntil']
    );
    const today       = getToday();
    const focusActive = (d.focusModeUntil || 0) > Date.now();

    // Map baseName → { domain, baseName, reason } — deduplicated by baseName
    const toBlock = new Map();

    const addRule = (site, reason) => {
      const baseName = site.baseName || extractBaseName(site.domain);
      if (baseName && !toBlock.has(baseName)) {
        toBlock.set(baseName, { domain: site.domain, baseName, reason });
      }
    };

    for (const site of (d.sites || [])) {
      if (site.limitMinutes === 0) {
        addRule(site, 'time');
      } else if (site.limitMinutes > 0) {
        const used = (d.usage?.[today]?.[site.domain]) || 0;
        if (used >= site.limitMinutes * 60) addRule(site, 'time');
      }
      if ((d.blockedSites || []).includes(site.domain)) addRule(site, 'time');
      if (focusActive) {
        const existing = toBlock.get(site.baseName || extractBaseName(site.domain));
        if (!existing) addRule(site, 'focus');
      }
    }

    await updateDnrRules([...toBlock.values()]);
  } catch (e) {
    console.error('[TimeRecover] syncBlockingRules:', e);
  }
}

async function updateDnrRules(blockItems) {
  try {
    const existing = await chrome.declarativeNetRequest.getDynamicRules();
    const base     = chrome.runtime.getURL('blocked.html');

    const addRules = blockItems.map(({ domain, baseName, reason }, i) => ({
      id: i + 1,
      priority: 1,
      action: {
        type: 'redirect',
        redirect: {
          url: `${base}?domain=${encodeURIComponent(domain)}&reason=${reason || 'time'}`
        }
      },
      // ||baseName. matches baseName.com, baseName.pl, sub.baseName.com etc.
      condition: { urlFilter: `||${baseName}.`, resourceTypes: ['main_frame'] }
    }));

    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map(r => r.id),
      addRules
    });
  } catch (e) {
    console.error('[TimeRecover] updateDnrRules:', e);
  }
}

// ─── Focus mode expiry ────────────────────────────────────────────────────────
async function checkFocusModeExpiry() {
  const d     = await chrome.storage.local.get(['focusModeUntil']);
  const until = d.focusModeUntil || 0;
  if (until > 0 && until <= Date.now()) {
    await chrome.storage.local.set({ focusModeUntil: 0 });
    await syncBlockingRules();
  }
}

// ─── Daily reset ──────────────────────────────────────────────────────────────
async function checkDailyReset() {
  const d = await chrome.storage.local.get(['lastReset', 'sites']);
  if (d.lastReset === getToday()) return;

  const permanentlyBlocked = (d.sites || [])
    .filter(s => s.limitMinutes === 0).map(s => s.domain);

  await chrome.storage.local.set({
    lastReset: getToday(),
    blockedSites: permanentlyBlocked
  });
  await syncBlockingRules();
}

// ─── Utilities ────────────────────────────────────────────────────────────────
// Returns YYYY-MM-DD in the user's LOCAL timezone (not UTC).
function getToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
