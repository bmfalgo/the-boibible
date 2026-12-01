(() => {
  const STORAGE_KEY = 'selah_prayer_app_v1';

  const STARTER_PRAYERS = [
    {
      id: 'starter-1',
      title: 'A Morning Grounding',
      tag: 'Grounding',
      body:
        'Let me meet this day with steady hands and an unhurried heart.\n' +
        'Where there is noise, help me choose stillness.\n' +
        'Where there is worry, remind me of what is within my care and what I can release.\n\n' +
        'May my words be honest, my attention be present, and my steps be kind—\n' +
        'toward others, and toward myself.\n\n' +
        'Amen.',
      active: true,
      isExample: true,
      createdAt: Date.now() - 1000,
      updatedAt: Date.now() - 1000
    },
    {
      id: 'starter-2',
      title: 'Evening Release & Gratitude',
      tag: 'Gratitude',
      body:
        'For the quiet moments of grace in this day—seen and unseen—I am thankful.\n' +
        'For what went well, I hold gratitude.\n' +
        'For what fell short, I offer myself patience and the willingness to begin again tomorrow.\n\n' +
        'Now I lay down the weight of today.\n' +
        'May rest restore my mind, my body, and my spirit.\n\n' +
        'Amen.',
      active: true,
      isExample: true,
      createdAt: Date.now(),
      updatedAt: Date.now()
    }
  ];

  const DEFAULT_STATE = {
    prayers: STARTER_PRAYERS,
    checkins: {},
    settings: {
      theme: 'auto',
      fontSize: 'normal',
      rotation: 'cycle',
      bannerDismissed: false
    }
  };

  // --- State ---
  let state = loadState();
  let currentView = 'today';
  let todayOffset = 0; // manual offset when browsing prayers on Today view
  let activeTagFilter = 'All';
  let searchQuery = '';
  let saveTimer = null;

  // --- Date Helpers ---
  function getTodayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getLocalDayNumber(date = new Date()) {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000);
  }

  function formatFullDate(date = new Date()) {
    return date.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    });
  }

  function formatKeyDate(key) {
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function getGreeting(date = new Date()) {
    const h = date.getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function resolveTheme(themeSetting) {
    if (themeSetting === 'dawn' || themeSetting === 'vespers') return themeSetting;
    const h = new Date().getHours();
    return h >= 6 && h < 18 ? 'dawn' : 'vespers';
  }

  // --- Persistence ---
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        prayers: Array.isArray(parsed.prayers) ? parsed.prayers : structuredClone(STARTER_PRAYERS),
        checkins: parsed.checkins && typeof parsed.checkins === 'object' ? parsed.checkins : {},
        settings: {
          ...DEFAULT_STATE.settings,
          ...(parsed.settings || {})
        }
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function generateId() {
    return 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  // --- Daily Rotation ---
  function getActivePrayers() {
    const active = state.prayers.filter((p) => p.active !== false);
    return active.length > 0 ? active : state.prayers;
  }

  function getBaseDailyIndex(count) {
    if (count <= 1) return 0;
    const dayNum = getLocalDayNumber();
    if (state.settings.rotation === 'shuffle') {
      // Deterministic hash per day
      let x = (dayNum ^ 0x5f3759df) >>> 0;
      x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
      x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0;
      x = (x ^ (x >>> 16)) >>> 0;
      return x % count;
    }
    return ((dayNum % count) + count) % count;
  }

  function getDisplayedTodayPrayer() {
    const list = getActivePrayers();
    if (list.length === 0) return { prayer: null, index: 0, total: 0 };
    const base = getBaseDailyIndex(list.length);
    const idx = (((base + todayOffset) % list.length) + list.length) % list.length;
    return { prayer: list[idx], index: idx, total: list.length };
  }

  // --- Streak / Rhythm ---
  function computeRhythm() {
    const checkedKeys = Object.keys(state.checkins).filter((k) => state.checkins[k]?.checked);
    const checkedSet = new Set(checkedKeys);
    const total = checkedSet.size;

    const today = new Date();
    const todayKey = getTodayKey(today);
    const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    // If today isn't checked yet, start counting from yesterday so the rhythm stays encouraging
    if (!checkedSet.has(todayKey)) {
      cursor.setDate(cursor.getDate() - 1);
    }

    let streak = 0;
    while (checkedSet.has(getTodayKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }

    // Last 7 days ending today
    const week = [];
    for (let i = 6; i >= 0; i--) {
      const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = getTodayKey(dt);
      const label = dt.toLocaleDateString(undefined, { weekday: 'narrow' });
      week.push({
        key,
        label,
        isToday: i === 0,
        done: checkedSet.has(key)
      });
    }

    return { streak, total, week };
  }

  // --- Theme & Appearance ---
  function applyAppearance() {
    const resolved = resolveTheme(state.settings.theme);
    document.documentElement.setAttribute('data-theme', resolved);
    document.documentElement.setAttribute('data-font-size', state.settings.fontSize || 'normal');
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', resolved === 'vespers' ? '#171412' : '#FAF6F0');
  }

  // --- Rendering ---
  function renderAll() {
    applyAppearance();
    renderBanner();
    renderToday();
    renderLibrary();
    renderJournal();
    syncSettingsUI();
  }

  function renderBanner() {
    const banner = document.getElementById('starter-banner');
    const hasExamples = state.prayers.some((p) => p.isExample);
    banner.hidden = !hasExamples || state.settings.bannerDismissed;
  }

  function renderToday() {
    document.getElementById('today-greeting').textContent = getGreeting();
    document.getElementById('today-date').textContent = formatFullDate();

    const { prayer, index, total } = getDisplayedTodayPrayer();
    const card = document.getElementById('today-prayer-card');
    const empty = document.getElementById('today-empty');
    const quietBtn = document.getElementById('btn-quiet-mode');

    if (!prayer) {
      card.hidden = true;
      empty.hidden = false;
      quietBtn.hidden = true;
    } else {
      card.hidden = false;
      empty.hidden = true;
      quietBtn.hidden = false;

      const tagEl = document.getElementById('today-prayer-tag');
      tagEl.textContent = prayer.tag || 'Daily Prayer';
      document.getElementById('today-prayer-title').textContent = prayer.title;
      document.getElementById('today-prayer-body').textContent = prayer.body;

      const switcher = document.getElementById('prayer-switcher');
      switcher.hidden = total <= 1;
      document.getElementById('today-prayer-counter').textContent = `${index + 1} of ${total}`;

      // Quiet mode mirrors current prayer
      document.getElementById('quiet-tag').textContent = prayer.tag || 'Daily Prayer';
      document.getElementById('quiet-title').textContent = prayer.title;
      document.getElementById('quiet-body').textContent = prayer.body;
    }

    // Check-in button state
    const todayKey = getTodayKey();
    const todayEntry = state.checkins[todayKey];
    const isDone = Boolean(todayEntry?.checked);
    updateCheckinButton(document.getElementById('btn-checkin'), isDone);
    updateCheckinButton(document.getElementById('btn-quiet-checkin'), isDone);

    // Rhythm strip
    const { streak, total: totalDays, week } = computeRhythm();
    document.getElementById('stat-streak').textContent = String(streak);
    document.getElementById('stat-total').textContent = String(totalDays);
    const weekContainer = document.getElementById('week-dots');
    weekContainer.innerHTML = '';
    week.forEach((day) => {
      const col = document.createElement('div');
      col.className = 'day-dot-col';
      col.title = `${formatKeyDate(day.key)}${day.done ? ' — Read' : ''}`;
      col.innerHTML = `
        <span class="day-dot-label">${day.label}</span>
        <span class="day-dot ${day.isToday ? 'is-today' : ''} ${day.done ? 'is-done' : ''}"></span>
      `;
      weekContainer.appendChild(col);
    });

    // Reflection input (only update if not currently focused to avoid cursor jump)
    const input = document.getElementById('reflection-input');
    if (document.activeElement !== input) {
      input.value = todayEntry?.note || '';
    }
  }

  function updateCheckinButton(btn, isDone) {
    if (!btn) return;
    btn.classList.toggle('is-done', isDone);
    btn.querySelector('.checkin-icon').textContent = isDone ? '✓' : '○';
    btn.querySelector('.checkin-label').textContent = isDone ? 'Read today' : 'Mark as read today';
  }

  function renderLibrary() {
    const tagContainer = document.getElementById('tag-filter');
    const tags = ['All', ...Array.from(new Set(state.prayers.map((p) => p.tag).filter(Boolean)))];
    if (!tags.includes(activeTagFilter)) activeTagFilter = 'All';

    tagContainer.innerHTML = '';
    if (tags.length > 1) {
      tags.forEach((tag) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `filter-pill ${tag === activeTagFilter ? 'is-active' : ''}`;
        btn.textContent = tag;
        btn.addEventListener('click', () => {
          activeTagFilter = tag;
          renderLibrary();
        });
        tagContainer.appendChild(btn);
      });
    }

    const listEl = document.getElementById('prayers-list');
    listEl.innerHTML = '';

    const q = searchQuery.trim().toLowerCase();
    const filtered = state.prayers.filter((p) => {
      const matchesTag = activeTagFilter === 'All' || p.tag === activeTagFilter;
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.body.toLowerCase().includes(q) ||
        (p.tag || '').toLowerCase().includes(q);
      return matchesTag && matchesQuery;
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-card';
      empty.innerHTML = `
        <h2>${state.prayers.length === 0 ? 'No prayers yet' : 'No matching prayers'}</h2>
        <p>${state.prayers.length === 0 ? 'Create your first personal prayer to start your daily rhythm.' : 'Try clearing your search or filter.'}</p>
      `;
      listEl.appendChild(empty);
      return;
    }

    const canReorder = activeTagFilter === 'All' && !q;

    filtered.forEach((prayer) => {
      const realIndex = state.prayers.findIndex((p) => p.id === prayer.id);
      const card = document.createElement('article');
      card.className = `prayer-item ${prayer.active === false ? 'is-paused' : ''}`;

      const badges = [];
      if (prayer.tag) badges.push(`<span class="prayer-badge is-tag">${escapeHtml(prayer.tag)}</span>`);
      if (prayer.isExample) badges.push(`<span class="prayer-badge">Example</span>`);
      if (prayer.active === false) badges.push(`<span class="prayer-badge">Paused</span>`);

      card.innerHTML = `
        <div class="prayer-item-top">
          <div class="prayer-item-title-row">
            <h2 class="prayer-item-title">${escapeHtml(prayer.title)}</h2>
            ${badges.join('')}
          </div>
        </div>
        <p class="prayer-item-preview">${escapeHtml(prayer.body)}</p>
        <div class="prayer-item-actions">
          <div class="prayer-item-order">
            ${canReorder ? `
              <button class="icon-btn icon-btn-sm" data-action="up" ${realIndex === 0 ? 'disabled' : ''} title="Move up" aria-label="Move up">↑</button>
              <button class="icon-btn icon-btn-sm" data-action="down" ${realIndex === state.prayers.length - 1 ? 'disabled' : ''} title="Move down" aria-label="Move down">↓</button>
            ` : ''}
          </div>
          <div class="prayer-item-buttons">
            <button class="text-btn" data-action="read" type="button">Read now</button>
            <button class="ghost-btn" data-action="edit" type="button">Edit</button>
          </div>
        </div>
      `;

      card.querySelector('[data-action="edit"]').addEventListener('click', () => openPrayerModal(prayer));
      card.querySelector('[data-action="read"]').addEventListener('click', () => {
        const activeList = getActivePrayers();
        const activeIdx = activeList.findIndex((p) => p.id === prayer.id);
        if (activeIdx !== -1) {
          const base = getBaseDailyIndex(activeList.length);
          todayOffset = activeIdx - base;
        }
        switchView('today');
        renderToday();
      });

      const upBtn = card.querySelector('[data-action="up"]');
      if (upBtn) {
        upBtn.addEventListener('click', () => movePrayer(realIndex, -1));
      }
      const downBtn = card.querySelector('[data-action="down"]');
      if (downBtn) {
        downBtn.addEventListener('click', () => movePrayer(realIndex, 1));
      }

      listEl.appendChild(card);
    });
  }

  function renderJournal() {
    const listEl = document.getElementById('journal-list');
    listEl.innerHTML = '';

    const entries = Object.entries(state.checkins)
      .filter(([, val]) => val && (val.checked || (val.note && val.note.trim())))
      .sort(([a], [b]) => (a < b ? 1 : -1));

    if (entries.length === 0) {
      listEl.innerHTML = `
        <div class="empty-card">
          <h2>No reflections yet</h2>
          <p>When you mark a prayer as read or jot down a daily note, it will be kept here.</p>
        </div>
      `;
      return;
    }

    entries.forEach(([key, entry]) => {
      const card = document.createElement('article');
      card.className = 'journal-entry';
      const hasNote = Boolean(entry.note && entry.note.trim());
      card.innerHTML = `
        <div class="journal-entry-head">
          <span class="journal-date">${escapeHtml(formatKeyDate(key))}</span>
          ${entry.prayerTitle ? `<span class="journal-prayer-ref">${escapeHtml(entry.prayerTitle)}</span>` : ''}
        </div>
        ${hasNote
          ? `<p class="journal-note">${escapeHtml(entry.note.trim())}</p>`
          : `<p class="journal-checked-only">✓ Prayer read</p>`
        }
      `;
      listEl.appendChild(card);
    });
  }

  function syncSettingsUI() {
    document.getElementById('select-theme').value = state.settings.theme;
    document.getElementById('select-font-size').value = state.settings.fontSize;
    document.getElementById('select-rotation').value = state.settings.rotation;
  }

  // --- Actions ---
  function switchView(viewName) {
    currentView = viewName;
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.view === viewName);
    });
    document.querySelectorAll('.view').forEach((sec) => {
      sec.classList.toggle('is-active', sec.id === `view-${viewName}`);
    });
    if (viewName === 'journal') renderJournal();
    if (viewName === 'prayers') renderLibrary();
    if (viewName === 'today') renderToday();
  }

  function toggleTodayCheckin() {
    const todayKey = getTodayKey();
    const { prayer } = getDisplayedTodayPrayer();
    const prev = state.checkins[todayKey] || {};
    const nextChecked = !prev.checked;

    state.checkins[todayKey] = {
      ...prev,
      checked: nextChecked,
      prayerId: prayer?.id || prev.prayerId || null,
      prayerTitle: prayer?.title || prev.prayerTitle || '',
      updatedAt: Date.now()
    };

    saveState();
    renderToday();
  }

  function handleReflectionInput(value) {
    const statusEl = document.getElementById('reflection-status');
    statusEl.textContent = 'Saving...';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const todayKey = getTodayKey();
      const { prayer } = getDisplayedTodayPrayer();
      const prev = state.checkins[todayKey] || {};
      state.checkins[todayKey] = {
        ...prev,
        checked: Boolean(prev.checked),
        prayerId: prayer?.id || prev.prayerId || null,
        prayerTitle: prayer?.title || prev.prayerTitle || '',
        note: value,
        updatedAt: Date.now()
      };
      saveState();
      statusEl.textContent = 'Saved locally';
    }, 350);
  }

  function movePrayer(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.prayers.length) return;
    const [item] = state.prayers.splice(index, 1);
    state.prayers.splice(target, 0, item);
    saveState();
    renderLibrary();
    renderToday();
  }

  // --- Prayer Editor Modal ---
  function openPrayerModal(prayer = null) {
    const modal = document.getElementById('prayer-modal');
    const titleEl = document.getElementById('prayer-modal-title');
    const deleteBtn = document.getElementById('btn-delete-prayer');

    document.getElementById('edit-prayer-id').value = prayer ? prayer.id : '';
    document.getElementById('input-prayer-title').value = prayer ? prayer.title : '';
    document.getElementById('input-prayer-tag').value = prayer ? (prayer.tag || '') : '';
    document.getElementById('input-prayer-body').value = prayer ? prayer.body : '';
    document.getElementById('input-prayer-active').checked = prayer ? prayer.active !== false : true;

    titleEl.textContent = prayer ? 'Edit Prayer' : 'New Prayer';
    deleteBtn.hidden = !prayer;
    modal.hidden = false;
    document.getElementById('input-prayer-title').focus();
  }

  function closePrayerModal() {
    document.getElementById('prayer-modal').hidden = true;
  }

  function savePrayerForm(event) {
    event.preventDefault();
    const id = document.getElementById('edit-prayer-id').value;
    const title = document.getElementById('input-prayer-title').value.trim();
    const tag = document.getElementById('input-prayer-tag').value.trim();
    const body = document.getElementById('input-prayer-body').value.trim();
    const active = document.getElementById('input-prayer-active').checked;

    if (!title || !body) return;

    if (id) {
      const idx = state.prayers.findIndex((p) => p.id === id);
      if (idx !== -1) {
        state.prayers[idx] = {
          ...state.prayers[idx],
          title,
          tag,
          body,
          active,
          isExample: false,
          updatedAt: Date.now()
        };
      }
    } else {
      state.prayers.push({
        id: generateId(),
        title,
        tag,
        body,
        active,
        isExample: false,
        createdAt: Date.now(),
        updatedAt: Date.now()
      });
    }

    saveState();
    closePrayerModal();
    renderAll();
  }

  function deleteCurrentPrayer() {
    const id = document.getElementById('edit-prayer-id').value;
    if (!id) return;
    if (!confirm('Delete this prayer? Your past reflections will still be kept.')) return;
    state.prayers = state.prayers.filter((p) => p.id !== id);
    todayOffset = 0;
    saveState();
    closePrayerModal();
    renderAll();
  }

  // --- Backup Export / Import ---
  function exportBackup() {
    const payload = {
      app: 'The Boibible',
      version: 1,
      exportedAt: new Date().toISOString(),
      data: state
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `the-boibible-backup-${getTodayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    document.getElementById('backup-feedback').textContent = 'Backup downloaded.';
  }

  function importBackup(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const incoming = parsed.data || parsed;
        if (!Array.isArray(incoming.prayers)) {
          throw new Error('Invalid backup format');
        }
        state = {
          prayers: incoming.prayers,
          checkins: incoming.checkins && typeof incoming.checkins === 'object' ? incoming.checkins : {},
          settings: { ...DEFAULT_STATE.settings, ...(incoming.settings || {}) }
        };
        todayOffset = 0;
        saveState();
        renderAll();
        document.getElementById('backup-feedback').textContent = 'Backup restored successfully.';
      } catch {
        document.getElementById('backup-feedback').textContent = 'Could not read that backup file.';
      }
    };
    reader.readAsText(file);
  }

  // --- Utilities ---
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- Event Wiring ---
  function bindEvents() {
    // Navigation tabs
    document.querySelectorAll('.nav-tab').forEach((tab) => {
      tab.addEventListener('click', () => switchView(tab.dataset.view));
    });

    // Starter banner
    document.getElementById('btn-banner-prayers').addEventListener('click', () => switchView('prayers'));
    document.getElementById('btn-dismiss-banner').addEventListener('click', () => {
      state.settings.bannerDismissed = true;
      saveState();
      renderBanner();
    });

    // Theme quick toggle
    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
      const current = resolveTheme(state.settings.theme);
      state.settings.theme = current === 'dawn' ? 'vespers' : 'dawn';
      saveState();
      applyAppearance();
      syncSettingsUI();
    });

    // Today prayer switching
    document.getElementById('btn-prev-prayer').addEventListener('click', () => {
      todayOffset--;
      renderToday();
    });
    document.getElementById('btn-next-prayer').addEventListener('click', () => {
      todayOffset++;
      renderToday();
    });

    // Today check-in & edit
    document.getElementById('btn-checkin').addEventListener('click', toggleTodayCheckin);
    document.getElementById('btn-quiet-checkin').addEventListener('click', toggleTodayCheckin);
    document.getElementById('btn-edit-today-prayer').addEventListener('click', () => {
      const { prayer } = getDisplayedTodayPrayer();
      if (prayer) openPrayerModal(prayer);
    });
    document.getElementById('btn-empty-add').addEventListener('click', () => openPrayerModal(null));

    // Reflection textarea
    document.getElementById('reflection-input').addEventListener('input', (e) => {
      handleReflectionInput(e.target.value);
    });

    // Quiet mode
    const quietOverlay = document.getElementById('quiet-overlay');
    document.getElementById('btn-quiet-mode').addEventListener('click', () => {
      quietOverlay.hidden = false;
      document.body.style.overflow = 'hidden';
    });
    document.getElementById('btn-quiet-exit').addEventListener('click', () => {
      quietOverlay.hidden = true;
      document.body.style.overflow = '';
    });

    // Library controls
    document.getElementById('btn-new-prayer').addEventListener('click', () => openPrayerModal(null));
    document.getElementById('prayer-search').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderLibrary();
    });

    // Prayer modal
    document.getElementById('prayer-form').addEventListener('submit', savePrayerForm);
    document.getElementById('btn-close-prayer-modal').addEventListener('click', closePrayerModal);
    document.getElementById('btn-cancel-prayer').addEventListener('click', closePrayerModal);
    document.getElementById('btn-delete-prayer').addEventListener('click', deleteCurrentPrayer);
    document.getElementById('prayer-modal').addEventListener('click', (e) => {
      if (e.target.id === 'prayer-modal') closePrayerModal();
    });

    // Settings modal
    const settingsModal = document.getElementById('settings-modal');
    document.getElementById('btn-settings').addEventListener('click', () => {
      document.getElementById('backup-feedback').textContent = '';
      settingsModal.hidden = false;
    });
    document.getElementById('btn-close-settings').addEventListener('click', () => {
      settingsModal.hidden = true;
    });
    settingsModal.addEventListener('click', (e) => {
      if (e.target.id === 'settings-modal') settingsModal.hidden = true;
    });

    document.getElementById('select-theme').addEventListener('change', (e) => {
      state.settings.theme = e.target.value;
      saveState();
      applyAppearance();
    });
    document.getElementById('select-font-size').addEventListener('change', (e) => {
      state.settings.fontSize = e.target.value;
      saveState();
      applyAppearance();
    });
    document.getElementById('select-rotation').addEventListener('change', (e) => {
      state.settings.rotation = e.target.value;
      todayOffset = 0;
      saveState();
      renderToday();
    });

    document.getElementById('btn-export').addEventListener('click', exportBackup);
    document.getElementById('input-import').addEventListener('change', (e) => {
      importBackup(e.target.files?.[0]);
      e.target.value = '';
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!quietOverlay.hidden) {
          quietOverlay.hidden = true;
          document.body.style.overflow = '';
        } else if (!document.getElementById('prayer-modal').hidden) {
          closePrayerModal();
        } else if (!settingsModal.hidden) {
          settingsModal.hidden = true;
        }
      }
    });
  }

  // --- Init ---
  bindEvents();
  renderAll();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();
