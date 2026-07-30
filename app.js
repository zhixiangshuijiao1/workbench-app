/* ============================================
   ✦ 个人工作台 · AI 智能交互逻辑 v4
   结构化输入 + AI大模型 + 关系网络图谱
   ============================================ */

(function () {
  'use strict';

  /* ══════════════════════════════════════════
     §1  数据存储层 (localStorage)
     ══════════════════════════════════════════ */

  const STORE_KEY = 'workbench_data_v2';
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const defaultData = {
    schedule: {},
    homework: [],          // [{id, subject, content, dueDate, done}]
    exams: [],             // [{id, name, date, note}]
    todos: [],             // [{id, text, done}]
    projects: [],          // [{id, name, desc, tasks: [{id, text, done}]}]
    team: [],              // [{id, name, role, notes, connections: [id,...]}]
    meetings: [],          // [{id, name, date, agenda: [], decisions, aiAnalysis}]
    wishlist: [],          // [{id, text}]
    habits: [],            // [{id, text, done}]
    inspirations: [],      // [{id, text}]
    lifeTasks: [],         // [{id, text, done}]
    challenges: [],        // [{id, text}]
    dailyRecords: [],      // [{id, text}]
    social: [],            // [{id, name, type, notes, connections: [id,...]}]
    stickyNotes: [],       // [{id, quote, body}]
    customBlocks: { study: [], work: [], life: [], me: [], global: [] },
    aiConfig: { provider: 'deepseek', apiKey: '', endpoint: '', model: '' },
    aiReports: {}
  };

  const Store = {
    _data: null,
    load() {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        this._data = raw ? JSON.parse(raw) : structuredClone(defaultData);
        for (const k in defaultData) {
          if (!(k in this._data)) this._data[k] = structuredClone(defaultData[k]);
        }
        this._migrate();
      } catch { this._data = structuredClone(defaultData); }
      return this._data;
    },
    _migrate() {
      // social/team: {id, text} -> {id, name, type/role, notes, connections}
      if (this._data.social) {
        this._data.social = this._data.social.map(item => {
          if (item.name) return item;
          const parts = (item.text || '').split('·');
          return { id: item.id, name: parts[0]?.trim() || '未知', type: parts[1]?.trim() || '其他', notes: '', connections: [] };
        });
      }
      if (this._data.team) {
        this._data.team = this._data.team.map(item => {
          if (item.name) return item;
          const parts = (item.text || '').split('·');
          return { id: item.id, name: parts[0]?.trim() || '未知', role: parts[1]?.trim() || '其他', notes: '', connections: [] };
        });
      }
      // homework: {id, text, done} -> {id, subject, content, dueDate, done}
      if (this._data.homework) {
        this._data.homework = this._data.homework.map(item => {
          if (item.subject) return item;
          const parts = (item.text || '').split('·');
          return { id: item.id, subject: parts[0]?.trim() || '通用', content: parts.slice(1).join('·').trim() || item.text || '', dueDate: '', done: item.done || false };
        });
      }
      // exams: {id, text} -> {id, name, date, note}
      if (this._data.exams) {
        this._data.exams = this._data.exams.map(item => {
          if (item.name) return item;
          const parts = (item.text || '').split('·');
          return { id: item.id, name: parts[0]?.trim() || item.text || '', date: parts[1]?.trim() || '', note: '' };
        });
      }
      // projects: {id, text} -> {id, name, desc, tasks: []}
      if (this._data.projects) {
        this._data.projects = this._data.projects.map(item => {
          if (item.name) return item;
          return { id: item.id, name: item.text || '', desc: '', tasks: [] };
        });
      }
      // meetings: {id, text} -> {id, name, date, agenda: [], decisions: ''}
      if (this._data.meetings) {
        this._data.meetings = this._data.meetings.map(item => {
          if (item.name) return item;
          return { id: item.id, name: item.text || '', date: '', agenda: [], decisions: '' };
        });
      }
      // Ensure customBlocks has all sections
      if (!this._data.customBlocks) this._data.customBlocks = {};
      for (const sec of ['study', 'work', 'life', 'me', 'global']) {
        if (!this._data.customBlocks[sec]) this._data.customBlocks[sec] = [];
      }
    },
    save() { localStorage.setItem(STORE_KEY, JSON.stringify(this._data)); },
    get(key) { return this._data[key] || (Array.isArray(defaultData[key]) ? [] : {}); },
    set(key, val) { this._data[key] = val; this.save(); },
    addItem(key, text) {
      const list = this.get(key);
      list.push({ id: uid(), text, done: false });
      this.set(key, list);
    },
    deleteItem(key, id) {
      this.set(key, this.get(key).filter(i => i.id !== id));
    },
    toggleItem(key, id) {
      this.set(key, this.get(key).map(i => i.id === id ? { ...i, done: !i.done } : i));
    },
    getSchedule(day) { return (this._data.schedule[day] || []); },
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
          if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id', autoIncrement: true });
        };
        req.onsuccess = (e) => { this.db = e.target.result; resolve(this.db); };
        req.onerror = () => reject(req.error);
      });
    },
    add(file, section) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const tx = db.transaction('files', 'readwrite');
        const req = tx.objectStore('files').add({ name: file.name, size: file.size, type: file.type, blob: file, section, date: new Date().toISOString() });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    getAll(section) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const req = db.transaction('files', 'readonly').objectStore('files').getAll();
        req.onsuccess = () => resolve((req.result || []).filter(f => !section || f.section === section));
        req.onerror = () => reject(req.error);
      });
    },
    get(id) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const req = db.transaction('files', 'readonly').objectStore('files').get(id);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    delete(id) {
      return new Promise(async (resolve, reject) => {
        const db = await this.open();
        const req = db.transaction('files', 'readwrite').objectStore('files').delete(id);
        req.onsuccess = () => resolve();
        req.onerror = () => reject(req.error);
      });
    }
  };

  /* ══════════════════════════════════════════
     §3  简单列表渲染 (todos/habits/lifeTasks/wishlist/inspirations/challenges/dailyRecords)
     ══════════════════════════════════════════ */

  const TODO_LISTS = ['todos', 'habits', 'lifeTasks'];
  const BADGE_LISTS = ['wishlist', 'inspirations', 'challenges', 'dailyRecords'];

  const TODO_BADGE = {
    todos: { done: '已完成', undone: '待办', color: 'teal' },
    habits: { done: '已打卡', undone: '未打卡', color: 'yellow-dark' },
    lifeTasks: { done: '已完成', undone: '待办', color: 'orange' }
  };

  function esc(s) {
    const d = document.createElement('div');
    d.textContent = s == null ? '' : String(s);
    return d.innerHTML;
  }

  function renderTodoList(key) {
    const container = document.querySelector(`[data-list="${key}"]`);
    if (!container) return;
    const items = Store.get(key);
    const cfg = TODO_BADGE[key];
    container.innerHTML = '';
    if (items.length === 0) { container.innerHTML = `<div class="empty-state">还没有内容，在下方添加吧 ✦</div>`; return; }
    items.forEach(item => {
      const row = document.createElement('div');
      row.className = 'list-row todo-row';
      row.dataset.id = item.id;
      row.innerHTML = `<label class="checkbox-wrap"><input type="checkbox" ${item.done ? 'checked' : ''}><span class="checkmark"></span></label><span class="row-left">${esc(item.text)}</span><span class="row-right badge ${item.done ? 'gray-badge' : cfg.color + '-badge'}">${item.done ? cfg.done : cfg.undone}</span><span class="item-delete" data-del="${key}">✕</span>`;
      row.querySelector('input').addEventListener('change', () => { Store.toggleItem(key, item.id); renderTodoList(key); renderGlobalOverview(); });
      row.querySelector('[data-del]').addEventListener('click', (e) => { e.stopPropagation(); Store.deleteItem(key, item.id); renderTodoList(key); renderGlobalOverview(); });
      container.appendChild(row);
    });
  }

  function renderBadgeList(key) {
    const container = document.querySelector(`[data-list="${key}"]`);
    if (!container) return;
    const items = Store.get(key);
    container.innerHTML = '';
    if (items.length === 0) { container.innerHTML = `<div class="empty-state">还没有内容，在下方添加吧 ✦</div>`; return; }
    items.forEach(item => {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.dataset.id = item.id;
      row.innerHTML = `<span class="row-left">${esc(item.text)}</span><span class="item-delete" data-del="${key}">✕</span>`;
      row.querySelector('[data-del]').addEventListener('click', (e) => { e.stopPropagation(); Store.deleteItem(key, item.id); renderBadgeList(key); renderGlobalOverview(); });
      container.appendChild(row);
    });
  }

  function renderAllSimpleLists() {
    TODO_LISTS.forEach(renderTodoList);
    BADGE_LISTS.forEach(renderBadgeList);
  }

  /* ══════════════════════════════════════════
     §4  课表系统
     ══════════════════════════════════════════ */

  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function renderTodaySchedule() {
    const container = document.querySelector('[data-list="todaySchedule"]');
    if (!container) return;
    const today = new Date().getDay();
    const courses = Store.getSchedule(today);
    const tag = document.getElementById('todayWeekday');
    if (tag) tag.textContent = `（${WEEKDAYS[today]}）`;
    container.innerHTML = '';
    if (courses.length === 0) {
      const hasAny = Object.keys(Store._data.schedule).length > 0;
      container.innerHTML = hasAny ? `<div class="empty-state">今天没有课 ✦ 享受自由时光吧</div>` : `<div class="empty-state">还没有设置课表<br>点击右上角「课表设置」开始 ✦</div>`;
      return;
    }
    courses.forEach(c => {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `<span class="row-left">${esc(c.period)}&nbsp;&nbsp;${esc(c.course)}</span><span class="row-right muted">${esc(c.room)} · ${esc(c.teacher)}</span>`;
      container.appendChild(row);
    });
  }

  function initScheduleEditor() {
    const editor = document.getElementById('scheduleEditor');
    if (!editor) return;
    const days = [1, 2, 3, 4, 5, 6, 0];
    editor.innerHTML = '';
    days.forEach(day => {
      const dayDiv = document.createElement('div');
      dayDiv.className = 'sched-day';
      dayDiv.innerHTML = `<div class="sched-day-head"><span class="sched-day-label">${WEEKDAYS[day]}</span></div><div class="sched-slots" data-day="${day}"></div><button class="sched-add-slot" data-add-slot="${day}">+ 添加课程</button>`;
      editor.appendChild(dayDiv);
      const slotsContainer = dayDiv.querySelector('.sched-slots');
      function renderSlots() {
        const currentSlots = Store.getSchedule(day);
        slotsContainer.innerHTML = '';
        if (currentSlots.length === 0) { slotsContainer.innerHTML = '<div style="font-size:9px;color:#aaa;padding:4px 0">暂无课程</div>'; return; }
        currentSlots.forEach((s, idx) => {
          const slotDiv = document.createElement('div');
          slotDiv.className = 'sched-slot';
          slotDiv.innerHTML = `<input class="slot-period" placeholder="节次" value="${esc(s.period || '')}"><input class="slot-course" placeholder="课程名" value="${esc(s.course || '')}"><input class="slot-room" placeholder="教室" value="${esc(s.room || '')}"><input class="slot-teacher" placeholder="老师" value="${esc(s.teacher || '')}"><button class="slot-del">✕</button>`;
          slotDiv.querySelector('.slot-del').addEventListener('click', () => { const u = Store.getSchedule(day); u.splice(idx, 1); Store.setSchedule(day, u); renderSlots(); });
          slotDiv.querySelectorAll('input').forEach(inp => inp.addEventListener('blur', () => { const u = Store.getSchedule(day); if (u[idx]) { u[idx].period = slotDiv.querySelector('.slot-period').value; u[idx].course = slotDiv.querySelector('.slot-course').value; u[idx].room = slotDiv.querySelector('.slot-room').value; u[idx].teacher = slotDiv.querySelector('.slot-teacher').value; Store.setSchedule(day, u); } }));
          slotsContainer.appendChild(slotDiv);
        });
      }
      dayDiv.querySelector('[data-add-slot]').addEventListener('click', () => { const u = Store.getSchedule(day); u.push({ period: '', course: '', room: '', teacher: '' }); Store.setSchedule(day, u); renderSlots(); });
      renderSlots();
    });
  }

  document.getElementById('saveSchedule').addEventListener('click', () => { closeModal('scheduleModal'); renderTodaySchedule(); renderGlobalOverview(); });

  /* ══════════════════════════════════════════
     §5  文件上传
     ══════════════════════════════════════════ */

  function getFileIcon(type, name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    if (type.includes('pdf') || ext === 'pdf') return { icon: '📄', cls: 'pdf' };
    if (type.includes('word') || ['doc', 'docx'].includes(ext)) return { icon: '📝', cls: 'doc' };
    if (type.includes('image') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return { icon: '🖼️', cls: 'img' };
    if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return { icon: '📦', cls: 'zip' };
    return { icon: '📎', cls: 'default' };
  }

  function formatSize(bytes) { return bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'; }
  function formatDate(iso) { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`; }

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
        item.innerHTML = `<div class="file-icon ${ic.cls}">${ic.icon}</div><div class="file-info"><div class="file-name">${esc(f.name)}</div><div class="file-meta">${formatSize(f.size)} · ${formatDate(f.date)}</div></div><div class="file-actions"><button class="file-btn download" title="下载">⬇</button><button class="file-btn delete" title="删除">✕</button></div>`;
        item.querySelector('.download').addEventListener('click', async () => { const rec = await FileDB.get(f.id); if (!rec) return; const url = URL.createObjectURL(rec.blob); const a = document.createElement('a'); a.href = url; a.download = rec.name; a.click(); URL.revokeObjectURL(url); });
        item.querySelector('.delete').addEventListener('click', async () => { await FileDB.delete(f.id); renderFileList(section); });
        container.appendChild(item);
      });
    } catch (e) { console.error('File list error:', e); }
  }

  async function handleFiles(files, section) { for (const file of files) { try { await FileDB.add(file, section); } catch (e) { console.error('File save error:', e); } } renderFileList(section); }

  function initFileZones() {
    document.querySelectorAll('[data-file-zone]').forEach(zone => {
      const section = zone.dataset.fileZone;
      const fileInput = zone.querySelector(`[data-file-input="${section}"]`);
      zone.addEventListener('click', (e) => { if (e.target.closest('.file-item')) return; if (fileInput) fileInput.click(); });
      if (fileInput) fileInput.addEventListener('change', (e) => { if (e.target.files.length > 0) { handleFiles(e.target.files, section); e.target.value = ''; } });
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
      zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('drag-over'); if (e.dataTransfer.files.length > 0) handleFiles(e.dataTransfer.files, section); });
    });
  }

  /* ══════════════════════════════════════════
     §6  ★ 作业系统 (结构化: 科目+内容+截止日)
     ══════════════════════════════════════════ */

  const SUBJECT_COLORS = ['blue-sub', 'pink-sub', 'mint-sub', 'yellow-sub', 'lavender-sub', 'teal-sub'];
  let subjectColorMap = {};
  let subjectColorIdx = 0;

  function getSubjectColor(subject) {
    if (!subject) return 'blue-sub';
    if (!subjectColorMap[subject]) {
      subjectColorMap[subject] = SUBJECT_COLORS[subjectColorIdx % SUBJECT_COLORS.length];
      subjectColorIdx++;
    }
    return subjectColorMap[subject];
  }

  function renderHomework() {
    const container = document.querySelector('[data-list="homework"]');
    if (!container) return;
    const items = Store.get('homework');
    container.innerHTML = '';
    if (items.length === 0) { container.innerHTML = `<div class="empty-state">还没有作业，点击「添加作业」✦</div>`; return; }
    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'hw-item';
      const subColor = getSubjectColor(item.subject);
      let dueHtml = '';
      if (item.dueDate) {
        const due = new Date(item.dueDate);
        const today = new Date(); today.setHours(0,0,0,0);
        const diff = Math.ceil((due - today) / 86400000);
        if (diff < 0) dueHtml = `<span class="hw-due">已过期</span>`;
        else if (diff === 0) dueHtml = `<span class="hw-due">今天截止</span>`;
        else if (diff <= 3) dueHtml = `<span class="hw-due">${diff}天后截止</span>`;
        else dueHtml = `<span class="hw-due normal">${item.dueDate}截止</span>`;
      }
      div.innerHTML = `
        <div class="hw-item-top">
          <label class="checkbox-wrap"><input type="checkbox" ${item.done ? 'checked' : ''}><span class="checkmark"></span></label>
          <span class="hw-subject ${subColor}">${esc(item.subject || '通用')}</span>
          <span class="hw-content" style="${item.done ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(item.content)}</span>
          ${dueHtml}
          <span class="item-delete" data-del-hw="${item.id}">✕</span>
        </div>`;
      div.querySelector('input').addEventListener('change', () => {
        Store._data.homework = Store._data.homework.map(h => h.id === item.id ? { ...h, done: !h.done } : h);
        Store.save(); renderHomework(); renderGlobalOverview();
      });
      div.querySelector('[data-del-hw]').addEventListener('click', (e) => {
        e.stopPropagation();
        Store._data.homework = Store._data.homework.filter(h => h.id !== item.id);
        Store.save(); renderHomework(); renderGlobalOverview();
      });
      container.appendChild(div);
    });
  }

  let editingHwId = null;

  function openHomeworkModal(id) {
    editingHwId = id || null;
    const existing = id ? Store._data.homework.find(h => h.id === id) : null;
    document.getElementById('homeworkModalTitle').textContent = existing ? '✎ 编辑作业' : '+ 添加作业';
    document.getElementById('hwSubject').value = existing ? existing.subject : '';
    document.getElementById('hwContent').value = existing ? existing.content : '';
    document.getElementById('hwDueDate').value = existing ? (existing.dueDate || '') : '';
    openModal('homeworkModal');
    setTimeout(() => document.getElementById('hwSubject').focus(), 300);
  }

  document.querySelector('[data-action="addHomework"]').addEventListener('click', () => openHomeworkModal(null));

  document.getElementById('saveHomework').addEventListener('click', () => {
    const subject = document.getElementById('hwSubject').value.trim();
    const content = document.getElementById('hwContent').value.trim();
    const dueDate = document.getElementById('hwDueDate').value;
    if (!content) return;
    if (editingHwId) {
      Store._data.homework = Store._data.homework.map(h => h.id === editingHwId ? { ...h, subject: subject || '通用', content, dueDate } : h);
    } else {
      Store._data.homework.push({ id: uid(), subject: subject || '通用', content, dueDate, done: false });
    }
    Store.save(); closeModal('homeworkModal'); renderHomework(); renderGlobalOverview();
  });

  /* ══════════════════════════════════════════
     §7  ★ 考试日历 (名称+日期+倒计时)
     ══════════════════════════════════════════ */

  function renderExams() {
    const container = document.querySelector('[data-list="exams"]');
    if (!container) return;
    const items = Store.get('exams');
    container.innerHTML = '';
    if (items.length === 0) { container.innerHTML = `<div class="empty-state">还没有考试安排 ✦</div>`; return; }

    // Sort by date
    items.sort((a, b) => (a.date || '9999') > (b.date || '9999') ? 1 : -1);

    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'exam-item';
      let countdownHtml = '';
      if (item.date) {
        const exam = new Date(item.date);
        const today = new Date(); today.setHours(0,0,0,0);
        const diff = Math.ceil((exam - today) / 86400000);
        let cls = 'normal', text = item.date;
        if (diff < 0) { cls = 'passed'; text = '已结束'; }
        else if (diff === 0) { cls = 'urgent'; text = '今天！'; }
        else if (diff <= 7) { cls = 'urgent'; text = `${diff}天后`; }
        else if (diff <= 30) { cls = 'soon'; text = `${diff}天后`; }
        else { cls = 'normal'; text = `${diff}天后`; }
        countdownHtml = `<span class="exam-countdown ${cls}">${text}</span>`;
      }
      div.innerHTML = `
        <div class="exam-info">
          <div class="exam-name">${esc(item.name)}</div>
          ${item.note ? `<div class="exam-note">${esc(item.note)}</div>` : ''}
          ${item.date ? `<div class="exam-note">📅 ${item.date}</div>` : ''}
        </div>
        ${countdownHtml}
        <span class="item-delete" data-del-exam="${item.id}">✕</span>`;
      div.querySelector('[data-del-exam]').addEventListener('click', (e) => {
        e.stopPropagation();
        Store._data.exams = Store._data.exams.filter(x => x.id !== item.id);
        Store.save(); renderExams(); renderGlobalOverview();
      });
      container.appendChild(div);
    });
  }

  let editingExamId = null;

  function openExamModal(id) {
    editingExamId = id || null;
    const existing = id ? Store._data.exams.find(x => x.id === id) : null;
    document.getElementById('examModalTitle').textContent = existing ? '✎ 编辑考试' : '+ 添加考试/证书';
    document.getElementById('examName').value = existing ? existing.name : '';
    document.getElementById('examDate').value = existing ? (existing.date || '') : '';
    document.getElementById('examNote').value = existing ? (existing.note || '') : '';
    openModal('examModal');
    setTimeout(() => document.getElementById('examName').focus(), 300);
  }

  document.querySelector('[data-action="addExam"]').addEventListener('click', () => openExamModal(null));

  document.getElementById('saveExam').addEventListener('click', () => {
    const name = document.getElementById('examName').value.trim();
    const date = document.getElementById('examDate').value;
    const note = document.getElementById('examNote').value.trim();
    if (!name) return;
    if (editingExamId) {
      Store._data.exams = Store._data.exams.map(x => x.id === editingExamId ? { ...x, name, date, note } : x);
    } else {
      Store._data.exams.push({ id: uid(), name, date, note });
    }
    Store.save(); closeModal('examModal'); renderExams(); renderGlobalOverview();
  });

  /* ══════════════════════════════════════════
     §8  ★ 项目看板 (名称+描述+子任务)
     ══════════════════════════════════════════ */

  function renderProjects() {
    const container = document.querySelector('[data-list="projects"]');
    if (!container) return;
    const items = Store.get('projects');
    container.innerHTML = '';
    if (items.length === 0) { container.innerHTML = `<div class="empty-state">还没有项目，点击「添加项目」✦</div>`; return; }
    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'project-item';
      const tasks = item.tasks || [];
      const doneCount = tasks.filter(t => t.done).length;
      const progress = tasks.length > 0 ? `${doneCount}/${tasks.length}` : '0/0';
      div.innerHTML = `
        <div class="project-head" data-toggle-project="${item.id}">
          <span class="project-arrow">▶</span>
          <span class="project-name">${esc(item.name)}</span>
          <span class="project-progress">${progress}</span>
        </div>
        <div class="project-body">
          ${item.desc ? `<div class="project-desc">${esc(item.desc)}</div>` : ''}
          <div class="subtask-list" data-subtasks="${item.id}"></div>
          <div class="subtask-add-inline" data-subtask-add="${item.id}">
            <input type="text" placeholder="添加子任务..." data-subtask-input="${item.id}">
            <button data-subtask-btn="${item.id}">添加</button>
          </div>
          <div class="project-actions">
            <button data-edit-project="${item.id}">✎ 编辑</button>
            <button class="danger" data-del-project="${item.id}">✕ 删除</button>
          </div>
        </div>`;

      // Render sub-tasks
      const subList = div.querySelector(`[data-subtasks="${item.id}"]`);
      tasks.forEach(task => {
        const tr = document.createElement('div');
        tr.className = 'subtask-row';
        tr.innerHTML = `<label class="checkbox-wrap"><input type="checkbox" ${task.done ? 'checked' : ''}><span class="checkmark"></span></label><span class="subtask-text ${task.done ? 'done' : ''}">${esc(task.text)}</span>`;
        tr.querySelector('input').addEventListener('change', () => {
          const proj = Store._data.projects.find(p => p.id === item.id);
          if (proj) {
            proj.tasks = proj.tasks.map(t => t.id === task.id ? { ...t, done: !t.done } : t);
            Store.save(); renderProjects();
          }
        });
        subList.appendChild(tr);
      });

      // Toggle expand
      div.querySelector('[data-toggle-project]').addEventListener('click', () => div.classList.toggle('expanded'));

      // Add sub-task
      const subInput = div.querySelector(`[data-subtask-input="${item.id}"]`);
      const subBtn = div.querySelector(`[data-subtask-btn="${item.id}"]`);
      function addSub() {
        const text = subInput.value.trim();
        if (!text) return;
        const proj = Store._data.projects.find(p => p.id === item.id);
        if (proj) {
          if (!proj.tasks) proj.tasks = [];
          proj.tasks.push({ id: uid(), text, done: false });
          Store.save(); renderProjects();
          // Re-expand
          const newDiv = container.querySelector(`[data-del-project="${item.id}"]`).closest('.project-item');
          if (newDiv) newDiv.classList.add('expanded');
        }
      }
      subBtn.addEventListener('click', addSub);
      subInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addSub(); });

      // Edit / Delete
      div.querySelector('[data-edit-project]').addEventListener('click', () => openProjectModal(item.id));
      div.querySelector('[data-del-project]').addEventListener('click', () => {
        Store._data.projects = Store._data.projects.filter(p => p.id !== item.id);
        Store.save(); renderProjects(); renderGlobalOverview();
      });

      container.appendChild(div);
    });
  }

  let editingProjectId = null;
  let projectTaskEditor = []; // temp array for modal sub-task editor

  function openProjectModal(id) {
    editingProjectId = id || null;
    const existing = id ? Store._data.projects.find(p => p.id === id) : null;
    document.getElementById('projectModalTitle').textContent = existing ? '✎ 编辑项目' : '+ 添加活动项目';
    document.getElementById('projectName').value = existing ? existing.name : '';
    document.getElementById('projectDesc').value = existing ? (existing.desc || '') : '';
    projectTaskEditor = existing ? (existing.tasks || []).map(t => ({ id: t.id, text: t.text, done: t.done })) : [];
    renderProjectTaskEditor();
    openModal('projectModal');
    setTimeout(() => document.getElementById('projectName').focus(), 300);
  }

  function renderProjectTaskEditor() {
    const container = document.getElementById('projectTasks');
    container.innerHTML = '';
    projectTaskEditor.forEach((task, idx) => {
      const row = document.createElement('div');
      row.className = 'subtask-edit-row';
      row.innerHTML = `<input type="text" placeholder="子任务内容" value="${esc(task.text)}"><button class="remove-btn">✕</button>`;
      row.querySelector('input').addEventListener('input', (e) => { projectTaskEditor[idx].text = e.target.value; });
      row.querySelector('.remove-btn').addEventListener('click', () => { projectTaskEditor.splice(idx, 1); renderProjectTaskEditor(); });
      container.appendChild(row);
    });
  }

  document.querySelector('[data-action="addProject"]').addEventListener('click', () => openProjectModal(null));
  document.getElementById('addProjectTask').addEventListener('click', () => { projectTaskEditor.push({ id: uid(), text: '', done: false }); renderProjectTaskEditor(); });

  document.getElementById('saveProject').addEventListener('click', () => {
    const name = document.getElementById('projectName').value.trim();
    const desc = document.getElementById('projectDesc').value.trim();
    if (!name) return;
    const tasks = projectTaskEditor.filter(t => t.text.trim()).map(t => ({ id: t.id, text: t.text.trim(), done: t.done }));
    if (editingProjectId) {
      Store._data.projects = Store._data.projects.map(p => p.id === editingProjectId ? { ...p, name, desc, tasks } : p);
    } else {
      Store._data.projects.push({ id: uid(), name, desc, tasks });
    }
    Store.save(); closeModal('projectModal'); renderProjects(); renderGlobalOverview();
  });

  /* ══════════════════════════════════════════
     §9  ★ 会议记录 (名称+议程+决议+AI分析)
     ══════════════════════════════════════════ */

  function renderMeetings() {
    const container = document.querySelector('[data-list="meetings"]');
    if (!container) return;
    const items = Store.get('meetings');
    container.innerHTML = '';
    const analyzeBtn = document.getElementById('meetingAIAnalyzeBtn');
    if (analyzeBtn) analyzeBtn.style.display = items.length > 0 ? 'flex' : 'none';
    if (items.length === 0) { container.innerHTML = `<div class="empty-state">还没有会议记录 ✦</div>`; return; }

    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'meeting-item';
      const agenda = item.agenda || [];
      div.innerHTML = `
        <div class="meeting-head" data-toggle-meeting="${item.id}">
          <span class="meeting-arrow">▶</span>
          <span class="meeting-name">${esc(item.name)}</span>
          ${item.date ? `<span class="meeting-date">${esc(item.date)}</span>` : ''}
        </div>
        <div class="meeting-body">
          ${agenda.length > 0 ? `<div class="meeting-section-label">📋 议程</div>` : ''}
          ${agenda.map(a => `<div class="meeting-agenda-item">• ${esc(a)}</div>`).join('')}
          ${item.decisions ? `<div class="meeting-section-label">📌 决议与待办</div><div class="meeting-decisions">${esc(item.decisions)}</div>` : ''}
          ${item.aiAnalysis ? `<div class="meeting-section-label">🤖 AI 分析</div><div class="meeting-ai-output active">${formatAIContent(item.aiAnalysis)}</div>` : ''}
          <div class="meeting-actions">
            <button data-edit-meeting="${item.id}">✎ 编辑</button>
            <button class="meeting-ai-btn" data-ai-meeting="${item.id}">🤖 AI分析</button>
            <button class="danger" data-del-meeting="${item.id}">✕ 删除</button>
          </div>
        </div>`;

      div.querySelector('[data-toggle-meeting]').addEventListener('click', () => div.classList.toggle('expanded'));
      div.querySelector('[data-edit-meeting]').addEventListener('click', () => openMeetingModal(item.id));
      div.querySelector('[data-del-meeting]').addEventListener('click', () => {
        Store._data.meetings = Store._data.meetings.filter(m => m.id !== item.id);
        Store.save(); renderMeetings(); renderGlobalOverview();
      });
      div.querySelector('[data-ai-meeting]').addEventListener('click', () => analyzeMeeting(item.id, div));

      container.appendChild(div);
    });
  }

  function formatAIContent(text) {
    return text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
  }

  let editingMeetingId = null;
  let meetingAgendaEditor = [];

  function openMeetingModal(id) {
    editingMeetingId = id || null;
    const existing = id ? Store._data.meetings.find(m => m.id === id) : null;
    document.getElementById('meetingModalTitle').textContent = existing ? '✎ 编辑会议' : '+ 添加会议';
    document.getElementById('meetingName').value = existing ? existing.name : '';
    document.getElementById('meetingDate').value = existing ? (existing.date || '') : '';
    document.getElementById('meetingDecisions').value = existing ? (existing.decisions || '') : '';
    meetingAgendaEditor = existing ? [...(existing.agenda || [])] : [];
    renderMeetingAgendaEditor();
    openModal('meetingModal');
    setTimeout(() => document.getElementById('meetingName').focus(), 300);
  }

  function renderMeetingAgendaEditor() {
    const container = document.getElementById('meetingAgenda');
    container.innerHTML = '';
    meetingAgendaEditor.forEach((text, idx) => {
      const row = document.createElement('div');
      row.className = 'subtask-edit-row';
      row.innerHTML = `<input type="text" placeholder="议程项" value="${esc(text)}"><button class="remove-btn">✕</button>`;
      row.querySelector('input').addEventListener('input', (e) => { meetingAgendaEditor[idx] = e.target.value; });
      row.querySelector('.remove-btn').addEventListener('click', () => { meetingAgendaEditor.splice(idx, 1); renderMeetingAgendaEditor(); });
      container.appendChild(row);
    });
  }

  document.querySelector('[data-action="addMeeting"]').addEventListener('click', () => openMeetingModal(null));
  document.getElementById('addMeetingAgenda').addEventListener('click', () => { meetingAgendaEditor.push(''); renderMeetingAgendaEditor(); });

  document.getElementById('saveMeeting').addEventListener('click', () => {
    const name = document.getElementById('meetingName').value.trim();
    const date = document.getElementById('meetingDate').value;
    const decisions = document.getElementById('meetingDecisions').value.trim();
    if (!name) return;
    const agenda = meetingAgendaEditor.filter(a => a.trim());
    if (editingMeetingId) {
      Store._data.meetings = Store._data.meetings.map(m => m.id === editingMeetingId ? { ...m, name, date, agenda, decisions } : m);
    } else {
      Store._data.meetings.push({ id: uid(), name, date, agenda, decisions, aiAnalysis: '' });
    }
    Store.save(); closeModal('meetingModal'); renderMeetings(); renderGlobalOverview();
  });

  // Single meeting AI analysis
  async function analyzeMeeting(meetingId, itemDiv) {
    if (!isAIConfigured()) { openModal('aiSettingsModal'); return; }
    const meeting = Store._data.meetings.find(m => m.id === meetingId);
    if (!meeting) return;

    const btn = itemDiv.querySelector(`[data-ai-meeting="${meetingId}"]`);
    const originalText = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '分析中...';

    try {
      const messages = [
        { role: 'system', content: '你是会议分析AI助手，擅长从会议记录中提取关键信息、评估决策质量、给出跟进建议。用专业简洁的格式输出。' },
        { role: 'user', content: `请分析以下会议记录：

会议名称：${meeting.name}
日期：${meeting.date || '未记录'}
议程：${(meeting.agenda || []).join('、') || '无'}
决议与待办：${meeting.decisions || '无'}

请从以下角度分析：
1. **会议摘要** — 一句话总结会议核心
2. **关键决策** — 列出重要决策
3. **待办跟进** — 需要跟进的事项和建议负责人
4. **效率评估** — 会议效率评分(1-10)和改进建议

用简洁的格式输出，每部分用**加粗**标题。` }
      ];

      const result = await callLLM(messages, { temperature: 0.6, max_tokens: 800 });

      // Save AI analysis to meeting
      meeting.aiAnalysis = result;
      Store.save();

      // Update display
      let aiDiv = itemDiv.querySelector('.meeting-ai-output');
      if (!aiDiv) {
        const label = document.createElement('div');
        label.className = 'meeting-section-label';
        label.textContent = '🤖 AI 分析';
        label.style.padding = '4px 10px 2px';
        aiDiv = document.createElement('div');
        aiDiv.className = 'meeting-ai-output';
        itemDiv.querySelector('.meeting-body').insertBefore(label, itemDiv.querySelector('.meeting-actions'));
        itemDiv.querySelector('.meeting-body').insertBefore(aiDiv, itemDiv.querySelector('.meeting-actions'));
      }
      aiDiv.innerHTML = formatAIContent(result);
      aiDiv.classList.add('active');
      btn.innerHTML = '🤖 重新分析';
    } catch (e) {
      console.error('Meeting AI error:', e);
      btn.innerHTML = '⚠ 失败，重试';
      setTimeout(() => { btn.innerHTML = originalText; }, 2000);
    } finally {
      btn.disabled = false;
    }
  }

  // All meetings AI analysis
  document.getElementById('meetingAIAnalyzeBtn').addEventListener('click', async () => {
    if (!isAIConfigured()) { openModal('aiSettingsModal'); return; }
    const meetings = Store.get('meetings');
    if (meetings.length === 0) return;

    const btn = document.getElementById('meetingAIAnalyzeBtn');
    const output = document.getElementById('meetingAIOutput');
    btn.disabled = true;
    btn.innerHTML = '<div class="ai-spinner" style="width:14px;height:14px;border-width:2px"></div> AI 分析中...';
    output.classList.add('active');
    output.innerHTML = `<div class="ai-loading"><div class="ai-spinner"></div><div class="ai-loading-text">AI 正在分析全部会议记录...</div></div>`;

    try {
      const meetingsData = meetings.map(m => ({
        name: m.name, date: m.date || '',
        agenda: (m.agenda || []).join('、'),
        decisions: m.decisions || ''
      }));

      const messages = [
        { role: 'system', content: '你是会议管理分析AI助手，擅长从多场会议记录中发现模式、评估整体效率、给出系统性优化建议。' },
        { role: 'user', content: `请分析以下全部会议记录（共${meetingsData.length}场）：

${meetingsData.map((m, i) => `${i+1}. ${m.name}（${m.date}）\n   议程：${m.agenda || '无'}\n   决议：${m.decisions || '无'}`).join('\n\n')}

请分析：
1. **会议概况** — 总体情况概述
2. **决策追踪** — 关键决策和待办是否清晰
3. **效率诊断** — 会议效率总体评估和问题发现
4. **优化建议** — 具体可执行的改进建议

用简洁的格式输出，每部分用**加粗**标题。` }
      ];

      const result = await callLLM(messages, { temperature: 0.7, max_tokens: 1200 });
      const formatted = formatAIContent(result);
      output.innerHTML = `<div class="ai-analysis-content">${formatted}</div><div class="ai-analysis-close" onclick="this.parentElement.classList.remove('active')">收起 ✕</div>`;
      btn.innerHTML = '<span>🤖</span> 重新分析全部会议';
    } catch (e) {
      console.error('Meetings AI error:', e);
      output.innerHTML = `<div class="ai-analysis-content">⚠ 分析失败：${esc(e.message)}</div>`;
      btn.innerHTML = '<span>🤖</span> AI 分析全部会议';
    } finally {
      btn.disabled = false;
    }
  });

  /* ══════════════════════════════════════════
     §10  自定义板块 (支持多种类型)
     ══════════════════════════════════════════ */

  let editingCustomId = null;
  let editingCustomSection = null;
  let customBlockType = 'list';

  function renderCustomBlocks(section) {
    const container = document.querySelector(`[data-custom="${section}"]`);
    if (!container) return;
    const blocks = (Store._data.customBlocks[section] || []);
    container.innerHTML = '';
    if (blocks.length === 0) return;
    blocks.forEach(block => {
      const div = document.createElement('div');
      div.className = 'custom-block';
      let contentHtml = '';

      if (block.type === 'text' || !block.type) {
        contentHtml = `<div class="custom-block-content">${esc(block.content || '')}</div>`;
      } else if (block.type === 'list' || block.type === 'tasks') {
        const items = block.items || [];
        contentHtml = `<div class="custom-block-list">`;
        items.forEach((item, idx) => {
          contentHtml += `<div class="custom-block-list-item"><input type="checkbox" ${item.done ? 'checked' : ''} data-cb-toggle="${block.id}" data-idx="${idx}"><span style="${item.done ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${esc(item.text)}</span></div>`;
        });
        contentHtml += `</div>`;
        contentHtml += `<div class="custom-block-add"><input type="text" placeholder="添加项目..." data-cb-add="${block.id}"><button data-cb-add-btn="${block.id}">添加</button></div>`;
      } else if (block.type === 'files') {
        const files = block.files || [];
        contentHtml = `<div class="custom-block-files">`;
        files.forEach((f, idx) => {
          contentHtml += `<div class="custom-block-list-item"><span>📎 ${esc(f.name)}</span><span class="item-delete" data-cb-delfile="${block.id}" data-idx="${idx}">✕</span></div>`;
        });
        contentHtml += `</div>`;
        contentHtml += `<div class="custom-block-file-drop" data-cb-file="${block.id}">点击或拖拽文件至此处</div>`;
      }

      div.innerHTML = `
        <div class="custom-block-title">★ ${esc(block.title)} <span style="font-size:7px;color:var(--text-muted);font-weight:400">${block.type === 'list' ? '📋' : block.type === 'tasks' ? '✅' : block.type === 'files' ? '📁' : '📝'}</span></div>
        ${contentHtml}
        <div class="custom-block-actions">
          <button class="custom-action-btn" data-edit-custom="${block.id}">✎ 编辑</button>
          <button class="custom-action-btn danger" data-del-custom="${block.id}">✕ 删除</button>
        </div>`;

      // Attach event listeners
      div.querySelector('[data-edit-custom]').addEventListener('click', () => openCustomModal(section, block));
      div.querySelector('[data-del-custom]').addEventListener('click', () => {
        Store._data.customBlocks[section] = Store._data.customBlocks[section].filter(b => b.id !== block.id);
        Store.save(); renderCustomBlocks(section);
      });

      // List/task type: toggle and add
      div.querySelectorAll('[data-cb-toggle]').forEach(cb => {
        cb.addEventListener('change', (e) => {
          const idx = parseInt(e.target.dataset.idx);
          const b = Store._data.customBlocks[section].find(x => x.id === block.id);
          if (b && b.items) { b.items[idx].done = e.target.checked; Store.save(); renderCustomBlocks(section); }
        });
      });
      const cbAddInput = div.querySelector(`[data-cb-add="${block.id}"]`);
      const cbAddBtn = div.querySelector(`[data-cb-add-btn="${block.id}"]`);
      if (cbAddInput && cbAddBtn) {
        function doAdd() {
          const text = cbAddInput.value.trim();
          if (!text) return;
          const b = Store._data.customBlocks[section].find(x => x.id === block.id);
          if (b) { if (!b.items) b.items = []; b.items.push({ id: uid(), text, done: false }); Store.save(); renderCustomBlocks(section); }
        }
        cbAddBtn.addEventListener('click', doAdd);
        cbAddInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
      }

      // File type: file upload
      const cbFileZone = div.querySelector(`[data-cb-file="${block.id}"]`);
      if (cbFileZone) {
        const fileInput = document.createElement('input');
        fileInput.type = 'file'; fileInput.multiple = true; fileInput.hidden = true;
        cbFileZone.appendChild(fileInput);
        cbFileZone.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', async (e) => {
          const b = Store._data.customBlocks[section].find(x => x.id === block.id);
          if (b) {
            if (!b.files) b.files = [];
            for (const f of e.target.files) {
              try {
                const fileId = await FileDB.add(f, 'custom_' + block.id);
                b.files.push({ id: fileId, name: f.name, size: f.size });
              } catch (err) { console.error('Custom file error:', err); }
            }
            Store.save(); renderCustomBlocks(section);
          }
        });
        cbFileZone.addEventListener('dragover', (e) => { e.preventDefault(); cbFileZone.style.background = 'var(--c-lavender-light)'; });
        cbFileZone.addEventListener('dragleave', () => { cbFileZone.style.background = ''; });
        cbFileZone.addEventListener('drop', async (e) => {
          e.preventDefault(); cbFileZone.style.background = '';
          const b = Store._data.customBlocks[section].find(x => x.id === block.id);
          if (b) {
            if (!b.files) b.files = [];
            for (const f of e.dataTransfer.files) {
              try { const fileId = await FileDB.add(f, 'custom_' + block.id); b.files.push({ id: fileId, name: f.name, size: f.size }); } catch (err) { console.error(err); }
            }
            Store.save(); renderCustomBlocks(section);
          }
        });
      }

      // Delete file
      div.querySelectorAll('[data-cb-delfile]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const idx = parseInt(e.target.dataset.idx);
          const b = Store._data.customBlocks[section].find(x => x.id === block.id);
          if (b && b.files) {
            const file = b.files[idx];
            if (file && file.id) FileDB.delete(file.id).catch(() => {});
            b.files.splice(idx, 1); Store.save(); renderCustomBlocks(section);
          }
        });
      });

      container.appendChild(div);
    });
  }

  function openCustomModal(section, existing) {
    editingCustomId = existing ? existing.id : null;
    editingCustomSection = section;
    const modal = document.getElementById('customModal');
    document.getElementById('customModalTitle').textContent = existing ? '✎ 编辑板块' : '+ 添加自定义板块';
    document.getElementById('customTitle').value = existing ? existing.title : '';
    document.getElementById('customContent').value = existing ? (existing.content || '') : '';
    customBlockType = existing ? (existing.type || 'text') : 'list';
    // Update type chips
    document.querySelectorAll('#customTypeSelector .type-chip').forEach(chip => {
      chip.classList.toggle('active', chip.dataset.type === customBlockType);
    });
    // Show/hide text group
    document.getElementById('customTextGroup').style.display = (customBlockType === 'text') ? 'block' : 'none';
    modal.dataset.section = section;
    openModal('customModal');
    setTimeout(() => document.getElementById('customTitle').focus(), 300);
  }

  // Type selector handler
  document.querySelectorAll('#customTypeSelector .type-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#customTypeSelector .type-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      customBlockType = chip.dataset.type;
      document.getElementById('customTextGroup').style.display = (customBlockType === 'text') ? 'block' : 'none';
    });
  });

  document.getElementById('saveCustom').addEventListener('click', () => {
    const section = editingCustomSection || 'study';
    const title = document.getElementById('customTitle').value.trim();
    const content = document.getElementById('customContent').value.trim();
    if (!title) return;
    const blocks = Store._data.customBlocks[section] || [];
    if (editingCustomId) {
      const idx = blocks.findIndex(b => b.id === editingCustomId);
      if (idx >= 0) {
        blocks[idx] = { ...blocks[idx], title, type: customBlockType };
        if (customBlockType === 'text') blocks[idx].content = content;
      }
    } else {
      const newBlock = { id: uid(), title, type: customBlockType };
      if (customBlockType === 'text') newBlock.content = content;
      else if (customBlockType === 'list' || customBlockType === 'tasks') newBlock.items = [];
      else if (customBlockType === 'files') newBlock.files = [];
      blocks.push(newBlock);
    }
    Store._data.customBlocks[section] = blocks;
    Store.save();
    renderCustomBlocks(section);
    closeModal('customModal');
  });

  // Add custom block buttons for all sections
  document.querySelectorAll('[data-action="addCustom"]').forEach(btn => {
    btn.addEventListener('click', () => openCustomModal(btn.dataset.section || 'study', null));
  });

  /* ══════════════════════════════════════════
     §11  灵感便签
     ══════════════════════════════════════════ */

  function renderStickyNotes() {
    const container = document.querySelector('[data-list="stickyNotes"]');
    const emptyHint = document.querySelector('[data-empty="notes"]');
    if (!container) return;
    const notes = Store.get('stickyNotes');
    container.innerHTML = '';
    if (notes.length === 0) { if (emptyHint) emptyHint.style.display = 'block'; return; }
    if (emptyHint) emptyHint.style.display = 'none';
    notes.forEach(note => {
      const div = document.createElement('div');
      div.className = 'sticky-note';
      div.innerHTML = `<span class="sticky-del" data-del-note="${note.id}">✕</span><p class="sticky-quote">"${esc(note.quote)}"</p><p class="sticky-body">${esc(note.body)}</p><div class="sticky-star">✦</div>`;
      div.querySelector('[data-del-note]').addEventListener('click', (e) => { e.stopPropagation(); Store.deleteItem('stickyNotes', note.id); renderStickyNotes(); });
      container.appendChild(div);
    });
  }

  document.querySelector('[data-action="addNote"]').addEventListener('click', () => {
    document.getElementById('noteQuote').value = '';
    document.getElementById('noteBody').value = '';
    openModal('noteModal');
    setTimeout(() => document.getElementById('noteQuote').focus(), 300);
  });

  document.getElementById('saveNote').addEventListener('click', () => {
    const quote = document.getElementById('noteQuote').value.trim();
    const body = document.getElementById('noteBody').value.trim();
    if (!quote && !body) return;
    const notes = Store.get('stickyNotes');
    notes.push({ id: uid(), quote: quote || '无题', body: body || '' });
    Store.set('stickyNotes', notes);
    renderStickyNotes();
    closeModal('noteModal');
  });

  /* ══════════════════════════════════════════
     §12  全局速览
     ══════════════════════════════════════════ */

  function renderGlobalOverview() {
    const container = document.getElementById('globalOverview');
    if (!container) return;
    const today = new Date().getDay();
    const todayCourses = Store.getSchedule(today).length;
    const pendingTodos = Store.get('todos').filter(t => !t.done).length;
    const pendingHw = Store.get('homework').filter(h => !h.done).length;
    const upcomingExams = Store.get('exams').filter(e => {
      if (!e.date) return false;
      const d = new Date(e.date); const now = new Date(); now.setHours(0,0,0,0);
      return d >= now;
    }).length;
    const wishlistCount = Store.get('wishlist').length;
    const projectCount = Store.get('projects').length;
    const meetingCount = Store.get('meetings').length;
    container.innerHTML = `
      <div class="mini-card blue" data-goto="study"><div class="mini-card-icon">📅</div><div class="mini-card-label">今日课表</div><div class="mini-card-value">${todayCourses} 节课</div></div>
      <div class="mini-card teal" data-goto="work"><div class="mini-card-icon">✅</div><div class="mini-card-label">今日待办</div><div class="mini-card-value">${pendingTodos} 项待完成</div></div>
      <div class="mini-card pink" data-goto="study"><div class="mini-card-icon">📝</div><div class="mini-card-label">待完成作业</div><div class="mini-card-value">${pendingHw} 项</div></div>
      <div class="mini-card lavender" data-goto="study"><div class="mini-card-icon">🏆</div><div class="mini-card-label">即将考试</div><div class="mini-card-value">${upcomingExams} 场</div></div>
      <div class="mini-card yellow" data-goto="work"><div class="mini-card-icon">📊</div><div class="mini-card-label">活动项目</div><div class="mini-card-value">${projectCount} 个进行中</div></div>
      <div class="mini-card mint" data-goto="work"><div class="mini-card-icon">📋</div><div class="mini-card-label">会议记录</div><div class="mini-card-value">${meetingCount} 场</div></div>`;
    container.querySelectorAll('[data-goto]').forEach(el => el.addEventListener('click', () => switchPanel(el.dataset.goto)));
  }

  /* ══════════════════════════════════════════
     §13  简单添加行 + 快速添加芯片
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
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') doAdd(); });
    });

    // Quick-add chips for life tasks
    document.querySelectorAll('[data-quick-add]').forEach(chip => {
      chip.addEventListener('click', () => {
        const text = chip.dataset.quickAdd;
        Store.addItem('lifeTasks', text);
        renderTodoList('lifeTasks');
        renderGlobalOverview();
        chip.style.transform = 'scale(0.9)';
        setTimeout(() => chip.style.transform = '', 150);
      });
    });
  }

  /* ══════════════════════════════════════════
     §14  弹窗系统
     ══════════════════════════════════════════ */

  function openModal(id) { document.getElementById(id).classList.add('active'); }
  function closeModal(id) { document.getElementById(id).classList.remove('active'); }

  document.querySelectorAll('[data-close-modal]').forEach(btn => btn.addEventListener('click', () => btn.closest('.modal-overlay').classList.remove('active')));
  document.querySelectorAll('.modal-overlay').forEach(overlay => overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.classList.remove('active'); }));

  document.querySelector('[data-action="openSchedule"]').addEventListener('click', () => { initScheduleEditor(); openModal('scheduleModal'); });

  /* ══════════════════════════════════════════
     §15  面板切换
     ══════════════════════════════════════════ */

  const navItems = document.querySelectorAll('.nav-item');
  const panels = document.querySelectorAll('.panel');

  function switchPanel(targetPanel) {
    navItems.forEach(item => item.classList.toggle('active', item.dataset.panel === targetPanel));
    panels.forEach(panel => panel.classList.toggle('active', panel.dataset.panel === targetPanel));
    const sp = document.querySelector(`.panel[data-panel="${targetPanel}"] .panel-scroll`);
    if (sp) sp.scrollTop = 0;
  }

  navItems.forEach(item => item.addEventListener('click', () => switchPanel(item.dataset.panel)));
  document.querySelectorAll('[data-goto]').forEach(el => el.addEventListener('click', (e) => { e.stopPropagation(); if (el.dataset.goto) switchPanel(el.dataset.goto); }));

  /* ══════════════════════════════════════════
     §16  AI 大模型接入层
     ══════════════════════════════════════════ */

  const AI_ENDPOINTS = {
    deepseek: 'https://api.deepseek.com/v1/chat/completions',
    qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',
    moonshot: 'https://api.moonshot.cn/v1/chat/completions',
    custom: ''
  };

  const AI_MODELS = {
    deepseek: 'deepseek-chat',
    qwen: 'qwen-plus',
    moonshot: 'moonshot-v1-8k',
    custom: ''
  };

  function getAIConfig() { return Store._data.aiConfig || { provider: 'deepseek', apiKey: '', endpoint: '', model: '' }; }
  function isAIConfigured() { return !!getAIConfig().apiKey; }

  async function callLLM(messages, options = {}) {
    const cfg = getAIConfig();
    if (!cfg.apiKey) throw new Error('AI_NOT_CONFIGURED');
    const endpoint = cfg.provider === 'custom' ? cfg.endpoint : AI_ENDPOINTS[cfg.provider];
    const model = cfg.provider === 'custom' ? cfg.model : AI_MODELS[cfg.provider];
    if (!endpoint || !model) throw new Error('AI_CONFIG_INCOMPLETE');
    const body = { model, messages, temperature: options.temperature ?? 0.7, max_tokens: options.max_tokens ?? 2000, stream: false };
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`AI_API_ERROR: ${resp.status} ${errText.slice(0, 200)}`);
    }
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || '';
  }

  function collectUserData() {
    const d = Store._data;
    return {
      date: new Date().toLocaleDateString('zh-CN'),
      homework: { total: d.homework.length, done: d.homework.filter(h => h.done).length, items: d.homework.map(h => `${h.subject}: ${h.content}`) },
      exams: d.exams.map(e => `${e.name}(${e.date || '未定'})`),
      todos: { total: d.todos.length, done: d.todos.filter(t => t.done).length, items: d.todos.map(t => ({ text: t.text, done: t.done })) },
      projects: d.projects.map(p => ({ name: p.name, desc: p.desc, taskCount: (p.tasks || []).length, taskDone: (p.tasks || []).filter(t => t.done).length })),
      team: d.team.map(t => ({ name: t.name, role: t.role, notes: t.notes })),
      meetings: d.meetings.map(m => ({ name: m.name, date: m.date, agendaCount: (m.agenda || []).length, hasDecisions: !!m.decisions })),
      wishlist: d.wishlist.map(w => w.text),
      habits: { total: d.habits.length, done: d.habits.filter(h => h.done).length, items: d.habits.map(h => ({ text: h.text, done: h.done })) },
      inspirations: d.inspirations.map(i => i.text),
      lifeTasks: { total: d.lifeTasks.length, done: d.lifeTasks.filter(t => t.done).length },
      challenges: d.challenges.map(c => c.text),
      social: d.social.map(s => ({ name: s.name, type: s.type, notes: s.notes }))
    };
  }

  /* ─── AI 智能报告生成 ─── */

  let currentReportTab = 'week';

  document.querySelectorAll('.ai-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.ai-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentReportTab = tab.dataset.tab;
      const cached = Store._data.aiReports[currentReportTab];
      if (cached && cached.scores) displayAIReport(cached);
      else resetAIReportDisplay();
    });
  });

  function resetAIReportDisplay() {
    document.querySelectorAll('.score-num').forEach(el => el.textContent = '--');
    document.querySelectorAll('.score-fill').forEach(el => { el.style.strokeDashoffset = '213.6'; el.classList.remove('high', 'mid', 'low'); });
    const summary = document.getElementById('aiSummary');
    if (summary) {
      summary.querySelector('.ai-tag').textContent = '✦ 等待生成';
      summary.querySelector('p').textContent = '点击下方按钮，AI 将分析你的全部数据并生成个性化报告';
    }
  }

  function displayAIReport(report) {
    if (!report) return;
    const scores = report.scores || [0, 0, 0, 0];
    const circumference = 2 * Math.PI * 34;
    document.querySelectorAll('.score-ring').forEach((ring, i) => {
      const score = scores[i] || 0;
      const offset = circumference - (score / 100) * circumference;
      const fill = ring.querySelector('.score-fill');
      const num = ring.querySelector('.score-num');
      if (fill) { fill.style.strokeDashoffset = offset; fill.classList.remove('high','mid','low'); if (score >= 80) fill.classList.add('high'); else if (score >= 60) fill.classList.add('mid'); else fill.classList.add('low'); }
      if (num) animateNumber(num, parseInt(num.textContent) || 0, score, 600);
    });
    const summary = document.getElementById('aiSummary');
    if (summary) { summary.querySelector('.ai-tag').textContent = report.tag || '✦ AI 分析结果'; summary.querySelector('p').textContent = report.summary || ''; }
  }

  function animateNumber(el, from, to, duration) {
    const start = performance.now();
    function update(now) { const p = Math.min((now - start) / duration, 1); el.textContent = Math.round(from + (to - from) * p); if (p < 1) requestAnimationFrame(update); }
    requestAnimationFrame(update);
  }

  document.getElementById('generateReportBtn').addEventListener('click', async () => {
    const btn = document.getElementById('generateReportBtn');
    const summary = document.getElementById('aiSummary');
    if (!isAIConfigured()) { openModal('aiSettingsModal'); return; }
    btn.disabled = true;
    btn.innerHTML = '<div class="ai-spinner" style="width:16px;height:16px;border-width:2px"></div> AI 分析中...';
    if (summary) { summary.querySelector('.ai-tag').textContent = '✦ 正在分析'; summary.querySelector('p').textContent = 'AI 正在读取你的全部数据，生成个性化报告...'; }
    try {
      const userData = collectUserData();
      const periodMap = { week: '本周', month: '本月', year: '本年度' };
      const period = periodMap[currentReportTab];
      const messages = [
        { role: 'system', content: '你是一个个人工作台AI助手，擅长分析用户的学业、工作、生活数据并生成个性化报告。请用温暖、鼓励的语气，给出具体可行的建议。' },
        { role: 'user', content: `请根据以下用户数据生成${period}报告。

用户数据摘要：
- 作业：共${userData.homework.total}项，已完成${userData.homework.done}项，待完成：${userData.homework.items.join('、') || '无'}
- 考试安排：${userData.exams.join('、') || '无'}
- 待办事项：共${userData.todos.total}项，已完成${userData.todos.done}项
- 项目进度：${userData.projects.map(p => p.name + '(' + p.taskDone + '/' + p.taskCount + ')').join('、') || '无'}
- 团队成员：${userData.team.map(t => t.name + '(' + t.role + ')').join('、') || '无'}
- 会议记录：${userData.meetings.map(m => m.name).join('、') || '无'}
- 打卡习惯：共${userData.habits.total}项，已打卡${userData.habits.done}项
- 种草清单：${userData.wishlist.join('、') || '无'}
- 灵感记录：${userData.inspirations.join('、') || '无'}
- 生活任务：共${userData.lifeTasks.total}项，已完成${userData.lifeTasks.done}项
- 挑战目标：${userData.challenges.join('、') || '无'}
- 社交关系：${userData.social.length}人

请严格按以下JSON格式返回（不要包含其他内容）：
{"scores":[效率0-100,专注0-100,完成0-100,平衡0-100],"tag":"✦ 标题","summary":"一句话总结","details":"详细分析（可含换行）","suggestions":"具体建议（可含换行）"}` }
      ];
      const result = await callLLM(messages, { temperature: 0.7, max_tokens: 1500 });
      let report;
      try { const jsonMatch = result.match(/\{[\s\S]*\}/); report = JSON.parse(jsonMatch ? jsonMatch[0] : result); }
      catch { report = { scores: [75, 75, 75, 75], tag: '✦ AI 报告', summary: result.slice(0, 100), details: result, suggestions: '' }; }
      Store._data.aiReports[currentReportTab] = report;
      Store.save();
      displayAIReport(report);
      if (summary) {
        let html = `<span class="ai-tag">${esc(report.tag || '✦ AI 分析结果')}</span>`;
        html += `<p>${esc(report.summary || '')}</p>`;
        if (report.details) html += `<div class="ai-report-output" style="margin-top:6px">${esc(report.details)}</div>`;
        if (report.suggestions) html += `<div class="ai-report-output" style="margin-top:4px;background:var(--c-yellow-light)"><strong>💡 建议</strong><br>${esc(report.suggestions)}</div>`;
        summary.innerHTML = html;
      }
      btn.innerHTML = '<span class="ai-gen-icon">✦</span> 重新生成报告';
    } catch (e) {
      console.error('AI Report error:', e);
      let errMsg = '生成失败';
      if (e.message === 'AI_NOT_CONFIGURED') errMsg = '请先配置 AI API Key';
      else if (e.message.startsWith('AI_API_ERROR')) errMsg = 'API 调用失败：' + e.message.slice(15);
      else errMsg = '生成失败：' + e.message;
      if (summary) { summary.querySelector('.ai-tag').textContent = '⚠ 生成失败'; summary.querySelector('p').textContent = errMsg; }
      btn.innerHTML = '<span class="ai-gen-icon">✦</span> 重新生成报告';
    } finally { btn.disabled = false; }
  });

  /* ─── AI 设置弹窗 ─── */

  document.querySelector('[data-action="openAISettings"]').addEventListener('click', () => {
    const cfg = getAIConfig();
    document.getElementById('aiProvider').value = cfg.provider || 'deepseek';
    document.getElementById('aiApiKey').value = cfg.apiKey || '';
    document.getElementById('aiEndpoint').value = cfg.endpoint || '';
    document.getElementById('aiModel').value = cfg.model || '';
    toggleCustomFields(cfg.provider);
    openModal('aiSettingsModal');
  });

  function toggleCustomFields(provider) {
    const show = provider === 'custom';
    document.getElementById('customEndpointGroup').style.display = show ? 'block' : 'none';
    document.getElementById('customModelGroup').style.display = show ? 'block' : 'none';
  }

  document.getElementById('aiProvider').addEventListener('change', (e) => toggleCustomFields(e.target.value));

  document.getElementById('saveAISettings').addEventListener('click', () => {
    Store._data.aiConfig = {
      provider: document.getElementById('aiProvider').value,
      apiKey: document.getElementById('aiApiKey').value.trim(),
      endpoint: document.getElementById('aiEndpoint').value.trim(),
      model: document.getElementById('aiModel').value.trim()
    };
    Store.save(); closeModal('aiSettingsModal');
  });

  /* ─── AI 关系分析 ─── */

  async function generateRelationAnalysis(type) {
    const outputId = type === 'social' ? 'socialAIOutput' : 'teamAIOutput';
    const output = document.getElementById(outputId);
    if (!output) return;
    if (!isAIConfigured()) { openModal('aiSettingsModal'); return; }
    const members = Store.get(type);
    if (members.length === 0) { output.classList.add('active'); output.innerHTML = `<div class="ai-analysis-content">请先添加${type === 'social' ? '社交关系' : '团队成员'}再进行AI分析</div>`; return; }
    output.classList.add('active');
    output.innerHTML = `<div class="ai-loading"><div class="ai-spinner"></div><div class="ai-loading-text">AI 正在分析${type === 'social' ? '社交' : '团队'}关系网络...</div></div>`;
    try {
      const membersData = members.map(m => {
        const connections = (m.connections || []).map(id => { const t = members.find(x => x.id === id); return t ? t.name : ''; }).filter(Boolean);
        return { name: m.name, type: m.type, role: m.role, notes: m.notes, connections };
      });
      const context = type === 'social' ? '社交关系' : `团队关系（项目：${Store._data.projects.map(p => p.name).join('、') || '无'}）`;
      const messages = [
        { role: 'system', content: type === 'social' ? '你是社交关系分析AI助手，擅长分析人际关系网络，给出关系维护建议。' : '你是团队管理分析AI助手，擅长分析团队结构和协作关系，给出管理优化建议。' },
        { role: 'user', content: `请分析以下${context}数据：

成员列表：
${membersData.map(m => `- ${m.name}（${m.type || m.role}）${m.notes ? '，备注：' + m.notes : ''}，关联：${m.connections.length > 0 ? m.connections.join('、') : '无'}`).join('\n')}

请从以下角度分析：
1. **网络结构分析**（中心人物、孤立节点、关系密度）
2. **关键发现**（谁是最核心的人？谁需要更多关注？）
3. **具体建议**（如何优化关系网络？）

用简洁清晰的格式输出，每部分用**加粗**标题。` }
      ];
      const result = await callLLM(messages, { temperature: 0.7, max_tokens: 1200 });
      const formatted = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
      output.innerHTML = `<div class="ai-analysis-content">${formatted}</div><div class="ai-analysis-close" onclick="this.parentElement.classList.remove('active')">收起 ✕</div>`;
    } catch (e) {
      console.error('AI Analysis error:', e);
      let errMsg = '分析失败';
      if (e.message === 'AI_NOT_CONFIGURED') errMsg = '请先配置 AI API Key';
      else if (e.message.startsWith('AI_API_ERROR')) errMsg = 'API 调用失败：' + e.message.slice(15);
      else errMsg = '分析失败：' + e.message;
      output.innerHTML = `<div class="ai-analysis-content">⚠ ${esc(errMsg)}</div>`;
    }
  }

  document.querySelectorAll('[data-analyze]').forEach(btn => btn.addEventListener('click', () => generateRelationAnalysis(btn.dataset.analyze)));

  /* ══════════════════════════════════════════
     §17  关系网络图谱
     ══════════════════════════════════════════ */

  function createForceLayout(nodes, links, width, height) {
    const cx = width / 2, cy = height / 2;
    nodes.forEach((n, i) => {
      if (n.x == null) { const angle = (i / nodes.length) * Math.PI * 2; n.x = cx + Math.cos(angle) * 60; n.y = cy + Math.sin(angle) * 60; }
      n.vx = 0; n.vy = 0;
    });
    const REPULSION = 800, ATTRACTION = 0.02, DAMPING = 0.7, CENTER_FORCE = 0.01;
    function tick() {
      for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
        const dx = nodes[i].x - nodes[j].x, dy = nodes[i].y - nodes[j].y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = REPULSION / (dist * dist);
        const fx = (dx / dist) * force, fy = (dy / dist) * force;
        nodes[i].vx += fx; nodes[i].vy += fy; nodes[j].vx -= fx; nodes[j].vy -= fy;
      }
      links.forEach(link => {
        const dx = link.target.x - link.source.x, dy = link.target.y - link.source.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const force = ATTRACTION * dist;
        const fx = (dx / dist) * force, fy = (dy / dist) * force;
        link.source.vx += fx; link.source.vy += fy; link.target.vx -= fx; link.target.vy -= fy;
      });
      nodes.forEach(n => {
        n.vx += (cx - n.x) * CENTER_FORCE; n.vy += (cy - n.y) * CENTER_FORCE;
        n.vx *= DAMPING; n.vy *= DAMPING; n.x += n.vx; n.y += n.vy;
        n.x = Math.max(25, Math.min(width - 25, n.x)); n.y = Math.max(20, Math.min(height - 20, n.y));
      });
    }
    return { tick };
  }

  const TYPE_COLORS = {
    '朋友': '#FF9AAC', '同学': '#7BA7E0', '家人': '#6FBF8F', '同事': '#5BBFAD',
    '导师': '#A78BC5', '伴侣': '#FF6B6B', '其他': '#9AA5B5',
    '负责人': '#7C5DC8', '设计师': '#FF9AAC', '开发': '#7BA7E0', '运营': '#6FBF8F',
    '策划': '#C77D00', '外援': '#A78BC5'
  };

  function getTypeColor(type) { return TYPE_COLORS[type] || '#9AA5B5'; }
  function getAvatarClass(type) {
    const map = { '朋友': 'friend', '同学': 'classmate', '家人': 'family', '同事': 'colleague', '导师': 'mentor', '伴侣': 'partner', '其他': 'other', '负责人': 'leader', '设计师': 'designer', '开发': 'developer', '运营': 'ops', '策划': 'planner', '外援': 'other' };
    return map[type] || 'other';
  }

  function renderRelationGraph(type) {
    const svgId = type === 'social' ? 'socialGraph' : 'teamGraph';
    const emptyId = type === 'social' ? 'socialGraphEmpty' : 'teamGraphEmpty';
    const svg = document.getElementById(svgId);
    const empty = document.getElementById(emptyId);
    if (!svg) return;
    const members = Store.get(type);
    const W = 300, H = 240;
    if (members.length === 0) { svg.innerHTML = ''; if (empty) empty.style.display = 'flex'; return; }
    if (empty) empty.style.display = 'none';
    const nodes = members.map(m => ({ id: m.id, name: m.name, type: type === 'social' ? m.type : m.role, x: m._x, y: m._y }));
    const links = [];
    members.forEach(m => { (m.connections || []).forEach(connId => { const src = nodes.find(n => n.id === m.id); const tgt = nodes.find(n => n.id === connId); if (src && tgt) links.push({ source: src, target: tgt }); }); });
    const layout = createForceLayout(nodes, links, W, H);
    for (let i = 0; i < 80; i++) layout.tick();
    members.forEach(m => { const n = nodes.find(x => x.id === m.id); if (n) { m._x = n.x; m._y = n.y; } });
    let html = '';
    links.forEach(link => { html += `<line class="graph-edge" x1="${link.source.x}" y1="${link.source.y}" x2="${link.target.x}" y2="${link.target.y}"/>`; });
    nodes.forEach(n => {
      const color = getTypeColor(n.type), r = 14;
      html += `<g class="graph-node" data-id="${n.id}" data-type="${type}">`;
      html += `<circle class="graph-node-circle" cx="${n.x}" cy="${n.y}" r="${r}" fill="${color}" opacity="0.85"/>`;
      html += `<text class="graph-node-label" x="${n.x}" y="${n.y}" fill="white">${esc(n.name.charAt(0))}</text>`;
      html += `<text x="${n.x}" y="${n.y + r + 8}" class="graph-node-label" fill="#555" style="font-size:6px">${esc(n.name)}</text>`;
      html += `</g>`;
    });
    svg.innerHTML = html;
    svg.querySelectorAll('.graph-node').forEach(g => {
      g.addEventListener('click', () => { const id = g.dataset.id; const t = g.dataset.type; if (t === 'social') openSocialModal(id); else openTeamModal(id); });
    });
  }

  /* ══════════════════════════════════════════
     §18  社交关系管理
     ══════════════════════════════════════════ */

  let editingSocialId = null;

  function renderSocialList() {
    const container = document.getElementById('socialMemberList');
    if (!container) return;
    const members = Store.get('social');
    container.innerHTML = '';
    if (members.length === 0) return;
    members.forEach(m => {
      const connCount = (m.connections || []).length;
      const div = document.createElement('div');
      div.className = 'member-item';
      div.innerHTML = `<div class="member-avatar ${getAvatarClass(m.type)}">${esc(m.name.charAt(0))}</div><div class="member-info"><div class="member-name">${esc(m.name)} <span style="font-size:7px;color:var(--text-muted)">· ${esc(m.type)}</span></div><div class="member-meta">${connCount > 0 ? connCount + ' 个关联' : '无关联'}${m.notes ? ' · ' + esc(m.notes.slice(0, 20)) : ''}</div></div><div class="member-actions"><button class="member-btn edit" title="编辑">✎</button><button class="member-btn del" title="删除">✕</button></div>`;
      div.querySelector('.edit').addEventListener('click', () => openSocialModal(m.id));
      div.querySelector('.del').addEventListener('click', () => { Store._data.social = Store._data.social.filter(s => s.id !== m.id); Store._data.social.forEach(s => { if (s.connections) s.connections = s.connections.filter(c => c !== m.id); }); Store.save(); renderSocialAll(); });
      container.appendChild(div);
    });
  }

  function renderSocialConnections(excludeId) {
    const container = document.getElementById('socialConnections');
    if (!container) return;
    const members = Store.get('social').filter(m => m.id !== excludeId);
    if (members.length === 0) { container.innerHTML = '<div class="conn-empty">暂无其他成员可关联</div>'; return; }
    const current = editingSocialId ? Store._data.social.find(s => s.id === editingSocialId) : null;
    const currentConns = current ? (current.connections || []) : [];
    container.innerHTML = members.map(m => `<div class="conn-item"><input type="checkbox" id="soc-conn-${m.id}" value="${m.id}" ${currentConns.includes(m.id) ? 'checked' : ''}><label for="soc-conn-${m.id}">${esc(m.name)} (${esc(m.type)})</label></div>`).join('');
  }

  function openSocialModal(id) {
    editingSocialId = id || null;
    const existing = id ? Store._data.social.find(s => s.id === id) : null;
    document.getElementById('socialModalTitle').textContent = existing ? '✎ 编辑社交关系' : '+ 添加社交关系';
    document.getElementById('socialName').value = existing ? existing.name : '';
    document.getElementById('socialType').value = existing ? existing.type : '朋友';
    document.getElementById('socialNotes').value = existing ? (existing.notes || '') : '';
    renderSocialConnections(id);
    openModal('socialModal');
    setTimeout(() => document.getElementById('socialName').focus(), 300);
  }

  document.querySelector('[data-action="addSocialMember"]').addEventListener('click', () => openSocialModal(null));

  document.getElementById('saveSocialMember').addEventListener('click', () => {
    const name = document.getElementById('socialName').value.trim();
    if (!name) return;
    const type = document.getElementById('socialType').value;
    const notes = document.getElementById('socialNotes').value.trim();
    const connections = [];
    document.querySelectorAll('#socialConnections input:checked').forEach(cb => connections.push(cb.value));
    if (editingSocialId) { const idx = Store._data.social.findIndex(s => s.id === editingSocialId); if (idx >= 0) Store._data.social[idx] = { ...Store._data.social[idx], name, type, notes, connections }; }
    else { Store._data.social.push({ id: uid(), name, type, notes, connections }); }
    Store.save(); closeModal('socialModal'); renderSocialAll();
  });

  function renderSocialAll() { renderSocialList(); renderRelationGraph('social'); }

  /* ══════════════════════════════════════════
     §19  团队成员管理
     ══════════════════════════════════════════ */

  let editingTeamId = null;

  function renderTeamList() {
    const container = document.getElementById('teamMemberList');
    if (!container) return;
    const members = Store.get('team');
    container.innerHTML = '';
    if (members.length === 0) return;
    members.forEach(m => {
      const connCount = (m.connections || []).length;
      const div = document.createElement('div');
      div.className = 'member-item';
      div.innerHTML = `<div class="member-avatar ${getAvatarClass(m.role)}">${esc(m.name.charAt(0))}</div><div class="member-info"><div class="member-name">${esc(m.name)} <span style="font-size:7px;color:var(--text-muted)">· ${esc(m.role)}</span></div><div class="member-meta">${connCount > 0 ? connCount + ' 个关联' : '无关联'}${m.notes ? ' · ' + esc(m.notes.slice(0, 20)) : ''}</div></div><div class="member-actions"><button class="member-btn edit" title="编辑">✎</button><button class="member-btn del" title="删除">✕</button></div>`;
      div.querySelector('.edit').addEventListener('click', () => openTeamModal(m.id));
      div.querySelector('.del').addEventListener('click', () => { Store._data.team = Store._data.team.filter(t => t.id !== m.id); Store._data.team.forEach(t => { if (t.connections) t.connections = t.connections.filter(c => c !== m.id); }); Store.save(); renderTeamAll(); });
      container.appendChild(div);
    });
  }

  function renderTeamConnections(excludeId) {
    const container = document.getElementById('teamConnections');
    if (!container) return;
    const members = Store.get('team').filter(m => m.id !== excludeId);
    if (members.length === 0) { container.innerHTML = '<div class="conn-empty">暂无其他成员可关联</div>'; return; }
    const current = editingTeamId ? Store._data.team.find(t => t.id === editingTeamId) : null;
    const currentConns = current ? (current.connections || []) : [];
    container.innerHTML = members.map(m => `<div class="conn-item"><input type="checkbox" id="team-conn-${m.id}" value="${m.id}" ${currentConns.includes(m.id) ? 'checked' : ''}><label for="team-conn-${m.id}">${esc(m.name)} (${esc(m.role)})</label></div>`).join('');
  }

  function openTeamModal(id) {
    editingTeamId = id || null;
    const existing = id ? Store._data.team.find(t => t.id === id) : null;
    document.getElementById('teamModalTitle').textContent = existing ? '✎ 编辑团队成员' : '+ 添加团队成员';
    document.getElementById('teamName').value = existing ? existing.name : '';
    document.getElementById('teamRole').value = existing ? existing.role : '开发';
    document.getElementById('teamNotes').value = existing ? (existing.notes || '') : '';
    renderTeamConnections(id);
    openModal('teamModal');
    setTimeout(() => document.getElementById('teamName').focus(), 300);
  }

  document.querySelector('[data-action="addTeamMember"]').addEventListener('click', () => openTeamModal(null));

  document.getElementById('saveTeamMember').addEventListener('click', () => {
    const name = document.getElementById('teamName').value.trim();
    if (!name) return;
    const role = document.getElementById('teamRole').value;
    const notes = document.getElementById('teamNotes').value.trim();
    const connections = [];
    document.querySelectorAll('#teamConnections input:checked').forEach(cb => connections.push(cb.value));
    if (editingTeamId) { const idx = Store._data.team.findIndex(t => t.id === editingTeamId); if (idx >= 0) Store._data.team[idx] = { ...Store._data.team[idx], name, role, notes, connections }; }
    else { Store._data.team.push({ id: uid(), name, role, notes, connections }); }
    Store.save(); closeModal('teamModal'); renderTeamAll();
  });

  function renderTeamAll() { renderTeamList(); renderRelationGraph('team'); }

  /* ══════════════════════════════════════════
     §20  时间问候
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
    const ge = document.getElementById('greetingText'); if (ge) ge.textContent = greeting + ' ✦';
    const de = document.getElementById('greetingDate'); if (de) de.textContent = `${now.getMonth() + 1}月${now.getDate()}日 ${['星期日','星期一','星期二','星期三','星期四','星期五','星期六'][now.getDay()]}`;
    const te = document.getElementById('statusTime'); if (te) te.textContent = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
  }

  updateGreeting();
  setInterval(updateGreeting, 30000);
  setInterval(() => { const n = new Date(); if (n.getHours() === 0 && n.getMinutes() < 2) renderTodaySchedule(); }, 60000);

  /* ══════════════════════════════════════════
     §21  键盘导航
     ══════════════════════════════════════════ */

  navItems.forEach(item => {
    item.setAttribute('tabindex', '0');
    item.setAttribute('role', 'button');
    item.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); } });
  });

  /* ══════════════════════════════════════════
     §22  初始化
     ══════════════════════════════════════════ */

  function init() {
    renderAllSimpleLists();
    renderTodaySchedule();
    renderHomework();
    renderExams();
    renderProjects();
    renderMeetings();
    renderStickyNotes();
    renderCustomBlocks('study');
    renderGlobalOverview();
    renderFileList('study');
    renderFileList('work');
    initFileZones();
    initAddRows();
    renderSocialAll();
    renderTeamAll();
    const cached = Store._data.aiReports[currentReportTab];
    if (cached && cached.scores) displayAIReport(cached);
    console.log('✦ 个人工作台 v4 已就绪 — 结构化输入 + AI大模型 + 关系网络图谱');
  }

  init();
})();
