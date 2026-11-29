'use strict';
/**
 * Regras de permissão aplicadas NO SERVIDOR a toda escrita.
 * Cada função recebe { actor, op, id, data, existing, getDoc } e devolve o documento final a gravar
 * (ou null para exclusão). Qualquer violação lança Forbidden.
 *
 * actor = { id, role: 'admin' (Diretoria) | 'manager' (Coordenador) | 'leader' (Administração), departmentId, managed: [ids de departamentos que gerencia] }
 * Diretoria: tudo. Coordenador: gerencia o(s) próprio(s) departamento(s) e vota. Administração: vê quadros do seu departamento e gerais, atualiza tarefas suas.
 */
class Forbidden extends Error { constructor(msg = 'Você não tem permissão para esta ação.') { super(msg); this.status = 403; this.code = 'forbidden'; } }
class Invalid extends Error { constructor(msg = 'Dados inválidos.') { super(msg); this.status = 400; this.code = 'invalid'; } }
const deny = m => { throw new Forbidden(m); };
const bad = m => { throw new Invalid(m); };

const ROLES = ['admin', 'manager', 'leader'];
const PRIO = ['baixa', 'media', 'alta', 'urgente'];
const KINDS = ['todo', 'doing', 'review', 'done'];
const DEV_TYPES = ['sistema', 'atualizacao', 'bug', 'melhoria', 'implementacao', 'teste'];
const DEV_STATUS = ['backlog', 'andamento', 'teste', 'homologacao', 'concluido'];
const SUG_STATUS = ['pendente', 'aprovada', 'rejeitada', 'desenvolvimento'];
const ID_RE = /^[A-Za-z0-9_.:@+~-]{1,120}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const isAdm = a => a.role === 'admin';
// Diretoria gerencia tudo; Coordenador gerencia apenas os departamentos em a.managed
const mgrOf = (a, dept) => isAdm(a) || (!!dept && (a.managed || []).includes(dept));
const str = (v, max, { min = 0, name = 'campo' } = {}) => { if (typeof v !== 'string' || v.length > max || v.trim().length < min) bad(`Valor inválido para ${name}.`); return v; };
const optId = v => { if (v == null || v === '') return null; if (typeof v !== 'string' || !ID_RE.test(v)) bad('Identificador inválido.'); return v; };
const idArr = (v, max) => { if (!Array.isArray(v) || v.length > max || !v.every(x => typeof x === 'string' && ID_RE.test(x))) bad('Lista inválida.'); return v; };
const num = v => { if (typeof v !== 'number' || !Number.isFinite(v)) bad('Número inválido.'); return v; };
const oneOf = (v, list) => { if (!list.includes(v)) bad('Valor não permitido.'); return v; };
const visibleBoard = (a, b) => isAdm(a) || !b.departmentId || b.departmentId === a.departmentId || (a.managed || []).includes(b.departmentId);

function onlyKeys(data, allowed) {
  for (const k of Object.keys(data)) if (!allowed.includes(k)) deny(`Campo não permitido: ${k}`);
}
function plain(data) { if (!data || typeof data !== 'object' || Array.isArray(data)) bad('Documento inválido.'); }

// ---------- members (criados/removidos só pelos endpoints de usuário) ----------
async function members({ actor: a, op, id, data, existing: ex }) {
  if (op !== 'update' || !ex) deny();
  plain(data);
  const self = id === a.id, tRole = ex.role || 'leader', allowed = new Set();
  if (self) ['name', 'cargo', 'photo'].forEach(k => allowed.add(k));
  if (isAdm(a)) { ['name', 'cargo', 'departmentId', 'deptIds'].forEach(k => allowed.add(k)); if (!self) allowed.add('role'); }
  else if (a.role === 'manager' && 'departmentId' in data && tRole !== 'admin' && !self) {
    // Coordenador: adiciona ao seu departamento quem está sem departamento (ou já é do dele) e remove quem é do dele
    const nd = data.departmentId, mine = a.managed || [];
    if ((nd && mine.includes(nd) && (!ex.departmentId || mine.includes(ex.departmentId))) || (!nd && mine.includes(ex.departmentId))) allowed.add('departmentId');
  }
  onlyKeys(data, [...allowed]);
  const out = { ...ex };
  for (const [k, v] of Object.entries(data)) {
    if (k === 'name') out.name = str(v, 60, { min: 1, name: 'nome' }).trim();
    else if (k === 'cargo') out.cargo = str(v, 60, { name: 'cargo' }).trim();
    else if (k === 'photo') out.photo = v == null ? null : str(v, 80, { name: 'foto' });
    else if (k === 'departmentId') out.departmentId = optId(v);
    else if (k === 'deptIds') out.deptIds = [...new Set(idArr(v, 30))]; // departamentos adicionais (Coordenador)
    else if (k === 'role') out.role = oneOf(v, ROLES);
  }
  return out;
}

async function departments({ actor: a, op, id, data, existing: ex }) {
  if (op === 'delete') { if (!isAdm(a) || !ex) deny(); return null; }
  plain(data);
  const clean = d => {
    const o = {};
    if ('name' in d) o.name = str(d.name, 50, { min: 1, name: 'nome' }).trim();
    if ('description' in d) o.description = str(d.description || '', 300);
    if ('color' in d) o.color = str(d.color, 7); if (o.color && !COLOR_RE.test(o.color)) bad('Cor inválida.');
    if ('leaderId' in d) o.leaderId = optId(d.leaderId);
    return o;
  };
  if (!ex) { if (!isAdm(a)) deny(); onlyKeys(data, ['name', 'description', 'color', 'leaderId', 'createdAt']); const c = clean(data); if (!c.name) bad('Informe o nome.'); return { description: '', leaderId: null, color: '#8A8F98', ...c, createdAt: Date.now() }; }
  if (!mgrOf(a, id)) deny();
  onlyKeys(data, ['name', 'description', 'color', 'leaderId']);
  return { ...ex, ...clean(data) };
}

function validColumns(cols) {
  if (!Array.isArray(cols) || cols.length < 1 || cols.length > 30) bad('Colunas inválidas.');
  return cols.map(c => { if (!c || typeof c !== 'object') bad('Coluna inválida.'); return { id: str(c.id, 40, { min: 1 }), name: str(c.name, 60, { min: 1 }), kind: oneOf(c.kind, KINDS) }; });
}
async function boards({ actor: a, op, id, data, existing: ex }) {
  if (op === 'delete') { if (!ex || !mgrOf(a, ex.departmentId)) deny(); return null; }
  plain(data);
  if (!ex) {
    const dept = optId(data.departmentId);
    if (!mgrOf(a, dept)) deny();
    onlyKeys(data, ['name', 'departmentId', 'columns', 'createdAt', 'createdBy']);
    return { name: str(data.name, 60, { min: 1, name: 'nome' }).trim(), departmentId: dept, columns: validColumns(data.columns), createdAt: Date.now(), createdBy: a.id };
  }
  if (!mgrOf(a, ex.departmentId)) deny();
  onlyKeys(data, ['name', 'departmentId', 'columns']);
  const out = { ...ex };
  if ('name' in data) out.name = str(data.name, 60, { min: 1, name: 'nome' }).trim();
  if ('departmentId' in data) { const d = optId(data.departmentId); if (!mgrOf(a, d)) deny(); out.departmentId = d; }
  if ('columns' in data) out.columns = validColumns(data.columns);
  return out;
}

const CARD_KEYS = ['boardId', 'columnId', 'order', 'title', 'description', 'assignees', 'departmentId', 'priority', 'due', 'labels', 'checklist', 'attachments', 'completedAt', 'createdAt', 'createdBy'];
function cleanCard(d, out = {}) {
  for (const [k, v] of Object.entries(d)) {
    switch (k) {
      case 'columnId': out.columnId = str(v, 40, { min: 1 }); break;
      case 'order': out.order = num(v); break;
      case 'title': out.title = str(v, 140, { min: 1, name: 'título' }).trim(); break;
      case 'description': out.description = str(v, 6000); break;
      case 'assignees': out.assignees = idArr(v, 25); break;
      case 'departmentId': out.departmentId = optId(v); break;
      case 'priority': out.priority = oneOf(v, PRIO); break;
      case 'due': if (v !== '' && !(typeof v === 'string' && DATE_RE.test(v))) bad('Data inválida.'); out.due = v; break;
      case 'labels': out.labels = idArr(v, 30); break;
      case 'checklist':
        if (!Array.isArray(v) || v.length > 100) bad('Checklist inválida.');
        out.checklist = v.map(i => ({ id: str(i.id, 40, { min: 1 }), text: str(i.text, 140, { min: 1 }), done: !!i.done })); break;
      case 'attachments':
        if (!Array.isArray(v) || v.length > 30) bad('Anexos inválidos.');
        out.attachments = v.map(i => ({ id: str(i.id, 80, { min: 1 }), name: str(i.name, 120), type: str(i.type || '', 100), size: Number.isFinite(i.size) ? i.size : 0 })); break;
      case 'completedAt': out.completedAt = v == null ? null : num(v); break;
      case 'boardId': case 'createdAt': case 'createdBy': break; // tratados à parte
      default: deny(`Campo não permitido: ${k}`);
    }
  }
  return out;
}
const cardDept = (c, b) => c.departmentId || (b && b.departmentId) || null;
async function cards({ actor: a, op, id, data, existing: ex, getDoc }) {
  if (op === 'delete') {
    if (!ex) deny(); const b = await getDoc('boards', ex.boardId);
    if (!(mgrOf(a, cardDept(ex, b)) || ex.createdBy === a.id)) deny(); return null;
  }
  plain(data);
  if (!ex) {
    onlyKeys(data, CARD_KEYS);
    const b = await getDoc('boards', data.boardId);
    if (!b || !visibleBoard(a, b)) deny();
    const c = cleanCard(data);
    if (!c.title) bad('Informe o título.');
    if (!b.columns.some(x => x.id === c.columnId)) bad('Coluna inexistente.');
    return { description: '', assignees: [], departmentId: b.departmentId || null, priority: 'media', due: '', labels: [], checklist: [], attachments: [], order: 1, completedAt: null, ...c, boardId: data.boardId, createdBy: a.id, createdAt: Date.now() };
  }
  const b = await getDoc('boards', ex.boardId);
  if (!b) deny();
  if (!(mgrOf(a, cardDept(ex, b)) || (ex.assignees || []).includes(a.id) || ex.createdBy === a.id)) deny();
  onlyKeys(data, CARD_KEYS.filter(k => !['boardId', 'createdAt', 'createdBy'].includes(k)));
  const out = cleanCard(data, { ...ex });
  if ('columnId' in data && !b.columns.some(x => x.id === out.columnId)) bad('Coluna inexistente.');
  return out;
}

async function labels({ actor: a, op, id, data, existing: ex }) {
  if (op === 'delete') { if (!isAdm(a) || !ex) deny(); return null; }
  plain(data); onlyKeys(data, ['name', 'color']);
  const out = { ...(ex || {}) };
  if ('name' in data) out.name = str(data.name, 24, { min: 1, name: 'nome' }).trim();
  if ('color' in data) { if (!COLOR_RE.test(data.color)) bad('Cor inválida.'); out.color = data.color; }
  if (!ex) { if (!out.name || !out.color) bad('Informe nome e cor.'); return out; }
  if (!isAdm(a)) deny();
  return out;
}

const DEV_KEYS = ['type', 'status', 'title', 'description', 'assigneeId', 'priority', 'due', 'fromSuggestion', 'createdAt', 'createdBy'];
function cleanDev(d, out = {}) {
  for (const [k, v] of Object.entries(d)) {
    if (k === 'type') out.type = oneOf(v, DEV_TYPES);
    else if (k === 'status') out.status = oneOf(v, DEV_STATUS);
    else if (k === 'title') out.title = str(v, 120, { min: 1, name: 'título' }).trim();
    else if (k === 'description') out.description = str(v || '', 3000);
    else if (k === 'assigneeId') out.assigneeId = optId(v);
    else if (k === 'priority') out.priority = oneOf(v, PRIO);
    else if (k === 'due') { if (v !== '' && !(typeof v === 'string' && DATE_RE.test(v))) bad('Data inválida.'); out.due = v; }
    else if (k === 'fromSuggestion') out.fromSuggestion = optId(v);
    else if (k === 'createdAt' || k === 'createdBy') { /* ignorados */ }
  }
  return out;
}
async function dev({ actor: a, op, data, existing: ex }) {
  if (op === 'delete') { if (!ex || !(isAdm(a) || ex.createdBy === a.id)) deny(); return null; }
  plain(data);
  if (!ex) { onlyKeys(data, DEV_KEYS); const c = cleanDev(data); if (!c.title || !c.type) bad('Dados incompletos.'); return { status: 'backlog', priority: 'media', description: '', assigneeId: null, due: '', ...c, createdBy: a.id, createdAt: Date.now() }; }
  if (!(isAdm(a) || a.role === 'manager' || ex.assigneeId === a.id || ex.createdBy === a.id)) deny();
  onlyKeys(data, DEV_KEYS.filter(k => !['createdAt', 'createdBy'].includes(k)));
  return cleanDev(data, { ...ex });
}

async function suggestions({ actor: a, op, data, existing: ex }) {
  if (op === 'delete') { if (!ex || !(isAdm(a) || ex.authorId === a.id)) deny(); return null; }
  plain(data);
  if (!ex) { onlyKeys(data, ['title', 'description', 'authorId', 'status', 'createdAt']); return { title: str(data.title, 120, { min: 1, name: 'título' }).trim(), description: str(data.description || '', 1500), authorId: a.id, status: 'pendente', createdAt: Date.now() }; }
  if (!isAdm(a)) deny(); // só a Diretoria aprova, rejeita e encaminha
  onlyKeys(data, ['status', 'decidedBy', 'devId']);
  const out = { ...ex };
  if ('status' in data) { out.status = oneOf(data.status, SUG_STATUS); out.decidedBy = a.id; }
  if ('devId' in data) out.devId = optId(data.devId);
  return out;
}

async function votes({ actor: a, op, id, data, existing: ex }) {
  if (op === 'delete') { if (!id.endsWith('_' + a.id)) deny(); return null; }
  plain(data);
  const sid = optId(data.sid);
  if (op !== 'set' || !sid || id !== `${sid}_${a.id}`) deny();
  return { sid, uid: a.id, at: Date.now() };
}

async function comments({ actor: a, op, data, existing: ex, getDoc }) {
  if (op === 'delete') { if (!ex || !(ex.by === a.id || isAdm(a))) deny(); return null; }
  if (op !== 'set' || ex) deny();
  plain(data); onlyKeys(data, ['parentType', 'parentId', 'by', 'text', 'at']);
  const type = oneOf(data.parentType, ['card', 'suggestion']), pid = optId(data.parentId);
  if (!pid) bad('Referência inválida.');
  if (type === 'card') { const c = await getDoc('cards', pid), b = c && await getDoc('boards', c.boardId); if (!c || !b || !visibleBoard(a, b)) deny(); }
  else if (!(await getDoc('suggestions', pid))) deny();
  return { parentType: type, parentId: pid, by: a.id, text: str(data.text, 2000, { min: 1, name: 'texto' }).trim(), at: Date.now() };
}

async function notifications({ actor: a, op, data, existing: ex, getDoc }) {
  if (op === 'delete') { if (!ex || ex.to !== a.id) deny(); return null; }
  plain(data);
  if (!ex) {
    onlyKeys(data, ['to', 'type', 'text', 'link', 'by', 'at', 'read']);
    const to = optId(data.to); if (!to || !(await getDoc('members', to))) bad('Destinatário inválido.');
    const link = {}; if (data.link && typeof data.link === 'object') { if (data.link.card) link.card = optId(data.link.card); if (data.link.view) link.view = str(data.link.view, 40); }
    return { to, type: str(data.type, 20), text: str(data.text, 400, { min: 1 }), link, by: a.id, at: Date.now(), read: false };
  }
  if (ex.to !== a.id) deny();
  onlyKeys(data, ['read']);
  return { ...ex, read: !!data.read };
}

async function activity({ actor: a, op, data, existing: ex }) {
  if (op !== 'set' || ex) deny();
  plain(data); onlyKeys(data, ['by', 'text', 'at', 'cardId', 'boardId', 'departmentId']);
  const out = { by: a.id, text: str(data.text, 400, { min: 1 }), at: Date.now() };
  for (const k of ['cardId', 'boardId', 'departmentId']) if (data[k]) out[k] = optId(data[k]);
  return out;
}

async function settings({ actor: a, op, id, data, existing: ex }) {
  if (a.role !== 'admin' || id !== 'app' || op === 'delete') deny();
  plain(data); onlyKeys(data, ['name']);
  return { ...(ex || {}), name: str(data.name || '', 40).trim() };
}

const POLICY = { members, departments, boards, cards, labels, dev, suggestions, votes, comments, notifications, activity, settings };
module.exports = { POLICY, Forbidden, Invalid, ID_RE, ROLES, isAdm, visibleBoard };
