/**
 * Smart Display Meja — API (Google Apps Script)
 * Mengirim data jam sholat, cuaca, agenda (Notion Calendar), to-do (Notion Tasks)
 * sebagai JSON ke aplikasi PWA di tablet.
 *
 * Setup:
 * 1. Project Settings > Time zone = (GMT+07:00) Jakarta
 * 2. Script Properties: NOTION_TOKEN = API token connection Notion
 * 3. Jalankan generateAppKey() sekali, salin kunci dari Execution log.
 * 4. Jalankan testSetup() untuk cek semua sumber data.
 * 5. Deploy > Web app, Execute as: Me, Who has access: Anyone.
 */

const CONFIG = {
  // Lokasi default: dipakai kalau tablet belum memberi izin lokasi atau GPS gagal
  LOCATION_NAME: 'Potorono, Bantul',
  LAT: -7.8360,
  LON: 110.4170,
  TIMEZONE: 'Asia/Jakarta',
  PRAYER_METHOD: 20,     // Aladhan method 20 = Kemenag RI

  NOTION_VERSION: '2022-06-28',

  // Database "Calendar" di Second Brain Dashboard
  EVENTS_DB_ID: 'd889570a4f4a4a0192e5a3b617c04c20',
  EVENTS_PROP_TITLE: 'Event',
  EVENTS_PROP_DATE: 'Date',
  EVENTS_PROP_LOCATION: 'Location',
  EVENTS_PROP_DONE: 'DONE',                 // checkbox selesai
  EVENTS_PROP_STATUS: 'Select',             // kolom status (tipe Status)
  EVENTS_STATUS_DONE: 'Done',
  EVENTS_STATUS_NEW: 'Not started',         // status agenda yang ditambah dari tablet
  MAX_EVENTS: 20,

  // Database "Tasks" di Second Brain Dashboard
  TASKS_DB_ID: '561a7a5026374ed9b7e382d8fe24e147',
  TASKS_PROP_TITLE: 'Task',
  TASKS_PROP_DATE: 'Date',
  TASKS_PROP_STATUS: 'Status',              // tipe Status
  TASKS_NEW_VALUE: 'Not Started',           // status tugas yang ditambah dari tablet
  TASKS_DONE_VALUE: 'Completed',            // diset saat dicentang di layar
  TASKS_HIDDEN_VALUES: ['Completed', 'Cancelled'], // tidak ditampilkan
  MAX_TODOS: 20,

  // Database "Quotes Smart Display" di Second Brain Dashboard
  QUOTES_DB_ID: '42f04d337c8a8159881ad53c39cf6e54',
  QUOTES_PROP_TEXT: 'Quote',
  QUOTES_PROP_SOURCE: 'Sumber',
  QUOTES_PROP_ACTIVE: 'Aktif',
};

/**
 * Daftar ayat untuk teks harian (nomor surah, nomor ayat). Teks dan terjemahan
 * diambil dari api.quran.gading.dev (sumber terjemahan: quran.kemenag.go.id).
 * Tambah atau hapus sesuka hati.
 */
const AYAT_LIST = [
  [94, 5], [94, 6], [2, 286], [13, 11], [2, 153], [3, 139], [65, 3], [2, 152],
  [39, 53], [65, 2], [2, 186], [29, 69], [40, 60], [16, 97], [8, 46], [20, 114],
  [3, 200], [2, 45], [2, 216], [14, 7], [93, 4], [93, 5], [9, 51], [67, 2],
];

/* ---------- Entry point (API) ---------- */

/** Semua permintaan dari PWA lewat POST, supaya kunci tidak muncul di URL. */
function doPost(e) {
  let out;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    checkKey_(body.key);
    setRequestLocation_(body);
    switch (body.action) {
      case 'data': out = { ok: true, result: getDashboardData() }; break;
      case 'complete': out = { ok: true, result: body.kind === 'event' ? completeEvent(body.id) : completeTodo(body.id) }; break;
      case 'calendar': out = { ok: true, result: getMonth_(body.month) }; break;
      case 'add': out = { ok: true, result: addItem_(body) }; break;
      default: throw new Error('Aksi tidak dikenal');
    }
  } catch (err) {
    out = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Dibuka di browser hanya untuk cek API hidup. Tidak mengirim data apa pun. */
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: 'smart-display-api' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function checkKey_(key) {
  const stored = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  if (!stored) throw new Error('APP_KEY belum dibuat. Jalankan generateAppKey() di editor.');
  if (!key || String(key) !== stored) throw new Error('unauthorized');
}

/* ---------- Lokasi per permintaan ---------- */

// Lokasi untuk permintaan yang sedang berjalan. Diisi dari GPS tablet, atau default di CONFIG.
let LOC = null;

function setRequestLocation_(body) {
  const tzOk = typeof body.tz === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2}$/.test(body.tz);
  const lat = Number(body.lat), lon = Number(body.lon);
  const gpsOk = isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);
  LOC = {
    // Dibulatkan ke 2 desimal (sekitar 1 km): cukup untuk cuaca & sholat, dan lokasi persis tidak tersimpan di mana pun
    lat: gpsOk ? Math.round(lat * 100) / 100 : CONFIG.LAT,
    lon: gpsOk ? Math.round(lon * 100) / 100 : CONFIG.LON,
    tz: tzOk ? body.tz : CONFIG.TIMEZONE,
    source: gpsOk ? 'gps' : 'default',
  };
}

function loc_() {
  return LOC || { lat: CONFIG.LAT, lon: CONFIG.LON, tz: CONFIG.TIMEZONE, source: 'default' };
}

function locKey_() {
  const l = loc_();
  return l.lat.toFixed(2) + '_' + l.lon.toFixed(2);
}

/** Nama tempat dari koordinat, pakai layanan Maps bawaan Apps Script. Disimpan 6 jam per titik. */
function getPlaceName_() {
  const l = loc_();
  if (l.source === 'default') return CONFIG.LOCATION_NAME;
  try {
    return cachedJson_('place_' + locKey_(), 6 * 3600, function () {
      const res = Maps.newGeocoder().setLanguage('id').setRegion('id').reverseGeocode(l.lat, l.lon);
      const r = (res && res.results && res.results[0]) || null;
      if (!r) return '';
      function part(type) {
        const c = r.address_components.filter(function (a) { return a.types.indexOf(type) >= 0; })[0];
        return c ? c.long_name : '';
      }
      const area = part('administrative_area_level_4') || part('administrative_area_level_3') || part('locality') || part('sublocality');
      const city = (part('administrative_area_level_2') || part('locality')).replace(/^(Kabupaten|Kota)\s+/i, '');
      const name = [area, city].filter(function (x, i, arr) { return x && arr.indexOf(x) === i; }).join(', ');
      return name || String(r.formatted_address || '').split(',').slice(0, 2).join(',').trim();
    }) || 'Lokasi saat ini';
  } catch (e) {
    console.error('Reverse geocode gagal: ' + e.message);
    return 'Lokasi saat ini';
  }
}

/** Jalankan sekali dari editor. Kunci baru langsung membuat kunci lama tidak berlaku. */
function generateAppKey() {
  const key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('APP_KEY', key);
  console.log('APP_KEY baru (salin ke aplikasi di tablet): ' + key);
}

/** Data lengkap untuk satu kali refresh layar. Tiap sumber dibungkus terpisah. */
function getDashboardData() {
  return {
    generatedAt: new Date().toISOString(),
    location: getPlaceName_(),
    locationSource: loc_().source,
    timezone: loc_().tz,
    weather: safe_(getWeather_),
    prayer: safe_(getPrayer_),
    agenda: safe_(getAgenda_),
    todos: safe_(getTodos_),
    daily: safe_(getDaily_),
  };
}

/** Dipanggil saat to-do dicentang di layar: status Notion jadi Completed. */
function completeTodo(pageId) {
  if (!/^[0-9a-f-]{32,36}$/i.test(String(pageId))) throw new Error('ID tugas tidak valid');
  const properties = {};
  properties[CONFIG.TASKS_PROP_STATUS] = { status: { name: CONFIG.TASKS_DONE_VALUE } };
  notionFetch_('/pages/' + pageId, 'patch', { properties: properties });
  return true;
}

/** Dipanggil saat agenda dicentang di layar: DONE dicentang dan status jadi Done. */
function completeEvent(pageId) {
  if (!/^[0-9a-f-]{32,36}$/i.test(String(pageId))) throw new Error('ID agenda tidak valid');
  const properties = {};
  properties[CONFIG.EVENTS_PROP_DONE] = { checkbox: true };
  properties[CONFIG.EVENTS_PROP_STATUS] = { status: { name: CONFIG.EVENTS_STATUS_DONE } };
  notionFetch_('/pages/' + pageId, 'patch', { properties: properties });
  return true;
}

/* ---------- Kalender sebulan & tambah dari tablet ---------- */

/** Tanggal lokal (yyyy-MM-dd) dari tanggal Notion. Waktu berzona UTC dikonversi dulu supaya harinya tidak meleset. */
function dayOf_(iso, tz) {
  if (!iso) return '';
  return iso.length <= 10 ? iso : Utilities.formatDate(new Date(iso), tz, 'yyyy-MM-dd');
}

function queryAll_(dbId, body) {
  let results = [], cursor = null, pages = 0;
  do {
    const b = Object.assign({ page_size: 100 }, body);
    if (cursor) b.start_cursor = cursor;
    const j = notionFetch_('/databases/' + dbId + '/query', 'post', b);
    results = results.concat(j.results);
    cursor = j.has_more ? j.next_cursor : null;
  } while (cursor && ++pages < 5);
  return results;
}

/** Semua agenda dan tugas dalam satu bulan, termasuk yang sudah selesai. month = 'yyyy-MM'. */
function getMonth_(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month))) throw new Error('Bulan tidak valid');
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5));
  const iso = function (d) { return d.toISOString().slice(0, 10); };
  const from = iso(new Date(Date.UTC(y, m - 2, 1)));   // mundur sebulan: agenda beberapa hari yang masih berjalan
  const taskFrom = iso(new Date(Date.UTC(y, m - 1, 0)));
  const to = iso(new Date(Date.UTC(y, m, 1)));
  const range = function (prop, a) {
    return [{ property: prop, date: { on_or_after: a } }, { property: prop, date: { on_or_before: to } }];
  };
  const events = queryAll_(CONFIG.EVENTS_DB_ID, { filter: { and: range(CONFIG.EVENTS_PROP_DATE, from) } }).map(function (page) {
    const p = page.properties || {};
    const d = (p[CONFIG.EVENTS_PROP_DATE] || {}).date || {};
    const st = (p[CONFIG.EVENTS_PROP_STATUS] || {}).status || {};
    return {
      id: page.id,
      title: plainText_((p[CONFIG.EVENTS_PROP_TITLE] || {}).title) || '(tanpa judul)',
      location: plainText_((p[CONFIG.EVENTS_PROP_LOCATION] || {}).rich_text),
      start: d.start || null,
      end: d.end || null,
      done: !!(p[CONFIG.EVENTS_PROP_DONE] || {}).checkbox || st.name === CONFIG.EVENTS_STATUS_DONE,
    };
  });
  const tasks = queryAll_(CONFIG.TASKS_DB_ID, { filter: { and: range(CONFIG.TASKS_PROP_DATE, taskFrom) } }).map(function (page) {
    const p = page.properties || {};
    return {
      id: page.id,
      title: plainText_((p[CONFIG.TASKS_PROP_TITLE] || {}).title) || '(tanpa judul)',
      start: ((p[CONFIG.TASKS_PROP_DATE] || {}).date || {}).start || null,
      done: CONFIG.TASKS_HIDDEN_VALUES.indexOf(((p[CONFIG.TASKS_PROP_STATUS] || {}).status || {}).name) >= 0,
    };
  });
  return { month: month, events: events, tasks: tasks };
}

/** Tambah agenda (kind 'event') atau tugas (kind 'task') dari tablet. Perlu izin Insert content di connection Notion. */
function addItem_(body) {
  const title = String(body.title || '').trim().slice(0, 200);
  if (!title) throw new Error('Judul masih kosong');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.date))) throw new Error('Tanggal tidak valid');
  const hasTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time || ''));
  const date = hasTime
    ? { start: body.date + 'T' + body.time + ':00', time_zone: loc_().tz }
    : { start: body.date };
  const ev = body.kind === 'event';
  const properties = {};
  properties[ev ? CONFIG.EVENTS_PROP_TITLE : CONFIG.TASKS_PROP_TITLE] = { title: [{ text: { content: title } }] };
  properties[ev ? CONFIG.EVENTS_PROP_DATE : CONFIG.TASKS_PROP_DATE] = { date: date };
  properties[ev ? CONFIG.EVENTS_PROP_STATUS : CONFIG.TASKS_PROP_STATUS] = { status: { name: ev ? CONFIG.EVENTS_STATUS_NEW : CONFIG.TASKS_NEW_VALUE } };
  const page = notionFetch_('/pages', 'post', {
    parent: { database_id: ev ? CONFIG.EVENTS_DB_ID : CONFIG.TASKS_DB_ID },
    properties: properties,
  });
  return { id: page.id };
}

/** Cek data kalender bulan ini dari editor. */
function testCalendar() {
  console.log(JSON.stringify(getMonth_(Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM')), null, 2));
}

/** Cek nama tempat dari koordinat. Ganti angkanya untuk mencoba lokasi lain. */
function testLocation() {
  setRequestLocation_({ lat: -7.78, lon: 110.37, tz: 'Asia/Jakarta' });
  console.log(getPlaceName_());
}

/** Jalankan manual dari editor untuk cek semua sumber data. */
function testSetup() {
  console.log(JSON.stringify(getDashboardData(), null, 2));
}

/* ---------- Sumber data ---------- */

function getWeather_() {
  const l = loc_();
  return cachedJson_('weather_' + locKey_(), 15 * 60, function () {
    const url = 'https://api.open-meteo.com/v1/forecast'
      + '?latitude=' + l.lat + '&longitude=' + l.lon
      + '&current=temperature_2m,relative_humidity_2m,weather_code,is_day'
      + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
      + '&timezone=' + encodeURIComponent(l.tz)
      + '&forecast_days=1';
    const j = fetchJson_(url);
    return {
      temp: Math.round(j.current.temperature_2m),
      humidity: j.current.relative_humidity_2m,
      code: j.current.weather_code,
      isDay: j.current.is_day === 1,
      max: Math.round(j.daily.temperature_2m_max[0]),
      min: Math.round(j.daily.temperature_2m_min[0]),
      rainChance: j.daily.precipitation_probability_max[0],
    };
  });
}

function getPrayer_() {
  const l = loc_();
  const today = Utilities.formatDate(new Date(), l.tz, 'dd-MM-yyyy');
  return cachedJson_('prayer_' + today + '_' + locKey_() + '_' + l.tz, 6 * 3600, function () {
    const url = 'https://api.aladhan.com/v1/timings/' + today
      + '?latitude=' + l.lat + '&longitude=' + l.lon
      + '&method=' + CONFIG.PRAYER_METHOD
      + '&timezonestring=' + encodeURIComponent(l.tz);
    const d = fetchJson_(url).data;
    const t = d.timings;
    const hhmm = function (s) { return String(s).slice(0, 5); };
    return {
      times: [
        { name: 'Subuh', time: hhmm(t.Fajr) },
        { name: 'Terbit', time: hhmm(t.Sunrise), minor: true },
        { name: 'Dzuhur', time: hhmm(t.Dhuhr) },
        { name: 'Ashar', time: hhmm(t.Asr) },
        { name: 'Maghrib', time: hhmm(t.Maghrib) },
        { name: 'Isya', time: hhmm(t.Isha) },
      ],
      hijri: {
        day: Number(d.date.hijri.day),
        month: Number(d.date.hijri.month.number),
        year: d.date.hijri.year,
      },
    };
  });
}

/** Event dari database Calendar yang berlangsung hari ini (termasuk event beberapa hari yang mencakup hari ini). */
function getAgenda_() {
  const tz = loc_().tz;
  const now = new Date();
  const today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  const monthAgo = Utilities.formatDate(new Date(now.getTime() - 31 * 86400000), tz, 'yyyy-MM-dd');
  const body = {
    filter: {
      and: [
        { property: CONFIG.EVENTS_PROP_DATE, date: { on_or_before: today } },
        { property: CONFIG.EVENTS_PROP_DATE, date: { on_or_after: monthAgo } },
        { property: CONFIG.EVENTS_PROP_DONE, checkbox: { equals: false } },
        { property: CONFIG.EVENTS_PROP_STATUS, status: { does_not_equal: CONFIG.EVENTS_STATUS_DONE } },
      ],
    },
    sorts: [{ property: CONFIG.EVENTS_PROP_DATE, direction: 'ascending' }],
    page_size: 100,
  };
  const j = notionFetch_('/databases/' + CONFIG.EVENTS_DB_ID + '/query', 'post', body);

  return j.results.map(function (page) {
    const p = page.properties || {};
    const d = (p[CONFIG.EVENTS_PROP_DATE] || {}).date || {};
    const start = d.start || null;
    const end = d.end || null;
    const allDay = start ? start.length <= 10 : true;
    return {
      id: page.id,
      title: plainText_((p[CONFIG.EVENTS_PROP_TITLE] || {}).title) || '(tanpa judul)',
      location: plainText_((p[CONFIG.EVENTS_PROP_LOCATION] || {}).rich_text),
      allDay: allDay,
      start: start,
      end: end,
    };
  }).filter(function (e) {
    if (!e.start) return false;
    const startDay = dayOf_(e.start, tz);
    const endDay = e.end ? dayOf_(e.end, tz) : startDay;
    if (startDay > today) return false;               // baru mulai besok
    if (endDay < today) return false;                 // sudah lewat
    if (!e.allDay && startDay === today && endDay === today) {
      const endTime = new Date(e.end || e.start).getTime();
      const graceMs = e.end ? 0 : 60 * 60000;         // tanpa jam selesai: tampil sampai 1 jam setelah mulai
      return endTime + graceMs > now.getTime();
    }
    return true;
  }).slice(0, CONFIG.MAX_EVENTS);
}

/** Tugas belum selesai dengan tanggal hari ini atau sudah lewat. Tugas tanpa tanggal tidak ditampilkan. */
function getTodos_() {
  const today = Utilities.formatDate(new Date(), loc_().tz, 'yyyy-MM-dd');
  const filters = [{ property: CONFIG.TASKS_PROP_DATE, date: { on_or_before: today } }];
  CONFIG.TASKS_HIDDEN_VALUES.forEach(function (v) {
    filters.push({ property: CONFIG.TASKS_PROP_STATUS, status: { does_not_equal: v } });
  });
  const body = {
    filter: { and: filters },
    sorts: [{ property: CONFIG.TASKS_PROP_DATE, direction: 'ascending' }],
    page_size: CONFIG.MAX_TODOS,
  };
  const j = notionFetch_('/databases/' + CONFIG.TASKS_DB_ID + '/query', 'post', body);
  return j.results.map(function (page) {
    const p = page.properties || {};
    const date = ((p[CONFIG.TASKS_PROP_DATE] || {}).date || {}).start || null;
    return {
      id: page.id,
      title: plainText_((p[CONFIG.TASKS_PROP_TITLE] || {}).title) || '(tanpa judul)',
      date: date,
      overdue: date ? dayOf_(date, loc_().tz) < today : false,
    };
  });
}

/**
 * Teks harian: hari genap ayat, hari ganjil quote dari Notion.
 * Kalau tidak ada quote aktif, selalu ayat.
 */
function getDaily_() {
  const tz = loc_().tz;
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  return cachedJson_('daily_' + today, 6 * 3600, function () {
    const dayIndex = Math.floor(Date.parse(today + 'T00:00:00Z') / 86400000);
    const turn = Math.floor(dayIndex / 2);
    if (dayIndex % 2 === 1) {
      const quotes = getActiveQuotes_();
      if (quotes.length) {
        const q = quotes[turn % quotes.length];
        return { type: 'quote', text: q.text, source: q.source };
      }
    }
    const ref = AYAT_LIST[turn % AYAT_LIST.length];
    const d = fetchJson_('https://api.quran.gading.dev/surah/' + ref[0] + '/' + ref[1]).data;
    return {
      type: 'ayat',
      arab: d.text.arab,
      text: d.translation.id,
      source: 'QS. ' + d.surah.name.transliteration.id + ': ' + d.number.inSurah,
    };
  });
}

function getActiveQuotes_() {
  const body = {
    filter: { property: CONFIG.QUOTES_PROP_ACTIVE, checkbox: { equals: true } },
    sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
    page_size: 100,
  };
  const j = notionFetch_('/databases/' + CONFIG.QUOTES_DB_ID + '/query', 'post', body);
  return j.results.map(function (page) {
    const p = page.properties || {};
    return {
      text: plainText_((p[CONFIG.QUOTES_PROP_TEXT] || {}).title),
      source: plainText_((p[CONFIG.QUOTES_PROP_SOURCE] || {}).rich_text),
    };
  }).filter(function (q) { return q.text; });
}

/** Coba teks harian tanpa menunggu besok: jalankan dari editor. */
function testDaily() {
  CacheService.getScriptCache().remove('daily_' + Utilities.formatDate(new Date(), CONFIG.TIMEZONE, 'yyyy-MM-dd'));
  console.log(JSON.stringify(getDaily_(), null, 2));
}

/* ---------- Helper ---------- */

function notionToken_() {
  const token = PropertiesService.getScriptProperties().getProperty('NOTION_TOKEN');
  if (!token) throw new Error('NOTION_TOKEN belum diisi di Script Properties');
  return token;
}

function plainText_(arr) {
  return (arr || []).map(function (t) { return t.plain_text; }).join('');
}

function notionFetch_(path, method, body) {
  const options = {
    method: method,
    contentType: 'application/json',
    headers: {
      Authorization: 'Bearer ' + notionToken_(),
      'Notion-Version': CONFIG.NOTION_VERSION,
    },
  };
  if (body) options.payload = JSON.stringify(body);
  return fetchJson_('https://api.notion.com/v1' + path, options);
}

function fetchJson_(url, options) {
  const opts = Object.assign({ muteHttpExceptions: true }, options || {});
  const res = UrlFetchApp.fetch(url, opts);
  const code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('HTTP ' + code + ' dari ' + url.split('?')[0] + ': ' + res.getContentText().slice(0, 200));
  }
  return JSON.parse(res.getContentText());
}

function cachedJson_(key, seconds, fetcher) {
  const cache = CacheService.getScriptCache();
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const data = fetcher();
  cache.put(key, JSON.stringify(data), seconds);
  return data;
}

function safe_(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    console.error(fn.name + ': ' + (e && e.message ? e.message : e));
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}
