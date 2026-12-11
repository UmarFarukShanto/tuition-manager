/* SM_TWOWAY_SYNC_V1: Website <-> Android app sync */
(function () {
  if (window.__SM_TWOWAY_SYNC_V1) return;
  window.__SM_TWOWAY_SYNC_V1 = true;
  const SM_STATE_KEYS = {
    logs: 'sm_logs', students: 'sm_students', exams: 'sm_exams', batches: 'sm_batches',
    chapterStates: 'sm_chapter_states', attendance: 'sm_attendance', fees: 'sm_fees',
    homework: 'sm_homework', routine: 'sm_routine', expenses: 'sm_expenses',
    qbank: 'sm_qbank', oexams: 'sm_oexams', oatt: 'sm_oatt'
  };
  const SM_BASELINE_KEY = 'sm_tuition_sync_baseline_v1';
  function smNewId() {
    try { return 'sync_' + crypto.randomUUID(); }
    catch (_) { return 'sync_' + Date.now().toString(36) + Math.random().toString(36).slice(2); }
  }
  function smReadState() {
    const state = {};
    Object.keys(SM_STATE_KEYS).forEach(function (name) {
      const arr = get(SM_STATE_KEYS[name]);
      arr.forEach(function (item) {
        if (item && typeof item === 'object' && !item.id && !item._syncId) item._syncId = smNewId();
      });
      set(SM_STATE_KEYS[name], arr);
      state[name] = arr;
    });
    return state;
  }
  function smId(item) { return String(item && (item.id || item._syncId) || ''); }
  function smHash(item) { return hashStr(JSON.stringify(item)); }
  function smReadBaseline() {
    try { const raw = localStorage.getItem(SM_BASELINE_KEY); return raw ? JSON.parse(raw) : null; }
    catch (_) { return null; }
  }
  function smMakeBaseline(state) {
    const base = {};
    Object.keys(SM_STATE_KEYS).forEach(function (name) {
      base[name] = {};
      (state[name] || []).forEach(function (item) {
        const id = smId(item);
        if (id) base[name][id] = smHash(item);
      });
    });
    return base;
  }
  function smDiff(state, baseline) {
    const initialize = !baseline;
    baseline = baseline || {};
    const changes = {initialize: initialize, upserts: {}, deletes: {}};
    Object.keys(SM_STATE_KEYS).forEach(function (name) {
      const old = baseline[name] || {}, now = {}, up = [], del = [];
      (state[name] || []).forEach(function (item) {
        const id = smId(item);
        if (!id) return;
        now[id] = true;
        if (old[id] !== smHash(item)) up.push(item);
      });
      Object.keys(old).forEach(function (id) { if (!now[id]) del.push(id); });
      changes.upserts[name] = up;
      changes.deletes[name] = del;
    });
    return changes;
  }
  function smMap(arr) {
    const map = {};
    (arr || []).forEach(function (item) { const id = smId(item); if (id) map[id] = item; });
    return map;
  }
  function smMergeInFlight(sent, current, remote) {
    const merged = {};
    Object.keys(SM_STATE_KEYS).forEach(function (name) {
      const sentMap = smMap(sent[name]), currentMap = smMap(current[name]), result = smMap(remote[name]);
      Object.keys(currentMap).forEach(function (id) {
        if (!sentMap[id] || smHash(sentMap[id]) !== smHash(currentMap[id])) result[id] = currentMap[id];
      });
      Object.keys(sentMap).forEach(function (id) { if (!currentMap[id]) delete result[id]; });
      merged[name] = Object.keys(result).map(function (id) { return result[id]; });
    });
    return merged;
  }
  function smApplyState(state) {
    Object.keys(SM_STATE_KEYS).forEach(function (name) {
      set(SM_STATE_KEYS[name], Array.isArray(state[name]) ? state[name] : []);
    });
    loadAll();
    renderAll(true);
  }
  async function smSyncNow(silent) {
    const c = syncCfg();
    if (!c.url || !c.secret) {
      if (!silent) notify('Set up the Google Sheet Web App URL first.');
      return;
    }
    if (syncBusy) { syncAgain = true; return; }
    syncBusy = true;
    setSyncStatus('Syncing website and app…');
    const sentState = smReadState();
    const payload = {
      secret: c.secret,
      sentAt: new Date().toISOString(),
      tables: buildTables(),
      tuition: {changes: smDiff(sentState, smReadBaseline())}
    };
    let exHash = '';
    try {
      const ex = await buildExamPayload();
      if (ex) {
        exHash = hashStr(JSON.stringify(ex));
        if (!silent || exHash !== c.examHash) payload.exam = ex;
        else exHash = c.examHash;
      }
    } catch (_) {}
    try {
      const response = await fetch(c.url, {
        method: 'POST',
        headers: {'Content-Type': 'text/plain;charset=utf-8'},
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok || !result || !result.ok) throw new Error((result && result.error) || 'Server error');
      if (!result.tuition || !result.tuition.state) {
        throw new Error('Two-way sync is not active on the server yet. Deploy the updated Apps Script code from this page.');
      }
      const remoteState = result.tuition.state;
      const currentState = smReadState();
      const mergedState = smMergeInFlight(sentState, currentState, remoteState);
      localStorage.setItem(SM_BASELINE_KEY, JSON.stringify(smMakeBaseline(remoteState)));
      smApplyState(mergedState);
      const next = syncCfg();
      next.status = 'Synced';
      next.last = new Date().toLocaleString();
      if (payload.exam) next.examHash = exHash;
      saveSyncCfg(next);
      setSyncStatus('Website ↔ App synced');
      const last = $('syncLast'); if (last) last.textContent = next.last;
      if (!silent) notify('Website and App synced ✓');
    } catch (error) {
      const next = syncCfg();
      next.status = error && error.message ? error.message : 'Sync failed';
      saveSyncCfg(next);
      setSyncStatus(next.status);
      if (!silent) notify(next.status);
    } finally {
      syncBusy = false;
      if (syncAgain) { syncAgain = false; setTimeout(function () { smSyncNow(true); }, 500); }
    }
  }
  syncNow = smSyncNow;
  function smRenderTransfer() {
    const page = document.getElementById('page-sync');
    if (!page) return;
    const old = document.getElementById('smSyncTransferCard');
    if (old) old.remove();
    const card = document.createElement('div');
    card.id = 'smSyncTransferCard';
    card.className = 'card';
    card.innerHTML = '<h3 class="section-title">Connect Website ↔ Android App</h3>' +
      '<p class="muted">First deploy the updated Apps Script from the Website and press Website Sync Now once. Then use <b>Copy settings</b> on the Website; paste the JSON here in the Android App and press <b>Import settings</b>. Keep the secret only on your own devices.</p>' +
      '<div class="field"><label>Sync settings (copy from Website, paste into App)</label><textarea id="smSyncTransferText" rows="3" placeholder="Paste website sync settings JSON here"></textarea></div>' +
      '<div class="actions"><button type="button" id="smCopySyncSettings">Copy settings from this device</button><button type="button" class="secondary" id="smImportSyncSettings">Import settings to this device</button></div>';
    page.appendChild(card);
    const box = card.querySelector('#smSyncTransferText');
    card.querySelector('#smCopySyncSettings').addEventListener('click', async function () {
      const cfg = syncCfg();
      if (!cfg.url || !cfg.secret) return notify('This device is not connected yet.');
      box.value = JSON.stringify({url: cfg.url, secret: cfg.secret, auto: cfg.auto !== false});
      box.select();
      try { await navigator.clipboard.writeText(box.value); notify('Settings copied. Paste them into the Android App.'); }
      catch (_) { notify('Settings are selected. Copy them, then paste into the Android App.'); }
    });
    card.querySelector('#smImportSyncSettings').addEventListener('click', function () {
      try {
        const value = JSON.parse(box.value.trim());
        if (!value || !/^https:\/\/script\.google\.com\/.+/.test(String(value.url || '')) || String(value.secret || '').length < 16) {
          throw new Error('Invalid settings. Copy them from the connected Website.');
        }
        const cfg = syncCfg();
        cfg.url = String(value.url);
        cfg.secret = String(value.secret);
        cfg.auto = true;
        saveSyncCfg(cfg);
        const urlInput = $('syncUrl'); if (urlInput) urlInput.value = cfg.url;
        notify('Settings imported. Starting first sync…');
        smSyncNow(false);
      } catch (error) { notify(error.message || 'Could not import settings.'); }
    });
  }
  if (typeof RENDER !== 'undefined' && RENDER.sync) {
    const oldRenderSync = RENDER.sync;
    RENDER.sync = function () { oldRenderSync(); smRenderTransfer(); };
  }
  function smAutoSync() {
    const cfg = syncCfg();
    if (cfg.url && cfg.secret && cfg.auto !== false && document.visibilityState !== 'hidden') smSyncNow(true);
  }
  window.addEventListener('online', smAutoSync);
  window.addEventListener('focus', smAutoSync);
  document.addEventListener('visibilitychange', smAutoSync);
  setInterval(smAutoSync, 30000);
  setTimeout(smAutoSync, 1800);
})();