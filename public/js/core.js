'use strict';
/* ============================================================
   CORE — utilitários, estado, permissões, camada de dados
   ============================================================ */

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rid = (p = 'x') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const todayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const diffDays = s => Math.round((parseD(s) - parseD(todayStr())) / 864e5);
const fmtD = s => { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}/${m}` + (y !== String(new Date().getFullYear()) ? '/' + y : ''); };
const fmtTs = ts => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ago = ts => {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  if (s < 172800) return 'ontem';
  if (s < 86400 * 7) return `há ${Math.floor(s / 86400)} dias`;
  return fmtD(todayStr(new Date(ts)));
};
const dur = ms => {
  if (!ms || ms < 0) return '—';
  const h = ms / 36e5;
  if (h < 1) return `${Math.max(1, Math.round(ms / 6e4))} min`;
  if (h < 48) return `${Math.round(h)} h`;
  const d = Math.floor(h / 24), r = Math.round(h % 24);
  return r ? `${d}d ${r}h` : `${d}d`;
};
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const sum = a => a.reduce((x, y) => x + y, 0);
const by = (fn, dir = 1) => (a, b) => { const x = fn(a), y = fn(b); return x < y ? -dir : x > y ? dir : 0; };
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

// ---------- ícones (outline) ----------
const ICONS = {
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  boards: '<rect x="3" y="3" width="18" height="18" rx="2.5"/><path d="M8 7v7M12 7v4M16 7v10"/>',
  departments: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 7h.01M15 7h.01M9 11h.01M15 11h.01M10 21v-4h4v4"/>',
  dev: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  suggestions: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.4 1 2.5h6c0-1.1.3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  reports: '<path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-3.5 3.2-5.5 6.5-5.5s6 2 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18.5 15c1.8.8 3 2.6 3.3 5"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  checksq: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  comment: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  clip: '<path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 13a8 8 0 1 1-10-10 6.5 6.5 0 0 0 10 10z"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.7-4 4-6 8-6s7.3 2 8 6"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
  at: '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
};
const ic = (n, c = '') => `<svg class="ico ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

// ---------- constantes de domínio ----------
const PALETTE = ['#7C8DA6', '#7FA08A', '#B59A6A', '#A67C7C', '#8E7CA6', '#6FA3A0', '#A68B6F', '#8A8F98'];
const PRIORITIES = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' };
const PRIO_PILL = { baixa: '', media: 'info', alta: 'warn', urgente: 'bad' };
const KINDS = { todo: 'A fazer', doing: 'Em andamento', review: 'Em revisão', done: 'Concluído' };
const ROLES = { admin: 'Diretoria', manager: 'Coordenador', leader: 'Administração' };
const DEV_TYPES = { sistema: 'Novo sistema', atualizacao: 'Atualização', bug: 'Correção de bug', melhoria: 'Melhoria', implementacao: 'Implementação', teste: 'Teste / Homologação' };
const DEV_STATUS = { backlog: 'Backlog', andamento: 'Em andamento', teste: 'Em teste', homologacao: 'Homologação', concluido: 'Concluído' };
const DEV_PILL = { backlog: '', andamento: 'info', teste: 'warn', homologacao: 'warn', concluido: 'ok' };
const SUG_STATUS = { pendente: 'Pendente', aprovada: 'Aprovada', rejeitada: 'Rejeitada', desenvolvimento: 'Em desenvolvimento' };
const SUG_PILL = { pendente: '', aprovada: 'ok', rejeitada: 'bad', desenvolvimento: 'info' };
const DEFAULT_COLS = () => [
  { id: rid('c'), name: 'Backlog / A fazer', kind: 'todo' },
  { id: rid('c'), name: 'Em andamento', kind: 'doing' },
  { id: rid('c'), name: 'Em revisão', kind: 'review' },
  { id: rid('c'), name: 'Concluído', kind: 'done' },
];
const FALLBACK_AV = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#34343A"/><circle cx="20" cy="15" r="7" fill="#71717A"/><path d="M6 40c1-9 7-13 14-13s13 4 14 13z" fill="#71717A"/></svg>');

// ---------- estado ----------
const S = {
  me: null, canWrite: true, hasUsers: true,
  ready: false, loaded: {}, errors: {},
  members: {}, departments: {}, boards: {}, cards: {}, labels: {}, dev: {}, suggestions: {}, votes: {}, comments: {}, notifications: {}, activity: [], settings: {},
    view: 'dashboard', param: null,
  f: { board: { q: '', assignee: '', prio: '', label: '', mine: false }, dev: { type: '', status: '', q: '' }, sug: { status: '', sort: 'votes' }, rep: { period: '30', dept: '', member: '' }, dash: { range: 14 }, team: { dept: '' } },
  modal: null, modalPrev: null, notifOpen: false, colMenu: null, adding: null, dragging: null, sugOpen: {}, theme: 'dark',
};
let DB = null, USER = null, ASSETS = null;
const col = n => DB.collection(n);

// ---------- perfis (contas próprias; dados em members/{uid}) ----------
const _avCache = {};
function initialsAvatar(name, color) {
  const k = name + color; if (_avCache[k]) return _avCache[k];
  const ini = (name || '?').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return _avCache[k] = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="${color}"/><text x="20" y="26" font-family="Arial,sans-serif" font-size="16" font-weight="600" text-anchor="middle" fill="#F5F5F5">${ini.replace(/[&<>]/g, '')}</text></svg>`);
}
const hashColor = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };
function prof(id) {
  const m = S.members[id];
  if (!m) return { name: 'Membro', avatarUrl: FALLBACK_AV };
  const name = m.name || 'Membro';
  return { name, avatarUrl: m.photo ? '/api/files/' + encodeURIComponent(m.photo) : initialsAvatar(name, hashColor(id)) };
}
const nameOf = id => prof(id).name;
const firstName = id => nameOf(id).split(' ')[0];
const avatar = (id, cls = '') => `<img class="av ${cls}" src="${esc(prof(id).avatarUrl)}" alt="" title="${esc(nameOf(id))}">`;
const avs = (ids, max = 3) => {
  ids = (ids || []).filter(Boolean);
  if (!ids.length) return '';
  const shown = ids.slice(0, max).map(i => avatar(i, 's')).join('');
  return `<span class="avs">${shown}${ids.length > max ? `<span class="more">+${ids.length - max}</span>` : ''}</span>`;
};

// ---------- papéis e permissões ----------
function roleOf(id) {
  const r = (S.members[id] || {}).role;
  return ROLES[r] ? r : 'leader';
}
const myRole = () => roleOf(S.me.id);
const isAdm = () => myRole() === 'admin';
const isCoord = () => myRole() === 'manager';
const isMgr = isAdm; // gestão global (tudo) = Diretoria
const myDept = () => (S.members[S.me.id] || {}).departmentId || null;
const ledDepts = () => Object.values(S.departments).filter(d => d.leaderId === S.me.id).map(d => d.id);
// Coordenador gerencia o próprio departamento (e os que ele é responsável)
const managedDepts = () => isCoord() ? [...new Set([myDept(), ...((S.members[S.me.id] || {}).deptIds || []), ...ledDepts()].filter(Boolean))] : [];
// pertence ao departamento: principal, ou (se Coordenador) um dos adicionais
const inDept = (m, id) => m.departmentId === id || (m.role === 'manager' && (m.deptIds || []).includes(id));
const canManageDept = id => isAdm() || (!!id && managedDepts().includes(id));
const canCreateBoard = () => isAdm() || isCoord();
const canSeeBoard = b => isAdm() || !b.departmentId || b.departmentId === myDept() || managedDepts().includes(b.departmentId);
const cardDept = c => c.departmentId || (S.boards[c.boardId] || {}).departmentId || null;
function canEditCard(c) {
  if (!S.canWrite) return false;
  if (canManageDept(cardDept(c))) return true;
  return (c.assignees || []).includes(S.me.id) || c.createdBy === S.me.id;
}
const canDeleteCard = c => S.canWrite && (canManageDept(cardDept(c)) || c.createdBy === S.me.id);
const canModerate = () => isAdm(); // só a Diretoria aprova/rejeita/encaminha sugestões

// ---------- consultas de domínio ----------
const boardsList = () => Object.values(S.boards).filter(canSeeBoard).sort(by(b => (b.name || '').toLowerCase()));
const deptList = () => Object.values(S.departments).sort(by(d => (d.name || '').toLowerCase()));
const membersList = () => Object.values(S.members).filter(m => m.active !== false).sort(by(m => nameOf(m.id).toLowerCase()));
const visibleCards = () => Object.values(S.cards).filter(c => S.boards[c.boardId] && canSeeBoard(S.boards[c.boardId]));
const colOf = c => ((S.boards[c.boardId] || {}).columns || []).find(x => x.id === c.columnId) || null;
const kindOf = c => (colOf(c) || {}).kind || 'todo';
const bucketOf = c => { const k = kindOf(c); return k === 'done' ? 'done' : k === 'todo' ? 'todo' : 'doing'; };
const isLate = c => !!c.due && c.due < todayStr() && kindOf(c) !== 'done';
const labelOf = id => S.labels[id];
const deptName = id => (S.departments[id] || {}).name || 'Sem departamento';
const deptColor = id => (S.departments[id] || {}).color || '#8A8F98';
const cardsOfBoard = id => Object.values(S.cards).filter(c => c.boardId === id);
const myOpenCards = () => visibleCards().filter(c => (c.assignees || []).includes(S.me.id) && kindOf(c) !== 'done');

// ---------- toasts ----------
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.remove(), 3800);
}
const errMsg = e => {
  const c = e && e.code;
  if (c === 'forbidden' || c === 'invalid_argument') return 'Você não tem permissão para esta ação.';
  if (c === 'invalid' && e.message) return e.message;
  if (c === 'unavailable') return 'Sem conexão com o servidor. Verifique a internet e tente de novo.';
  if (c === 'not_found') return 'Este item não existe mais.';
  if (c === 'rate_limited') return e.message;
  return (e && e.message) || 'Não foi possível salvar. Tente novamente.';
};
async function run(fn, okMsg) {
  try { await fn(); if (okMsg) toast(okMsg, 'ok'); return true; }
  catch (e) { console.error(e); toast(errMsg(e), 'bad'); return false; }
}

// ---------- atividade e notificações ----------
function logAct(text, extra = {}) {
  if (!DB || !S.canWrite) return;
  col('activity').add({ by: S.me.id, text, at: Date.now(), ...extra }).catch(() => {});
}
function notify(toIds, type, text, link = {}) {
  if (!DB || !S.canWrite) return;
  new Set((toIds || []).filter(x => x && x !== S.me.id)).forEach(to =>
    col('notifications').add({ to, type, text, link, by: S.me.id, at: Date.now(), read: false }).catch(() => {}));
}
// notificações derivadas (prazos próximos), calculadas localmente
function dueNotifs() {
  return myOpenCards().filter(c => c.due && diffDays(c.due) <= 2).sort(by(c => c.due)).map(c => {
    const d = diffDays(c.due);
    return { id: 'due-' + c.id, virtual: true, type: 'due', at: Date.now() - (3 - d) * 1000, link: { card: c.id }, read: false,
      text: d < 0 ? `A tarefa “${c.title}” está atrasada há ${plural(-d, 'dia', 'dias')}.` : d === 0 ? `A tarefa “${c.title}” vence hoje.` : `A tarefa “${c.title}” vence ${d === 1 ? 'amanhã' : 'em 2 dias'}.` };
  });
}
const allNotifs = () => [...Object.values(S.notifications).sort(by(n => n.at, -1)), ...dueNotifs()];
const unreadCount = () => allNotifs().filter(n => !n.read).length;

// ---------- menções ----------
function mentionIds(text) {
  const ids = [];
  const t = ' ' + String(text).toLowerCase() + ' ';
  membersList().forEach(m => {
    const full = nameOf(m.id).toLowerCase();
    if (!full || full === 'membro') return;
    const first = full.split(' ')[0];
    if (t.includes('@' + full) || new RegExp('@' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'u').test(t)) ids.push(m.id);
  });
  return ids;
}
function renderText(text) {
  let h = esc(text);
  membersList().forEach(m => {
    const n = esc(nameOf(m.id));
    if (n && n !== 'Membro') {
      const re = new RegExp('@' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g');
      h = h.replace(re, `<span class="mention">@${n}</span>`);
    }
  });
  return h;
}

// ---------- agendamento de render ----------
let _rq = 0;
function scheduleRender() { if (_rq) return; _rq = requestAnimationFrame(() => { _rq = 0; render(); }); }
function typingNow() {
  const a = document.activeElement;
  if (!a || !a.matches || !a.matches('input:not([type=checkbox]):not([type=file]),textarea,select')) return false;
  return !!a.closest('#view,#modal') && !a.hasAttribute('data-live');
}

// ---------- modal ----------
const M = {};            // registro: tipo -> (props) => { cls, html, live }
const ACT = {}, CHG = {}, INP = {};
function openModal(type, props = {}) {
  S.modal = { type, props, picker: null, live: false };
  renderModal(true);
}
function closeModal() {
  S.modal = null; S.modalPrev = null;
  const m = $('#modal'); m.classList.remove('open'); m.innerHTML = '';
}
function renderModal(initial) {
  const host = $('#modal');
  if (!S.modal) { host.classList.remove('open'); return; }
  if (!initial && !S.modal.live) return;
  const def = M[S.modal.type](S.modal.props);
  if (!def) { closeModal(); return; }
  S.modal.live = !!def.live;
  const keep = $('#modal .dialog');
  const st = keep ? keep.parentElement.scrollTop : 0;
  host.innerHTML = `<div class="dialog ${def.cls || ''}" role="dialog" aria-modal="true">${def.html}</div>`;
  host.classList.add('open');
  if (!initial) host.scrollTop = st;
  const af = $('#modal [data-autofocus]'); if (af) af.focus();
}
function ask(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise(res => {
    S.modalPrev = S.modal;
    S.modal = { type: 'confirm', props: { title, text, okLabel, danger, res }, picker: null, live: false };
    renderModal(true);
  });
}
M.confirm = p => ({
  cls: '', html: `<div class="dlg-head"><h3>${esc(p.title)}</h3></div><div class="dlg-body muted">${esc(p.text)}</div>
  <div class="dlg-foot"><button class="btn" data-act="confirmNo">Cancelar</button><button class="btn ${p.danger ? 'danger' : 'primary'}" data-act="confirmYes" data-autofocus>${esc(p.okLabel)}</button></div>`,
});
ACT.confirmYes = () => { const r = S.modal.props.res; const prev = S.modalPrev; S.modalPrev = null; S.modal = null; $('#modal').classList.remove('open'); $('#modal').innerHTML = ''; r(true); if (prev && prev.type === 'card') { /* cartão excluído: não reabre */ } };
ACT.confirmNo = () => { const r = S.modal.props.res; const prev = S.modalPrev; S.modalPrev = null; S.modal = prev; if (prev) renderModal(true); else closeModal(); r(false); };
ACT.closeModal = () => closeModal();
const dlgHead = (title, extra = '') => `<div class="dlg-head"><h3>${title}</h3>${extra}<button class="icon-btn" data-act="closeModal" aria-label="Fechar">${ic('x')}</button></div>`;

// ---------- formulários ----------
const val = (root, name) => { const el = root.querySelector(`[name="${name}"]`); return el ? el.value.trim() : ''; };
const optList = (obj, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '') + Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');
const memberOpts = (sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '') + membersList().map(m => `<option value="${esc(m.id)}" ${m.id === sel ? 'selected' : ''}>${esc(nameOf(m.id))}</option>`).join('');
const deptOpts = (sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : '') + deptList().map(d => `<option value="${esc(d.id)}" ${d.id === sel ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
const swatches = (cur, act) => `<div class="swatches">${PALETTE.map(c => `<button type="button" class="swatch ${c === cur ? 'on' : ''}" style="background:${c}" data-act="${act}" data-color="${c}" aria-label="Cor ${c}"></button>`).join('')}</div>`;
const labelChip = l => l ? `<span class="lbl-chip" style="background:${esc(l.color)}">${esc(l.name)}</span>` : '';
const prioPill = p => `<span class="pill ${PRIO_PILL[p] || ''}">${esc(PRIORITIES[p] || p)}</span>`;
const empty = (t, s, btn = '') => `<div class="empty"><b>${esc(t)}</b>${esc(s || '')}${btn ? '<br>' + btn : ''}</div>`;

// ---------- assinaturas do banco ----------
function sub(name, ref, kind = 'map') {
  S.loaded[name] = false;
  const done = () => { if (!S.loaded[name]) { S.loaded[name] = true; checkReady(); } };
  return ref.onSnapshot(snap => {
    if (kind === 'doc') S[name] = snap.exists ? snap.data() : {};
    else if (kind === 'list') S[name] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    else { const o = {}; snap.docs.forEach(d => { o[d.id] = { id: d.id, ...d.data() }; }); S[name] = o; }
    done();
    postData(name);
    scheduleRender();
  }, err => { console.warn('db', name, err); S.errors[name] = err && err.code; done(); scheduleRender(); });
}
function checkReady() {
  if (S.ready) return;
  if (Object.values(S.loaded).every(Boolean)) { S.ready = true; scheduleRender(); }
}
function postData(name) {
  const m = S.me && S.members[S.me.id];
  if (name === 'members' && S.me && S.loaded.members && m && m.active === false) logout('Esta conta foi desativada.');
}
