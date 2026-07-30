/* ============================================
   ✦ 个人工作台 · 智能交互逻辑 v2
   数据持久化 + 文件存储 + 课表自动识别 + 动态CRUD
   ============================================ */

(function () {
  'use strict';

  /* ══════════════════════════════════════════
     §1  数据存储层 (localStorage)
     ══════════════════════════════════════════ */

  const STORE_KEY = 'workbench_data_v2';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const defaultData = {
    schedule: {},           // { 1: [{period,course,room,teacher}], ... }  0=周日
    homework: [],           // [{ id, text, done }]
    exams: [],              // [{ id, text }]
    todos: [],              // [{ id, text, done }]
    projects: [],           // [{ id, text }]
    team: [],               // [{ id, text }]
    meetings: [],           // [{ id, text }]
    wishlist: [],           // [{ id, text }]
    habits: [],             // [{ id, text, done }]
    inspirations: [],       // [{ id, text }]
    lifeTasks: [],          // [{ id, text, done }]
    challenges: [],         // [{ id, text }]
    dailyRecords: [],       // [{ id, text }]
    social: [],             // [{ id, text }]
    stickyNotes: [],        // [{ id, quote, body }]
    customBlocks: { study: [] }
  };

  const Store = {
    _data: null,
    load() {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        this._data = raw ? JSON.parse(raw) : structuredClone(defaultData);
        // merge missing keys
        for (const k in defaultData) {
          if (!(k in this._data)) this._data[k] = defaultData[k];
        }
      } catch { this._data = structuredClone(defaultData); }
      return this._data;
    },
    save() { localStorage.setItem(STORE_KEY, JSON.stringify(this._data)); },
    get(key) { return this._data[key] || (Array.isArray(defaultData[key]) ? [] : {}); },
    set(key, val) { this._data[key] = val; this.save(); },
    addItem(key, text) {
      const list = this.get(key);
      const isTodo = ['homework', 'todos', 'habits', 'lifeTasks'].includes(key);
      const item = { id: uid(), text, done: false };
      list.push(item);
      this.set(key, list);
      return item;
    },
    deleteItem(key, id) {
      const list = this.get(key).filter(i => i.id !== id);
      this.set(key, list);
    },
    toggleItem(key, id) {
      const list = this.get(key).map(i => i.id === id ? { ...i, done: !i.done } : i);
      this.set(key, list);
    },
    getSchedule(day) {
      return (this._data.schedule[day] || []);
    },
    setSchedule(day, slots) {
      if (slots && slots.length > 0) this._data.schedule[day] = slots;
      else delete this._data.schedule[day];
      this.save();
    }
  };

  Store.load();

  /* ══════════════════════════════════════════
     §2  文件存储层 (IndexedDB)
     ══════════════════════════════════════════ */

  const FileDB = {
    db: null,
    open() {
      return new Promise((resolve, reject) => {
        if (this.db) return resolve(this.db);
        const req = indexedDB.open('workbench_files', 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('files')) {
            db.createObjectStore('files', { keyPath: 'id', autoIncrement: true });
          }
        };
        req.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
        req.onerror = () => reject(req.error);
      });
    },
    add(file, section) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const tx = db.transaction('files', 'readwrite');
        const store = tx.objectStore('files');
        const record = {
          name: file.name,
          size: file.size,
          type: file.type,
          blob: file,
          section: section,
          date: new Date().toISOString()
        };
        const req = store.add(record);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    getAll(section) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const tx = db.transaction('files', 'readonly');
        const store = tx.objectStore('files');
        const req = store.getAll();
        req.onsuccess = () => {
          const all = req.result || [];
          resolve(section ? all.filter(f => f.section === section) : all);
        };
        req.onerror = () => reject(req.error);
      });
    },
    get(id) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const tx = db.transaction('files', 'readonly');
        const req = tx.objectStore('files').get(id);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    delete(id) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const tx = db.transaction('files', 'readwrite');
        const req = tx.objectStore('files').delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    }
  };

  /* ══════════════════════════════════════════
     §3  列表配置 & 渲染
     ══════════════════════════════════════════ */

  // todo 类列表有 checkbox；badge 类列表用 "·" 分隔左文字和右标签
  const TODO_LISTS = ['homework', 'todos', 'habits', 'lifeTasks'];
  const BADGE_LISTS = ['exams', 'projects', 'team', 'meetings', 'wishlist', 'inspirations', 'challenges', 'dailyRecords', 'social'];

  const TODO_BADGE = {
    homework: { done: '已完成', undone: '待完成', color: 'pink' },
    todos: { done: '已完成', undone: '待办', color: 'teal' },
    habits: { done: '已打卡', undone: '未打卡', color: 'yellow-dark' },
    lifeTasks: { done: '已完成', undone: '待办', color: 'orange' }
  };

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  function renderTodoList(key) {
    const container = document.querySelector(`[data-list="${key}"]`);
    if (!container) return;
    const items = Store.get(key);
    const cfg = TODO_BADGE[key];
    container.innerHTML = '';

    if (items.length === 0) {
      container.innerHTML = `<div class="empty-state">还没有内容，在下方添加吧 ✦</div>`;
      return;
    }

    items.forEach(item => {
      const row = document.createElement('div');
      row.className = 'list-row todo-row';
      row.dataset.id = item.id;
      row.innerHTML = `
        <label class="checkbox-wrap">
          <input type="checkbox" ${item.done ? 'checked' : ''}>
          <span class="checkmark"></span>
        </label>
        <span class="row-left">${esc(item.text)}</span>
        <span class="row-right badge ${item.done ? 'gray-badge' : cfg.color + '-badge'}">${item.done ? cfg.done : cfg.undone}</span>
        <span class="item-delete" data-del="${key}">✕</span>
      `;
      // checkbox
      row.querySelector('input').addEventListener('change', () => {
        Store.toggleItem(key, item.id);
        renderTodoList(key);
        renderGlobalOverview();
      });
      // delete
      row.querySelector('[data-del]').addEventListener('click', (e) => {
        e.stopPropagation();
        Store.deleteItem(key, item.id);
        renderTodoList(key);
        renderGlobalOverview();
      });
      container.appendChild(row);
    });
  }

  function renderBadgeList(key) {
    const container = document.querySelector(`[data-list="${key}"]`);
    if (!container) return;
    const items = Store.get(key);
    container.innerHTML = '';

    if (items.length === 0) {
      container.innerHTML = `<div class="empty-state">还没有内容，在下方添加吧 ✦</div>`;
      return;
    }

    items.forEach(item => {
      const parts = item.text.split('·');
      const left = parts[0].trim();
      const right = parts.slice(1).join('·').trim();
      const row = document.createElement('div');
      row.className = 'list-row';
      row.dataset.id = item.id;
      row.innerHTML = `
        <span class="row-left">${esc(left)}</span>
        ${right ? `<span class="row-right badge gray-badge">${esc(right)}</span>` : ''}
        <span class="item-delete" data-del="${key}">✕</span>
      `;
      row.querySelector('[data-del]').addEventListener('click', (e) => {
        e.stopPropagation();
        Store.deleteItem(key, item.id);
        renderBadgeList(key);
        renderGlobalOverview();
      });
      container.appendChild(row);
    });
  }

  function renderAllLists() {
    TODO_LISTS.forEach(renderTodoList);
    BADGE_LISTS.forEach(renderBadgeList);
  }

  /* ══════════════════════════════════════════
     §4  课表系统 — 自动按星期显示今日课表
     ══════════════════════════════════════════ */

  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const WEEKDAYS_FULL = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  function renderTodaySchedule() {
    const container = document.querySelector('[data-list="todaySchedule"]');
    if (!container) return;
    const today = new Date().getDay();
    const courses = Store.getSchedule(today);

    // weekday tag
    const tag = document.getElementById('todayWeekday');
    if (tag) tag.textContent = `（${WEEKDAYS[today]}）`;

    container.innerHTML = '';
    if (courses.length === 0) {
      const hasAnySchedule = Object.keys(Store._data.schedule).length > 0;
      container.innerHTML = hasAnySchedule
        ? `<div class="empty-state">今天没有课 ✦ 享受自由时光吧</div>`
        : `<div class="empty-state">还没有设置课表<br>点击右上角「课表设置」开始 ✦</div>`;
      return;
    }

    courses.forEach(c => {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `
        <span class="row-left">${esc(c.period)}&nbsp;&nbsp;${esc(c.course)}</span>
        <span class="row-right muted">${esc(c.room)} · ${esc(c.teacher)}</span>
      `;
      container.appendChild(row);
    });
  }

  // schedule editor modal
  function initScheduleEditor() {
    const editor = document.getElementById('scheduleEditor');
    if (!editor) return;
    const days = [1, 2, 3, 4, 5, 6, 0]; // Mon-Sun

    editor.innerHTML = '';
    days.forEach(day => {
      const dayDiv = document.createElement('div');
      dayDiv.className = 'sched-day';
      const slots = Store.getSchedule(day);
      dayDiv.innerHTML = `
        <div class="sched-day-head">
          <span class="sched-day-label">${WEEKDAYS[day]}</span>
        </div>
        <div class="sched-slots" data-day="${day}"></div>
        <button class="sched-add-slot" data-add-slot="${day}">+ 添加课程</button>
      `;
      editor.appendChild(dayDiv);

      const slotsContainer = dayDiv.querySelector('.sched-slots');
      function renderSlots() {
        const currentSlots = Store.getSchedule(day);
        slotsContainer.innerHTML = '';
        if (currentSlots.length === 0) {
          slotsContainer.innerHTML = '<div style="font-size:9px;color:#aaa;padding:4px 0">暂无课程</div>';
          return;
        }
        currentSlots.forEach((s, idx) => {
          const slotDiv = document.createElement('div');
          slotDiv.className = 'sched-slot';
          slotDiv.innerHTML = `
            <input class="slot-period" placeholder="节次" value="${esc(s.period || '')}">
            <input class="slot-course" placeholder="课程名" value="${esc(s.course || '')}">
            <input class="slot-room" placeholder="教室" value="${esc(s.room || '')}">
            <input class="slot-teacher" placeholder="老师" value="${esc(s.teacher || '')}">
            <button class="slot-del">✕</button>
          `;
          slotDiv.querySelector('.slot-del').addEventListener('click', () => {
            const updated = Store.getSchedule(day);
            updated.splice(idx, 1);
            Store.setSchedule(day, updated);
            renderSlots();
          });
          // save on blur
          slotDiv.querySelectorAll('input').forEach(inp => {
            inp.addEventListener('blur', () => {
              const updated = Store.getSchedule(day);
              if (updated[idx]) {
                updated[idx].period = slotDiv.querySelector('.slot-period').value;
                updated[idx].course = slotDiv.querySelector('.slot-course').value;
                updated[idx].room = slotDiv.querySelector('.slot-room').value;
                updated[idx].teacher = slotDiv.querySelector('.slot-teacher').value;
                Store.setSchedule(day, updated);
              }
            });
          });
          slotsContainer.appendChild(slotDiv);
        });
      }

      dayDiv.querySelector('[data-add-slot]').addEventListener('click', () => {
        const updated = Store.getSchedule(day);
        updated.push({ period: '', course: '', room: '', teacher: '' });
        Store.setSchedule(day, updated);
        renderSlots();
      });

      renderSlots();
    });
  }

  document.getElementById('saveSchedule').addEventListener('click', () => {
    closeModal('scheduleModal');
    renderTodaySchedule();
    renderGlobalOverview();
  });

  /* ══════════════════════════════════════════
     §5  文件上传 — 真实拖拽 + 点击上传 + IndexedDB存储
     ══════════════════════════════════════════ */

  function getFileIcon(type, name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (type.includes('pdf') || ext === 'pdf') return { icon: '📄', cls: 'pdf' };
    if (type.includes('word') || ['doc', 'docx'].includes(ext)) return { icon: '📝', cls: 'doc' };
    if (type.includes('image') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return { icon: '🖼️', cls: 'img' };
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return { icon: '📦', cls: 'zip' };
    return { icon: '📎', cls: 'default' };
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  function formatDate(iso) {
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  }

  async function renderFileList(section) {
    const container = document.querySelector(`[data-file-list="${section}"]`);
    const countEl = document.getElementById(section + 'FileCount');
    if (!container) return;

    try {
      const files = await FileDB.getAll(section);
      if (countEl) countEl.textContent = files.length > 0 ? `${files.length} 个文件` : '';
      container.innerHTML = '';

      if (files.length === 0) return;

      files.forEach(f => {
        const ic = getFileIcon(f.type, f.name);
        const item = document.createElement('div');
        item.className = 'file-item';
        item.innerHTML = `
          <div class="file-icon ${ic.cls}">${ic.icon}</div>
          <div class="file-info">
            <div class="file-name">${esc(f.name)}</div>
            <div class="file-meta">${formatSize(f.size)} · ${formatDate(f.date)}</div>
          </div>
          <div class="file-actions">
            <button class="file-btn download" title="下载">⬇</button>
            <button class="file-btn delete" title="删除">✕</button>
          </div>
        `;
        // download
        item.querySelector('.download').addEventListener('click', async () => {
          const rec = await FileDB.get(f.id);
          if (!rec) return;
          const url = URL.createObjectURL(rec.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = rec.name;
          a.click();
          URL.revokeObjectURL(url);
        });
        // delete
        item.querySelector('.delete').addEventListener('click', async () => {
          await FileDB.delete(f.id);
          renderFileList(section);
        });
        container.appendChild(item);
      });
    } catch (e) {
      console.error('File list render error:', e);
    }
  }

  async function handleFiles(files, section) {
    for (const file of files) {
      try {
        await FileDB.add(file, section);
      } catch (e) {
        console.error('File save error:', e);
      }
    }
    renderFileList(section);
  }

  function initFileZones() {
    document.querySelectorAll('[data-file-zone]').forEach(zone => {
      const section = zone.dataset.fileZone;
      const fileInput = zone.querySelector(`[data-file-input="${section}"]`);

      // click to open file picker
      zone.addEventListener('click', (e) => {
        if (e.target.closest('.file-item')) return;
        if (fileInput) fileInput.click();
      });

      // file input change
      if (fileInput) {
        fileInput.addEventListener('change', (e) => {
          if (e.target.files.length > 0) {
            handleFiles(e.target.files, section);
            e.target.value = '';
          }
        });
      }

      // drag and drop
      zone.addEventListener('dragover', (e) => {
        e.preventDefault();
        zone.classList.add('drag-over');
      });
      zone.addEventListener('dragleave', () => {
        zone.classList.remove('drag-over');
      });
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        if (e.dataTransfer.files.length > 0) {
          handleFiles(e.dataTransfer.files, section);
        }
      });
    });
  }

  /* ══════════════════════════════════════════
     §6  自定义板块 — 用户可增删改
     ══════════════════════════════════════════ */

  let editingCustomId = null;

  function renderCustomBlocks(section) {
    const container = document.querySelector(`[data-custom="${section}"]`);
    const emptyHint = document.querySelector(`[data-empty="${section}-custom"]`);
    if (!container) return;
    const blocks = (Store._data.customBlocks[section] || []);
    container.innerHTML = '';

    if (blocks.length === 0) {
      if (emptyHint) emptyHint.style.display = 'block';
      return;
    }
    if (emptyHint) emptyHint.style.display = 'none';

    blocks.forEach(block => {
      const div = document.createElement('div');
      div.className = 'custom-block';
      div.innerHTML = `
        <div class="custom-block-title">★ ${esc(block.title)}</div>
        <div class="custom-block-content">${esc(block.content)}</div>
        <div class="custom-block-actions">
          <button class="custom-action-btn" data-edit-custom="${block.id}">✎ 编辑</button>
          <button class="custom-action-btn danger" data-del-custom="${block.id}">✕ 删除</button>
        </div>
      `;
      div.querySelector('[data-edit-custom]').addEventListener('click', () => {
        openCustomModal(section, block);
      });
      div.querySelector('[data-del-custom]').addEventListener('click', () => {
        const list = Store._data.customBlocks[section].filter(b => b.id !== block.id);
        Store._data.customBlocks[section] = list;
        Store.save();
        renderCustomBlocks(section);
      });
      container.appendChild(div);
    });
  }

  function openCustomModal(section, existing) {
    editingCustomId = existing ? existing.id : null;
    const modal = document.getElementById('customModal');
    const titleEl = document.getElementById('customModalTitle');
    const titleInput = document.getElementById('customTitle');
    const contentInput = document.getElementById('customContent');

    if (existing) {
      titleEl.textContent = '✎ 编辑板块';
      titleInput.value = existing.title;
      contentInput.value = existing.content;
    } else {
      titleEl.textContent = '+ 添加自定义板块';
      titleInput.value = '';
      contentInput.value = '';
    }
    modal.dataset.section = section;
    openModal('customModal');
    setTimeout(() => titleInput.focus(), 300);
  }

  document.getElementById('saveCustom').addEventListener('click', () => {
    const section = document.getElementById('customModal').dataset.section;
    const title = document.getElementById('customTitle').value.trim();
    const content = document.getElementById('customContent').value.trim();
    if (!title) return;

    const blocks = Store._data.customBlocks[section] || [];
    if (editingCustomId) {
      const idx = blocks.findIndex(b => b.id === editingCustomId);
      if (idx >= 0) {
        blocks[idx] = { ...blocks[idx], title, content };
      }
    } else {
      blocks.push({ id: uid(), title, content });
    }
    Store._data.customBlocks[section] = blocks;
    Store.save();
    renderCustomBlocks(section);
    closeModal('customModal');
  });

  /* ══════════════════════════════════════════
     §7  灵感便签 — 增删
     ══════════════════════════════════════════ */

  let editingNoteId = null;

  function renderStickyNotes() {
    const container = document.querySelector('[data-list="stickyNotes"]');
    const emptyHint = document.querySelector('[data-empty="notes"]');
    if (!container) return;
    const notes = Store.get('stickyNotes');
    container.innerHTML = '';

    if (notes.length === 0) {
      if (emptyHint) emptyHint.style.display = 'block';
      return;
    }
    if (emptyHint) emptyHint.style.display = 'none';

    notes.forEach(note => {
      const div = document.createElement('div');
      div.className = 'sticky-note';
      div.innerHTML = `
        <span class="sticky-del" data-del-note="${note.id}">✕</span>
        <p class="sticky-quote">"${esc(note.quote)}"</p>
        <p class="sticky-body">${esc(note.body)}</p>
        <div class="sticky-star">✦</div>
      `;
      div.querySelector('[data-del-note]').addEventListener('click', (e) => {
        e.stopPropagation();
        Store.deleteItem('stickyNotes', note.id);
        renderStickyNotes();
      });
      container.appendChild(div);
    });
  }

  document.querySelector('[data-action="addNote"]').addEventListener('click', () => {
    editingNoteId = null;
    document.getElementById('noteQuote').value = '';
    document.getElementById('noteBody').value = '';
    openModal('noteModal');
    setTimeout(() => document.getElementById('noteQuote').focus(), 300);
  });

  document.getElementById('saveNote').addEventListener('click', () => {
    const quote = document.getElementById('noteQuote').value.trim();
    const body = document.getElementById('noteBody').value.trim();
    if (!quote && !body) return;
    Store.addItem('stickyNotes', { quote: quote || '无题', body: body || '' });
    // addItem expects string; override
    const notes = Store.get('stickyNotes');
    notes[notes.length - 1] = { id: uid(), quote: quote || '无题', body: body || '' };
    Store.set('stickyNotes', notes);
    renderStickyNotes();
    closeModal('noteModal');
  });

  /* ══════════════════════════════════════════
     §8  全局速览 — 动态统计
     ══════════════════════════════════════════ */

  function renderGlobalOverview() {
    const container = document.getElementById('globalOverview');
    if (!container) return;
    const today = new Date().getDay();
    const todayCourses = Store.getSchedule(today).length;
    const pendingTodos = Store.get('todos').filter(t => !t.done).length;
    const pendingHw = Store.get('homework').filter(t => !t.done).length;
    const wishlistCount = Store.get('wishlist').length;
    const inspirationCount = Store.get('inspirations').length;
    const activeChallenges = Store.get('challenges').length;

    container.innerHTML = `
      <div class="mini-card blue" data-goto="study">
        <div class="mini-card-icon">📅</div>
        <div class="mini-card-label">今日课表</div>
        <div class="mini-card-value">${todayCourses} 节课</div>
      </div>
      <div class="mini-card teal" data-goto="work">
        <div class="mini-card-icon">✅</div>
        <div class="mini-card-label">今日待办</div>
        <div class="mini-card-value">${pendingTodos} 项待完成</div>
      </div>
      <div class="mini-card pink" data-goto="life">
        <div class="mini-card-icon">🛒</div>
        <div class="mini-card-label">种草清单</div>
        <div class="mini-card-value">${wishlistCount} 件心动</div>
      </div>
      <div class="mini-card lavender" data-goto="life">
        <div class="mini-card-icon">💡</div>
        <div class="mini-card-label">灵感池</div>
        <div class="mini-card-value">${inspirationCount} 条灵感</div>
      </div>
      <div class="mini-card yellow" data-goto="me">
        <div class="mini-card-icon">🏆</div>
        <div class="mini-card-label">挑战进度</div>
        <div class="mini-card-value">${activeChallenges} 个进行中</div>
      </div>
      <div class="mini-card blue" data-goto="study">
        <div class="mini-card-icon">📝</div>
        <div class="mini-card-label">待完成作业</div>
        <div class="mini-card-value">${pendingHw} 项</div>
      </div>
    `;
    // re-bind goto clicks
    container.querySelectorAll('[data-goto]').forEach(el => {
      el.addEventListener('click', () => switchPanel(el.dataset.goto));
    });
  }

  /* ══════════════════════════════════════════
     §9  添加行 — 通用输入处理
     ══════════════════════════════════════════ */

  function initAddRows() {
    document.querySelectorAll('[data-add-btn]').forEach(btn => {
      const key = btn.dataset.addBtn;
      const input = document.querySelector(`[data-add-input="${key}"]`);
      if (!input) return;

      function doAdd() {
        const text = input.value.trim();
        if (!text) return;
        Store.addItem(key, text);
        input.value = '';
        if (TODO_LISTS.includes(key)) renderTodoList(key);
        else renderBadgeList(key);
        renderGlobalOverview();
      }

      btn.addEventListener('click', doAdd);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') doAdd();
      });
    });
  }

  /* ══════════════════════════════════════════
     §10  弹窗系统
     ══════════════════════════════════════════ */

  function openModal(id) {
    document.getElementById(id).classList.add('active');
  }
  function closeModal(id) {
    document.getElementById(id).classList.remove('active');
  }

  // close buttons
  document.querySelectorAll('[data-close-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.closest('.modal-overlay').classList.remove('active');
    });
  });
  // click overlay to close
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.remove('active');
    });
  });

  // schedule button
  document.querySelector('[data-action="openSchedule"]').addEventListener('click', () => {
    initScheduleEditor();
    openModal('scheduleModal');
  });

  // custom block add button
  document.querySelector('[data-action="addCustom"]').addEventListener('click', () => {
    openCustomModal('study', null);
  });

  /* ══════════════════════════════════════════
     §11  面板切换
     ══════════════════════════════════════════ */

  const navItems = document.querySelectorAll('.nav-item');
  const panels = document.querySelectorAll('.panel');

  function switchPanel(targetPanel) {
    navItems.forEach(item => {
      item.classList.toggle('active', item.dataset.panel === targetPanel);
    });
    panels.forEach(panel => {
      panel.classList.toggle('active', panel.dataset.panel === targetPanel);
    });
    const activePanel = document.querySelector(`.panel[data-panel="${targetPanel}"] .panel-scroll`);
    if (activePanel) activePanel.scrollTop = 0;
  }

  navItems.forEach(item => {
    item.addEventListener('click', () => switchPanel(item.dataset.panel));
  });

  document.querySelectorAll('[data-goto]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = el.dataset.goto;
      if (target) switchPanel(target);
    });
  });

  /* ══════════════════════════════════════════
     §12  AI 报告 Tab
     ══════════════════════════════════════════ */

  const aiTabs = document.querySelectorAll('.ai-tab');
  const reportData = {
    week: { scores: [85, 72, 90, 68], summary: '学习完成率提升 12%，工作项目推进顺利。建议下周增加运动打卡频率，平衡生活节奏。', tag: '✦ 本周亮点' },
    month: { scores: [78, 80, 85, 72], summary: '本月整体效率稳步上升，读书挑战圆满完成。社交活动略有减少，建议下月多与朋友互动。', tag: '✦ 本月亮点' },
    year: { scores: [82, 75, 88, 70], summary: '年度目标完成率 82%，学业和工作均有显著进展。生活平衡度有待提升，明年重点关注身心健康。', tag: '✦ 年度亮点' }
  };

  aiTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      aiTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const data = reportData[tab.dataset.tab];
      if (!data) return;
      const scoreRings = document.querySelectorAll('.score-ring');
      const circumference = 2 * Math.PI * 34;
      scoreRings.forEach((ring, i) => {
        const score = data.scores[i];
        const offset = circumference - (score / 100) * circumference;
        const fill = ring.querySelector('.score-fill');
        const num = ring.querySelector('.score-num');
        if (fill) fill.style.strokeDashoffset = offset;
        if (num) animateNumber(num, parseInt(num.textContent), score, 600);
      });
      const summary = document.querySelector('.ai-summary');
      if (summary) {
        summary.querySelector('.ai-tag').textContent = data.tag;
        summary.querySelector('p').textContent = data.summary;
      }
    });
  });

  function animateNumber(el, from, to, duration) {
    const start = performance.now();
    function update(now) {
      const progress = Math.min((now - start) / duration, 1);
      el.textContent = Math.round(from + (to - from) * progress);
      if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
  }

  // initial score animation
  setTimeout(() => {
    document.querySelectorAll('.score-fill').forEach(fill => {
      const current = fill.style.strokeDashoffset;
      fill.style.strokeDashoffset = '213.6';
      setTimeout(() => { fill.style.strokeDashoffset = current; }, 50);
    });
  }, 300);

  /* ══════════════════════════════════════════
     §13  时间问候
     ══════════════════════════════════════════ */

  function updateGreeting() {
    const now = new Date();
    const hour = now.getHours();
    let greeting = '你好';
    if (hour < 6) greeting = '夜深了';
    else if (hour < 9) greeting = '早上好';
    else if (hour < 12) greeting = '上午好';
    else if (hour < 14) greeting = '中午好';
    else if (hour < 18) greeting = '下午好';
    else if (hour < 22) greeting = '晚上好';
    else greeting = '夜深了';

    const greetingEl = document.getElementById('greetingText');
    if (greetingEl) greetingEl.textContent = greeting + ' ✦';

    const days = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
    const dateEl = document.getElementById('greetingDate');
    if (dateEl) dateEl.textContent = `${now.getMonth() + 1}月${now.getDate()}日 ${days[now.getDay()]}`;

    const timeEl = document.getElementById('statusTime');
    if (timeEl) {
      timeEl.textContent = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
    }
  }

  updateGreeting();
  setInterval(updateGreeting, 30000);

  // re-render schedule at midnight (or every 5 min check)
  setInterval(() => {
    const now = new Date();
    if (now.getHours() === 0 && now.getMinutes() < 2) {
      renderTodaySchedule();
    }
  }, 60000);

  /* ══════════════════════════════════════════
     §14  键盘导航 (无障碍)
     ══════════════════════════════════════════ */

  navItems.forEach(item => {
    item.setAttribute('tabindex', '0');
    item.setAttribute('role', 'button');
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        item.click();
      }
    });
  });

  /* ══════════════════════════════════════════
     §15  初始化
     ══════════════════════════════════════════ */

  function init() {
    renderAllLists();
    renderTodaySchedule();
    renderStickyNotes();
    renderCustomBlocks('study');
    renderGlobalOverview();
    renderFileList('study');
    renderFileList('work');
    initFileZones();
    initAddRows();
    console.log('✦ 个人工作台 v2 已就绪 — 数据持久化 + 文件存储 + 课表自动识别');
  }

  init();
})();
