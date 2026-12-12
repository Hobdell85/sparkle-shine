/**
 * Sparkle & Shine – back end for the GitHub Pages app.
 *
 * Lives inside the "Sparkle & Shine Data" Google Sheet (Extensions > Apps Script).
 * Stores jobs, clients, prices and settings in the sheet's tabs, keeps photos and
 * PDFs in a Google Drive folder, and sends emails from the owner's Gmail.
 *
 * Every request must carry the PIN saved in Project Settings > Script Properties
 * under the name PIN.
 */

const TABS = {
  jobs:     ['id', 'data', 'updated', 'Job No', 'Status', 'Date', 'Site Address', 'Client', 'Total (£)'],
  clients:  ['id', 'data', 'updated', 'Name', 'Company', 'Email', 'Phone'],
  services: ['id', 'data', 'updated', 'Service', 'Price (£)', 'Charged'],
  app:      ['id', 'data', 'updated'],
};
const TAB_NAMES = { jobs: 'Jobs', clients: 'Clients', services: 'Price List', app: 'Settings' };
const FOLDER_NAME = 'Sparkle & Shine Files';

/* ---------- entry points ---------- */

function doGet() {
  return out({ ok: true, app: 'Sparkle & Shine', message: 'The back end is running.' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const pin = PropertiesService.getScriptProperties().getProperty('PIN');
    if (!pin) return out({ ok: false, error: 'No PIN has been set up in Script Properties.' });
    if (String(req.pin || '') !== String(pin)) return out({ ok: false, error: 'pin' });
    const fn = ACTIONS[req.action];
    if (!fn) return out({ ok: false, error: 'Unknown action: ' + req.action });
    return out(Object.assign({ ok: true }, fn(req) || {}));
  } catch (err) {
    return out({ ok: false, error: String((err && err.message) || err) });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- sheet storage ---------- */

function sheetFor(col) {
  if (!TABS[col]) throw new Error('Unknown collection: ' + col);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(TAB_NAMES[col]);
  if (!sh) {
    sh = ss.insertSheet(TAB_NAMES[col]);
    sh.getRange(1, 1, 1, TABS[col].length).setValues([TABS[col]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.hideColumns(2); // the raw data column
  }
  return sh;
}

function readAll(col) {
  const sh = sheetFor(col);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const rows = sh.getRange(2, 1, last - 1, 2).getValues();
  const list = [];
  rows.forEach(function (r) {
    if (!r[0]) return;
    try { list.push(JSON.parse(r[1])); } catch (e) { /* skip a damaged row */ }
  });
  return list;
}

function findRow(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const hit = sh.getRange(2, 1, last - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}

function summary(col, d) {
  if (col === 'jobs') {
    const total = (d.lines || []).reduce(function (t, l) { return t + (Number(l.qty) || 0) * (Number(l.price) || 0); }, 0) + (Number(d.other) || 0);
    const m = /(\d{6})\s*$/.exec(d.invoiceNo || '');
    const c = d.client || {};
    return [m ? 'SSC-' + m[1] : (d.invoiceNo || ''), d.status || '', d.date || d.quoteDate || '', d.site || '', [c.name, c.company].filter(String).join(', '), total];
  }
  if (col === 'clients') return [d.name || '', d.company || '', d.email || '', d.phone || ''];
  if (col === 'services') return [d.name || '', Number(d.price) || 0, d.hourly ? 'Per hour' : 'Fixed price'];
  return [];
}

/* ---------- Drive ---------- */

function rootFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* folder was removed */ } }
  const f = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('FOLDER_ID', f.getId());
  return f;
}

function subFolder(name) {
  const root = rootFolder();
  const it = root.getFoldersByName(name);
  return it.hasNext() ? it.next() : root.createFolder(name);
}

/* ---------- actions ---------- */

const ACTIONS = {
  ping: function () { return { pong: true }; },

  getAll: function () {
    const app = readAll('app');
    return {
      settings: app.filter(function (x) { return x.id === 'settings'; })[0] || null,
      clients: readAll('clients'),
      services: readAll('services'),
      jobs: readAll('jobs'),
      at: Date.now(),
    };
  },

  save: function (req) {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = sheetFor(req.col);
      const data = Object.assign({}, req.data, { id: req.id });
      const json = JSON.stringify(data);
      if (json.length > 49000) throw new Error('This record is too large to save.');
      const row = [req.id, json, new Date()].concat(summary(req.col, data));
      const r = findRow(sh, req.id);
      if (r) sh.getRange(r, 1, 1, row.length).setValues([row]);
      else sh.appendRow(row);
      return { id: req.id };
    } finally { lock.releaseLock(); }
  },

  remove: function (req) {
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const sh = sheetFor(req.col);
      const r = findRow(sh, req.id);
      if (r) sh.deleteRow(r);
      return {};
    } finally { lock.releaseLock(); }
  },

  upload: function (req) {
    const bytes = Utilities.base64Decode(req.b64);
    const blob = Utilities.newBlob(bytes, req.mime || 'application/octet-stream', req.name || ('file-' + Date.now()));
    const folder = subFolder(/pdf/i.test(req.mime || '') ? 'Documents' : 'Photos');
    const file = folder.createFile(blob);
    // Link sharing lets the app show photo previews. Links are long and random.
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return { id: file.getId() };
  },

  files: function (req) {
    const res = {};
    (req.ids || []).slice(0, 12).forEach(function (id) {
      try {
        const b = DriveApp.getFileById(id).getBlob();
        res[id] = { b64: Utilities.base64Encode(b.getBytes()), mime: b.getContentType() };
      } catch (e) { res[id] = null; }
    });
    return { files: res };
  },

  trash: function (req) {
    try { DriveApp.getFileById(req.id).setTrashed(true); } catch (e) { /* already gone */ }
    return {};
  },

  email: function (req) {
    if (!req.to) throw new Error('No email address.');
    const atts = (req.fileIds || []).map(function (id, i) {
      const b = DriveApp.getFileById(id).getBlob();
      if (req.fileNames && req.fileNames[i]) b.setName(req.fileNames[i]);
      return b;
    });
    GmailApp.sendEmail(req.to, req.subject || '', req.body || '', { attachments: atts, name: req.fromName || 'Sparkle & Shine Cleaning' });
    return { sent: true };
  },
};

/** Run this once from the editor to give the script its permissions and create the tabs. */
function setup() {
  Object.keys(TABS).forEach(sheetFor);
  rootFolder();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PIN')) Logger.log('Now add a Script Property called PIN (Project Settings > Script Properties).');
  Logger.log('Setup complete. Files folder: ' + rootFolder().getUrl());
}
