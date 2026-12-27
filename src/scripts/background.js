'use strict';

// Load shared pure helpers. In the Chrome service worker importScripts()
// resolves relative to this file (src/scripts/). Firefox loads it via the
// manifest background.scripts array instead, so guard against double-load.
if (typeof countryUtils === 'undefined' && typeof importScripts === 'function') {
  importScripts('lib/country-utils.js');
}

const has = Object.prototype.hasOwnProperty;

// Curated remote channel blocklist + harvested channelId->country cache.
let remoteBlocklist = { channels: [], fetchedAt: 0 };
let channelCountryMap = {};
// Learned country names are in YouTube's display language, usually the browser's.
const resolveCountry = countryUtils.createCountryResolver(navigator.languages);
const unicodeBoundry = "[ \n\r\t!@#$%^&*()_\\-=+\\[\\]\\\\\\|;:'\",\\.\\/<>\\?`~:]+";
const ports = {};
let enabled = true;
let initStorage = false;
let compiledStorage;
let storage = {
  filterData: {
    videoId: [],
    channelId: [],
    channelName: [],
    comment: [],
    title: [],
    blockedCountries: [],
    unmatchedCountries: [],
    vidLength: [null, null],
    javascript: "",
    percentWatchedHide: null
  },
  options: {
    trending: false,
    mixes: false,
    shorts: false,
    movies: false,
    suggestions_only: false,
    autoplay: false,
    enable_javascript: false,
    block_message: "",
    block_feedback: false,
    disable_db_normalize: false,
    disable_you_there: false,
    disable_on_history: false
  },
};

const utils = {
  compileRegex(entriesArr, type) {
    if (!(entriesArr instanceof Array)) {
      return undefined;
    }
    // empty dataset
    if (entriesArr.length === 1 && entriesArr[0] === '') return [];

    // skip empty and comments lines
    const filtered = [...new Set(entriesArr.filter(x => !(!x || x === '' || x.startsWith('//'))))];

    return filtered.map((v) => {
      v = v.trim();

      // unique id
      if (['channelId', 'videoId'].includes(type)) {
        return [`^${v}$`, ''];
      }

      // raw regex
      const parts = /^\/(.*)\/(.*)$/.exec(v);
      if (parts !== null) {
        return [parts[1], parts[2]];
      }

      // regular keyword
      return ['(^|' + unicodeBoundry + ')(' +
        v.replace(/[\\^$*+?.()|[\]{}]/g, '\\$&') +
        ')(' + unicodeBoundry + '|$)', 'i'];
    });
  },

  // Channel IDs to block in addition to the user's own channelId filter:
  // the curated remote blocklist + channels declaring a blocked country.
  extraChannelIds(data) {
    const ids = new Set(remoteBlocklist.channels || []);
    countryUtils.blockedChannelIdsByCountry(
      channelCountryMap, data.filterData.blockedCountries, resolveCountry)
      .forEach(id => ids.add(id));
    return [...ids];
  },

  compileAll(data) {
    const sendData = { filterData: {}, options: data.options };

    // compile regex props
    ['title', 'channelName', 'channelId', 'videoId', 'comment'].forEach((p) => {
      const dataArr = this.compileRegex(data.filterData[p], p);
      if (dataArr) {
        sendData.filterData[p] = dataArr;
      }
    });

    sendData.filterData.vidLength = data.filterData.vidLength;
    sendData.filterData.javascript = data.filterData.javascript;

    // Append curated + country-derived channel IDs as exact-match regexes,
    // reusing the existing channelId filter engine in inject.js.
    const extraIds = this.extraChannelIds(data);
    if (extraIds.length > 0) {
      sendData.filterData.channelId = (sendData.filterData.channelId || [])
        .concat(extraIds.map(id => [`^${id}$`, '']));
    }

    return sendData;
  },

  sendFilters(port) {
    port.postMessage({ type: 'filtersData', data: { storage, compiledStorage, enabled } });
  },

  sendFiltersToAll() {
    Object.keys(ports).forEach((p) => {
      try {
        ports[p].postMessage({ type: 'filtersData', data: { storage, compiledStorage, enabled } });
      } catch (e) {
        console.error('Where are you my child?');
      }
    });
  },

  sendReloadToAll() {
    Object.keys(ports).forEach((p) => {
      try {
        ports[p].postMessage({ type: 'reloadRequired'});
      } catch (e) {
        console.error('Where are you my child?');
      }
    });
  }
};

const BLOCKLIST_URL =
  'https://raw.githubusercontent.com/Sitric1/channel-blocklist/main/blocklist.txt';
const BLOCKLIST_TTL = 24 * 60 * 60 * 1000; // re-fetch at most once per day

// Fetch the curated channel blocklist, store it, recompile and rebroadcast.
async function fetchRemoteBlocklist(force = false) {
  const now = Date.now();
  if (!force && remoteBlocklist.fetchedAt
      && (now - remoteBlocklist.fetchedAt) < BLOCKLIST_TTL) {
    return remoteBlocklist;
  }
  try {
    const resp = await fetch(BLOCKLIST_URL, { cache: 'no-cache' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const channels = countryUtils.parseBlocklistText(await resp.text());
    remoteBlocklist = { channels, fetchedAt: now };
    await chrome.storage.local.set({ remoteBlocklist });
    compiledStorage = utils.compileAll(storage);
    utils.sendFiltersToAll();
  } catch (e) {
    console.error('BlockTube: remote blocklist fetch failed', e);
  }
  return remoteBlocklist;
}

// Record a harvested channelId->country pair into the persistent cache.
// `data.country` is a country name string, or null meaning "checked, no
// location" (so we stop re-harvesting that channel).
function recordChannelCountry(data) {
  if (!data || !data.channelId) return;
  const prev = channelCountryMap[data.channelId];
  const next = data.country || null;
  // Never downgrade a known country back to null.
  if (prev != null && next === null) return;
  if (prev === next) return; // no change -> no recompile
  channelCountryMap[data.channelId] = next;
  chrome.storage.local.set({ channelCountryMap });
  compiledStorage = utils.compileAll(storage);
  utils.sendFiltersToAll();
}

chrome.storage.local.get(
  ['storageData', 'enabled', 'remoteBlocklist', 'channelCountryMap'], (data) => {
  if (Object.hasOwn(data, 'remoteBlocklist')) {
    remoteBlocklist = data.remoteBlocklist;
  }
  if (Object.hasOwn(data, 'channelCountryMap')) {
    channelCountryMap = data.channelCountryMap;
  }
  if (data !== undefined && Object.keys(data).length > 0 && data.storageData) {
    storage = data.storageData;
    // Upgrade from typed country names to country codes.
    if (has.call(storage.filterData, 'country')) {
      storage.filterData = countryUtils.migrateCountryFilter(storage.filterData, resolveCountry);
      chrome.storage.local.set({ storageData: storage });
    }
  }
  compiledStorage = utils.compileAll(storage);
  if (Object.hasOwn(data, 'enabled')) {
    enabled = data.enabled
  }
  initStorage = true;
  utils.sendFiltersToAll();
  fetchRemoteBlocklist();

  chrome.runtime.onConnect.addListener((port) => {
    port.onDisconnect.addListener((port) => {
        const key = port.sender.contextId || port.sender.frameId;
        delete ports[key];
    });
    const key = port.sender.contextId || port.sender.frameId;
    ports[key] = port;
    port.onMessage.addListener((msg) => {
      switch (msg.type) {
        case 'contextBlock': {
          storage.filterData[msg.data.type].push(...msg.data.entries);
          chrome.storage.local.set({storageData: storage});
          break;
        }
        case 'channelCountry': {
          recordChannelCountry(msg.data);
          break;
        }
      }
    });
    utils.sendFilters(port);
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (has.call(changes, 'storageData')) {
      storage = changes.storageData.newValue;
      compiledStorage = utils.compileAll(changes.storageData.newValue);
      utils.sendFiltersToAll();
    }
    if (has.call(changes, 'enabled')) {
      enabled = changes.enabled.newValue;
      utils.sendFiltersToAll();
    }
  });

});

chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === chrome.runtime.OnInstalledReason.UPDATE) {
    utils.sendReloadToAll();
  }
});

// Messages from the options page (not a content script, so not a port).
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;
  if (msg.type === 'updateBlocklist') {
    fetchRemoteBlocklist(true).then((rb) => sendResponse({
      channels: rb.channels.length, fetchedAt: rb.fetchedAt,
    }));
    return true; // async sendResponse
  }
  if (msg.type === 'getBlocklistInfo') {
    sendResponse({
      channels: remoteBlocklist.channels.length,
      fetchedAt: remoteBlocklist.fetchedAt,
    });
    return false;
  }
  return false;
});