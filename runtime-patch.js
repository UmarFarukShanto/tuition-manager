(function () {
  'use strict';
  const SERVER_SYNC_CODE = String.raw`function syncTuition_(changes) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sh = ss.getSheetByName('Tuition_App_Data');
    if (!sh) {
      sh = ss.insertSheet('Tuition_App_Data');
      sh.getRange(1, 1, 1, 4).setValues([['key', 'id', 'part', 'json']]);
      sh.setFrozenRows(1);
    }
    var values = sh.getDataRange().getValues();
    var grouped = Object.create(null);
    for (var i = 1; i < values.length; i++) {
      var key = String(values[i][0] || ''), id = String(values[i][1] || '');
      if (!key || !id) continue;
      var composite = key + '\u0000' + id;
      if (!grouped[composite]) grouped[composite] = {key: key, id: id, parts: []};
      grouped[composite].parts[Number(values[i][2]) || 0] = String(values[i][3] || '');
    }
    var state = Object.create(null);
    Object.keys(grouped).forEach(function (composite) {
      var item = grouped[composite], parsed = J(item.parts.join(''), null);
      if (parsed) {
        if (!state[item.key]) state[item.key] = [];
        state[item.key].push(parsed);
      }
    });
    var deletes = (changes && changes.deletes) || {};
    Object.keys(deletes).forEach(function (key) {
      var remove = Object.create(null);
      (deletes[key] || []).forEach(function (id) { remove[String(id)] = true; });
      state[key] = (state[key] || []).filter(function (item) {
        return !remove[String(item.id || item._syncId || '')];
      });
    });
    var upserts = (changes && changes.upserts) || {};
    Object.keys(upserts).forEach(function (key) {
      var byId = Object.create(null);
      (state[key] || []).forEach(function (item) {
        var id = String(item.id || item._syncId || '');
        if (id) byId[id] = item;
      });
      (upserts[key] || []).forEach(function (item) {
        var id = String(item.id || item._syncId || '');
        if (id && !(changes && changes.initialize && byId[id])) byId[id] = item;
      });
      state[key] = Object.keys(byId).map(function (id) { return byId[id]; });
    });
    var rows = [['key', 'id', 'part', 'json']];
    Object.keys(state).sort().forEach(function (key) {
      (state[key] || []).forEach(function (item) {
        var id = String(item.id || item._syncId || '');
        if (!id) return;
        var raw = JSON.stringify(item), chunkSize = 40000;
        for (var p = 0; p < raw.length; p += chunkSize) {
          rows.push([key, id, Math.floor(p / chunkSize), raw.slice(p, p + chunkSize)]);
        }
        if (!raw.length) rows.push([key, id, 0, '']);
      });
    });
    sh.clearContents();
    sh.getRange(1, 1, rows.length, 4).setValues(rows);
    sh.setFrozenRows(1);
    var otherVisible = ss.getSheets().some(function (sheet) {
      return sheet.getSheetId() !== sh.getSheetId() && !sheet.isSheetHidden();
    });
    if (otherVisible && !sh.isSheetHidden()) sh.hideSheet();
    return {state: state, version: Date.now()};
  } finally {
    lock.releaseLock();
  }
}`;
  window.SM_PATCH_UNLOCKED_HTML = function (html) {
    const oldBranch = 'if (d.tables) syncTables(d.tables);';
    const newBranch = oldBranch + '\n    if (d.tuition && d.tuition.changes) res.tuition = syncTuition_(d.tuition.changes);';
    if (html.indexOf(oldBranch) >= 0 && html.indexOf('res.tuition = syncTuition_') < 0) html = html.replace(oldBranch, newBranch);
    const marker = '/* ---------- Sheet sync (reports) ---------- */';
    if (html.indexOf(marker) >= 0 && html.indexOf('function syncTuition_') < 0) html = html.replace(marker, SERVER_SYNC_CODE + '\n' + marker);
    html = html.replace("sync:'Google Sheet Sync'", "sync:'Website ↔ App Sync'");
    html = html.replace('<h3 class="section-title">Google Sheet Sync</h3>', '<h3 class="section-title">Website ↔ App + Google Sheet Sync</h3>');
    html = html.replace(
      'Every change you save on this site is sent automatically to your Google Sheet (about 3 seconds later). The sheet is a live copy: it is overwritten on each sync, so edit data on this site, not in the sheet.',
      'Your Website and Android App share the same records automatically. Google Sheet remains a background report and backup; do not edit it manually. Changes sync when internet is available.'
    );
    if (html.indexOf('SM_TWOWAY_SYNC_V1') < 0) {
      const boot = '<script src="./two-way-sync-client.js"><\\/script>';
      html = html.replace(/<\\/body>/i, boot + '</body>');
    }
    return html;
  };
})();