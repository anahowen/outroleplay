'use strict';
/* ============================================================
   QUADROS (Kanban), CARTÃO, DRAG & DROP
   ============================================================ */
let _ccSrc, _cc;
function cmtCount(id) {
  if (_ccSrc !== S.comments) { _ccSrc = S.comments; _cc = {}; Object.values(S.comments).forEach(x => { _cc[x.parentId] = (_cc[x.parentId] || 0) + 1; }); }
  return _cc[id] || 0;
}
const commentsOf = id => Object.values(S.comments).filter(x => x.parentId === id).sort(by(x => x.at));
const canManageBoard = b => isMgr() || (!!b.departmentId && canManageDept(b.departmentId));
const sortedCards = (boardId, colId) => cardsOfBoard(boardId).filter(c => c.columnId === colId).sort(by(c => (c.order || 0) * 1e6 + (c.createdAt || 0) / 1e9));

// ---------- operações ----------
async function createCard(b, colId, f = {}) {
  const cl = b.columns.find(x => x.id === colId) || b.columns[0];
  const siblings = cardsOfBoard(b.id).filter(c => c.columnId === cl.id);
  const id = rid('k'), now = Date.now();
  const doc = {
    boardId: b.id, columnId: cl.id, order: (siblings.length ? Math.max(...siblings.map(c => c.order || 0)) : 0) + 1,
    title: f.title, description: '', assignees: f.assignees || [], departmentId: b.departmentId || null,
    priority: f.priority || 'media', due: f.due || '', labels: [], checklist: [], attachments: [],
    createdBy: S.me.id, createdAt: now, completedAt: cl.kind === 'done' ? now : null,
  };
  await col('cards').doc(id).set(doc);
  logAct(`criou a tarefa “${f.title}”`, { cardId: id, boardId: b.id, departmentId: doc.departmentId });
  if (doc.assignees.length) notify(doc.assignees, 'assign', `atribuiu a você a tarefa “${f.title}”`, { card: id });
  return id;
}
async function moveCard(c, colId, order) {
  const b = S.boards[c.boardId], cl = b.columns.find(x => x.id === colId);
  if (!cl) return;
  const patch = { columnId: colId, order, completedAt: cl.kind === 'done' ? (c.completedAt || Date.now()) : null };
  await col('cards').doc(c.id).update(patch);
  if (colId !== c.columnId) logAct(`moveu “${c.title}” para ${cl.name}`, { cardId: c.id, boardId: b.id, departmentId: cardDept(c) });
}
const patchCard = (id, patch) => run(() => col('cards').doc(id).update(patch));
async function saveColumns(b, cols) { await col('boards').doc(b.id).update({ columns: cols }); }

// ---------- LISTA DE QUADROS ----------
V.boards = () => {
  const list = boardsList();
  const canNew = canCreateBoard();
  return `<div class="page"><div class="page-head"><div><h2>Meus Quadros</h2><p>Quadros Kanban dos departamentos e da equipe.</p></div>
    ${canNew ? `<button class="btn primary" data-act="newBoard">${ic('plus', 'sm')} Novo quadro</button>` : ''}</div>
  ${list.length ? `<div class="grid g4">${list.map(b => {
    const cs = cardsOfBoard(b.id), done = cs.filter(c => kindOf(c) === 'done').length, late = cs.filter(isLate).length;
    const colr = b.departmentId ? deptColor(b.departmentId) : '#8A8F98';
    return `<div class="card board-tile" data-act="goBoard" data-id="${esc(b.id)}"><div class="strip" style="background:${esc(colr)}"></div><h4>${esc(b.name)}</h4>
      <div class="muted" style="font-size:12px">${esc(b.departmentId ? deptName(b.departmentId) : 'Geral')}</div>
      <div class="bar"><i style="width:${cs.length ? Math.round(done / cs.length * 100) : 0}%"></i></div>
      <div class="meta"><span>${plural(cs.length, 'cartão', 'cartões')}</span>${late ? `<span class="pill bad">${late} atrasada${late > 1 ? 's' : ''}</span>` : `<span>${done} concluída${done === 1 ? '' : 's'}</span>`}</div></div>`;
  }).join('')}${canNew ? `<div class="card board-tile new" data-act="newBoard">${ic('plus')}<span>Novo quadro</span></div>` : ''}</div>`
    : empty('Nenhum quadro disponível', canNew ? 'Crie o primeiro quadro ou aplique a estrutura sugerida para o servidor.' : 'Peça a um gestor para criar um quadro para o seu departamento.',
      isAdm() && !deptList().length ? `<button class="btn primary" data-act="seedStructure">Criar estrutura sugerida</button>` : (canNew ? `<button class="btn primary" data-act="newBoard">Novo quadro</button>` : ''))}</div>`;
};
ACT.goBoard = el => { location.hash = 'board-' + el.dataset.id; };

// ---------- QUADRO KANBAN ----------
function passFilters(c) {
  const f = S.f.board;
  if (f.q && !(c.title || '').toLowerCase().includes(f.q.toLowerCase())) return false;
  if (f.assignee && !(c.assignees || []).includes(f.assignee)) return false;
  if (f.prio && c.priority !== f.prio) return false;
  if (f.label && !(c.labels || []).includes(f.label)) return false;
  if (f.mine && !(c.assignees || []).includes(S.me.id)) return false;
  return true;
}
function kcard(c) {
  const lbs = (c.labels || []).map(labelOf).filter(Boolean);
  const late = isLate(c), k = kindOf(c), ck = c.checklist || [], cd = ck.filter(x => x.done).length, nc = cmtCount(c.id), na = (c.attachments || []).length;
  let due = '';
  if (c.due) { const d = diffDays(c.due); due = `<span class="due ${k === 'done' ? 'done' : late ? 'late' : d <= 2 ? 'soon' : ''}">${ic('calendar', 'sm')}${fmtD(c.due)}</span>`; }
  return `<div class="kcard ${late ? 'late' : ''}" draggable="true" data-id="${esc(c.id)}" data-act="openCard">
    ${lbs.length ? `<div class="labels">${lbs.map(labelChip).join('')}</div>` : ''}
    <div class="title">${esc(c.title)}</div>
    <div class="meta"><span title="Prioridade ${esc(PRIORITIES[c.priority] || '')}"><i class="prio prio-${esc(c.priority || 'media')}"></i></span>${due}
      ${ck.length ? `<span>${ic('checksq', 'sm')}${cd}/${ck.length}</span>` : ''}${nc ? `<span>${ic('comment', 'sm')}${nc}</span>` : ''}${na ? `<span>${ic('clip', 'sm')}${na}</span>` : ''}
      ${avs(c.assignees)}</div></div>`;
}
V.board = () => {
  const b = S.boards[S.param];
  if (!b || !canSeeBoard(b)) return `<div class="page">${empty('Quadro não encontrado', 'Ele pode ter sido excluído ou você não tem acesso.', `<a class="btn" href="#boards">Voltar aos quadros</a>`)}</div>`;
  const f = S.f.board, manage = canManageBoard(b);
  const people = membersList();
  const colsHtml = b.columns.map((cl, i) => {
    const all = sortedCards(b.id, cl.id), cs = all.filter(passFilters);
    return `<div class="col" data-col="${esc(cl.id)}">
      <div class="col-head"><span class="k-kind k-${esc(cl.kind)}"></span><h3 title="${esc(KINDS[cl.kind] || '')}">${esc(cl.name)}</h3><span class="count">${cs.length}${cs.length !== all.length ? '/' + all.length : ''}</span>
        ${manage ? `<button class="icon-btn" style="width:28px;height:28px" data-act="colMenu" data-id="${esc(cl.id)}" aria-label="Opções da coluna">${ic('more')}</button>` : ''}
        ${S.colMenu === cl.id ? colMenu(b, cl, i) : ''}</div>
      <div class="col-body" data-drop="${esc(cl.id)}">${cs.map(kcard).join('')}</div>
      <div class="col-add">${S.adding === cl.id
        ? `<textarea placeholder="Título da tarefa… (Enter para criar)" data-autofocus data-enter="addCard" data-col="${esc(cl.id)}"></textarea><div class="row" style="gap:6px"><button class="btn primary sm" data-act="addCard" data-col="${esc(cl.id)}">Adicionar</button><button class="btn ghost sm" data-act="addCancel" style="flex:none">Cancelar</button></div>`
        : S.canWrite ? `<button class="btn ghost sm" data-act="addOpen" data-col="${esc(cl.id)}">${ic('plus', 'sm')} Adicionar cartão</button>` : ''}</div></div>`;
  }).join('');
  return `<div class="board-head"><a class="icon-btn" href="#boards" aria-label="Voltar">${ic('left')}</a><h2>${esc(b.name)}</h2>
      <span class="pill" style="gap:6px"><i class="dotc" style="background:${esc(b.departmentId ? deptColor(b.departmentId) : '#8A8F98')}"></i>${esc(b.departmentId ? deptName(b.departmentId) : 'Geral')}</span>
      ${manage ? `<button class="btn ghost sm" data-act="editBoard" data-id="${esc(b.id)}">${ic('edit', 'sm')} Editar</button>` : ''}
      <div class="filters">
        <input type="search" placeholder="Filtrar…" value="${esc(f.q)}" data-keep="bq" data-live data-inp="boardQ">
        <select data-live data-chg="boardF" data-k="assignee">${memberOpts(f.assignee, 'Responsável')}</select>
        <select data-live data-chg="boardF" data-k="prio">${optList(PRIORITIES, f.prio, 'Prioridade')}</select>
        <select data-live data-chg="boardF" data-k="label">${`<option value="">Etiqueta</option>` + Object.values(S.labels).map(l => `<option value="${esc(l.id)}" ${l.id === f.label ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
        <button class="btn sm ${f.mine ? 'primary' : ''}" data-act="boardMine">Minhas</button></div></div>
    <div class="board-scroll">${colsHtml}${manage ? `<div class="col-new"><button class="btn" data-act="addCol" data-id="${esc(b.id)}">${ic('plus', 'sm')} Adicionar coluna</button></div>` : ''}</div>`;
};
const colMenu = (b, cl, i) => `<div class="menu" data-menu>
  <button data-act="colRename" data-id="${esc(cl.id)}">${ic('edit', 'sm')} Renomear</button>
  <div class="mi" style="padding:4px 10px"><select data-chg="colKind" data-id="${esc(cl.id)}" title="Tipo da coluna">${optList(KINDS, cl.kind)}</select></div>
  <button data-act="colLeft" data-id="${esc(cl.id)}" ${i === 0 ? 'disabled' : ''}>${ic('left', 'sm')} Mover para esquerda</button>
  <button data-act="colRight" data-id="${esc(cl.id)}" ${i === b.columns.length - 1 ? 'disabled' : ''}>${ic('right', 'sm')} Mover para direita</button><hr>
  <button class="danger" data-act="colDelete" data-id="${esc(cl.id)}">${ic('trash', 'sm')} Excluir coluna</button></div>`;
INP.boardQ = el => { S.f.board.q = el.value; render(true); };
CHG.boardF = el => { S.f.board[el.dataset.k] = el.value; render(true); };
ACT.boardMine = () => { S.f.board.mine = !S.f.board.mine; render(true); };
ACT.openCard = el => { if (S.dragging) return; openModal('card', { id: el.dataset.id }); };
ACT.addOpen = el => { S.adding = el.dataset.col; render(true); };
ACT.addCancel = () => { S.adding = null; render(true); };
ACT.addCard = async el => {
  const ta = $('.col-add textarea'); const title = ta ? ta.value.trim() : '';
  if (!title) { ta && ta.focus(); return; }
  const b = S.boards[S.param]; const colId = el.dataset.col;
  ta.value = '';
  await run(() => createCard(b, colId, { title }));
  const n = $('.col-add textarea'); if (n) n.focus();
};
ACT.colMenu = el => { S.colMenu = S.colMenu === el.dataset.id ? null : el.dataset.id; render(true); };
const curBoard = () => S.boards[S.param];
ACT.colRename = el => { const b = curBoard(), cl = b.columns.find(x => x.id === el.dataset.id); S.colMenu = null; render(true);
  openModal('prompt', { title: 'Renomear coluna', label: 'Nome da coluna', value: cl.name, ok: v => run(() => saveColumns(b, b.columns.map(x => x.id === cl.id ? { ...x, name: v } : x))) }); };
ACT.addCol = () => { const b = curBoard(); openModal('prompt', { title: 'Nova coluna', label: 'Nome da coluna', value: '', ok: v => run(() => saveColumns(b, [...b.columns, { id: rid('c'), name: v, kind: 'doing' }])) }); };
CHG.colKind = el => { const b = curBoard(); run(() => saveColumns(b, b.columns.map(x => x.id === el.dataset.id ? { ...x, kind: el.value } : x)));
  // ajusta completedAt dos cartões ao mudar o tipo
  const now = Date.now();
  cardsOfBoard(b.id).filter(c => c.columnId === el.dataset.id).forEach(c => col('cards').doc(c.id).update({ completedAt: el.value === 'done' ? (c.completedAt || now) : null }).catch(() => {})); };
const shiftCol = (el, d) => { const b = curBoard(), a = [...b.columns], i = a.findIndex(x => x.id === el.dataset.id), j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; run(() => saveColumns(b, a)); };
ACT.colLeft = el => shiftCol(el, -1);
ACT.colRight = el => shiftCol(el, 1);
ACT.colDelete = async el => {
  const b = curBoard(), cl = b.columns.find(x => x.id === el.dataset.id); S.colMenu = null; render(true);
  if (b.columns.length < 2) return toast('O quadro precisa de pelo menos uma coluna.', 'bad');
  const n = sortedCards(b.id, cl.id), dest = b.columns.find(x => x.id !== cl.id);
  if (!(await ask('Excluir coluna', n.length ? `A coluna “${cl.name}” tem ${plural(n.length, 'cartão', 'cartões')}. Eles serão movidos para “${dest.name}”.` : `Excluir a coluna “${cl.name}”?`, 'Excluir', true))) return;
  await run(async () => {
    const end = Math.max(0, ...sortedCards(b.id, dest.id).map(c => c.order || 0));
    for (let i = 0; i < n.length; i++) await moveCard(n[i], dest.id, end + i + 1);
    await saveColumns(b, b.columns.filter(x => x.id !== cl.id));
  });
};

// ---------- DRAG & DROP ----------
function initDnd() {
  document.addEventListener('dragstart', e => {
    const k = e.target.closest && e.target.closest('.kcard'); if (!k) return;
    const c = S.cards[k.dataset.id];
    if (!c || !canEditCard(c)) { e.preventDefault(); toast('Você só pode mover tarefas atribuídas a você ou criadas por você.'); return; }
    S.dragging = c.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id);
    setTimeout(() => k.classList.add('dragging'), 0);
  });
  document.addEventListener('dragover', e => {
    if (!S.dragging) return;
    const sc = $('.board-scroll');
    if (sc) { const r = sc.getBoundingClientRect(); if (e.clientX < r.left + 60) sc.scrollLeft -= 18; else if (e.clientX > r.right - 60) sc.scrollLeft += 18; }
    const body = e.target.closest && e.target.closest('.col-body'); if (!body) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    $$('.col-body.over').forEach(x => x !== body && x.classList.remove('over')); body.classList.add('over');
    const after = [...body.querySelectorAll('.kcard:not(.dragging)')].find(k => { const r = k.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
    let ph = $('.drop-ph'); if (!ph) { ph = document.createElement('div'); ph.className = 'drop-ph'; }
    if (after) body.insertBefore(ph, after); else body.appendChild(ph);
  });
  document.addEventListener('drop', e => {
    if (!S.dragging) return;
    const body = e.target.closest && e.target.closest('.col-body'); if (!body) return;
    e.preventDefault();
    const c = S.cards[S.dragging], ph = $('.drop-ph');
    const sib = (n, dir) => { while (n && (!n.classList.contains('kcard') || n.classList.contains('dragging'))) n = dir < 0 ? n.previousElementSibling : n.nextElementSibling; return n; };
    const p = ph ? sib(ph.previousElementSibling, -1) : null, nx = ph ? sib(ph.nextElementSibling, 1) : null;
    const po = p && S.cards[p.dataset.id] ? S.cards[p.dataset.id].order || 0 : null, no = nx && S.cards[nx.dataset.id] ? S.cards[nx.dataset.id].order || 0 : null;
    const order = po != null && no != null ? (po + no) / 2 : po != null ? po + 1 : no != null ? no - 1 : 1;
    const colId = body.dataset.drop;
    if (c && (colId !== c.columnId || order !== c.order)) run(() => moveCard(c, colId, order));
  });
  document.addEventListener('dragend', () => {
    S.dragging = null; $$('.drop-ph').forEach(x => x.remove()); $$('.col-body.over').forEach(x => x.classList.remove('over')); $$('.kcard.dragging').forEach(x => x.classList.remove('dragging'));
    if (S.dirty) render();
  });
}

// ---------- modal: prompt genérico ----------
M.prompt = p => ({ cls: '', html: `${dlgHead(esc(p.title))}<div class="dlg-body"><label class="f">${esc(p.label)}</label><input type="text" id="prompt-in" value="${esc(p.value || '')}" data-autofocus data-enter="promptOk" maxlength="80"></div>
  <div class="dlg-foot"><button class="btn" data-act="closeModal">Cancelar</button><button class="btn primary" data-act="promptOk">Salvar</button></div>` });
ACT.promptOk = () => { const v = $('#prompt-in').value.trim(); if (!v) return; const cb = S.modal.props.ok; closeModal(); cb(v); };

// ---------- modal: novo quadro / editar ----------
M.board = p => {
  const b = p.id ? S.boards[p.id] : null;
  const depts = isAdm() ? deptList() : deptList().filter(d => managedDepts().includes(d.id));
  return { cls: '', html: `${dlgHead(b ? 'Editar quadro' : 'Novo quadro')}<div class="dlg-body" data-form>
    <div class="field"><label class="f">Nome</label><input type="text" name="name" value="${esc(b ? b.name : '')}" maxlength="60" data-autofocus data-enter="boardSave"></div>
    <div class="field"><label class="f">Departamento</label><select name="dept">${isAdm() ? '<option value="">Geral (toda a equipe)</option>' : ''}${depts.map(d => `<option value="${esc(d.id)}" ${b && b.departmentId === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select></div></div>
    <div class="dlg-foot">${b ? `<button class="btn danger" style="margin-right:auto" data-act="boardDelete" data-id="${esc(b.id)}">Excluir quadro</button>` : ''}<button class="btn" data-act="closeModal">Cancelar</button><button class="btn primary" data-act="boardSave" data-id="${esc(b ? b.id : '')}">Salvar</button></div>` };
};
ACT.newBoard = () => openModal('board', {});
ACT.editBoard = el => openModal('board', { id: el.dataset.id });
ACT.boardSave = async el => {
  const root = $('#modal'), name = val(root, 'name'), dept = val(root, 'dept') || null;
  if (!name) return toast('Dê um nome ao quadro.', 'bad');
  const id = (el.dataset.id || $('#modal [data-act=boardSave]').dataset.id);
  closeModal();
  if (id) { await run(() => col('boards').doc(id).update({ name, departmentId: dept }), 'Quadro atualizado'); }
  else {
    const nid = rid('b');
    if (await run(() => col('boards').doc(nid).set({ name, departmentId: dept, columns: DEFAULT_COLS(), createdAt: Date.now(), createdBy: S.me.id }), 'Quadro criado')) location.hash = 'board-' + nid;
  }
};
ACT.boardDelete = async el => {
  const b = S.boards[el.dataset.id], n = cardsOfBoard(b.id);
  if (!(await ask('Excluir quadro', `O quadro “${b.name}” e ${plural(n.length, 'cartão', 'cartões')} serão excluídos permanentemente.`, 'Excluir', true))) return;
  await run(async () => {
    for (const c of n) { for (const m of commentsOf(c.id)) await col('comments').doc(m.id).delete(); await col('cards').doc(c.id).delete(); }
    await col('boards').doc(b.id).delete();
  }, 'Quadro excluído');
  location.hash = 'boards';
};

// ---------- modal: nova tarefa (rápida) ----------
M.newCard = p => {
  const bl = boardsList();
  if (!bl.length) return { cls: '', html: `${dlgHead('Nova tarefa')}<div class="dlg-body">${empty('Nenhum quadro disponível', 'Crie um quadro antes de adicionar tarefas.')}</div>` };
  const cur = bl.find(b => b.id === p.boardId) || bl.find(b => b.departmentId && b.departmentId === myDept()) || bl[0];
  return { cls: '', html: `${dlgHead('Nova tarefa')}<div class="dlg-body" data-form>
    <div class="field"><label class="f">Título</label><input type="text" name="title" maxlength="140" placeholder="O que precisa ser feito?" data-autofocus data-enter="ncSubmit"></div>
    <div class="row"><div class="field"><label class="f">Quadro</label><select name="board" data-chg="ncBoard">${bl.map(b => `<option value="${esc(b.id)}" ${b.id === cur.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></div>
    <div class="field"><label class="f">Coluna</label><select name="column" id="nc-col">${cur.columns.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></div></div>
    <div class="row"><div class="field"><label class="f">Prioridade</label><select name="prio">${optList(PRIORITIES, 'media')}</select></div>
    <div class="field"><label class="f">Entrega</label><input type="date" name="due"></div></div></div>
    <div class="dlg-foot"><button class="btn" data-act="closeModal">Cancelar</button><button class="btn" data-act="ncSubmit" data-open="1">Criar e abrir</button><button class="btn primary" data-act="ncSubmit">Criar tarefa</button></div>` };
};
ACT.newCard = () => openModal('newCard', { boardId: S.view === 'board' ? S.param : null });
CHG.ncBoard = el => { const b = S.boards[el.value]; $('#nc-col').innerHTML = b.columns.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join(''); };
ACT.ncSubmit = async el => {
  const root = $('#modal'), title = val(root, 'title');
  if (!title) return toast('Informe o título da tarefa.', 'bad');
  const b = S.boards[val(root, 'board')];
  const f = { title, priority: val(root, 'prio'), due: val(root, 'due') };
  const colId = val(root, 'column');
  closeModal();
  let id; if (await run(async () => { id = await createCard(b, colId, f); }, 'Tarefa criada') && el.dataset.open) openModal('card', { id });
};

// ---------- modal: cartão ----------
M.card = p => {
  const c = S.cards[p.id]; if (!c) return null;
  const b = S.boards[c.boardId]; if (!b) return null;
  const ro = !canEditCard(c), d = ro ? 'disabled' : '';
  const pick = S.modal.picker, ck = c.checklist || [], cd = ck.filter(x => x.done).length;
  const lbs = (c.labels || []).map(labelOf).filter(Boolean);
  const cm = commentsOf(c.id), hist = S.activity.filter(a => a.cardId === c.id).slice(0, 8);
  const nc = S.modal.newColor || PALETTE[0];
  const peoplePick = `<div class="picker">${membersList().map(m => `<label><input type="checkbox" data-chg="cardAssignee" data-id="${esc(m.id)}" ${(c.assignees || []).includes(m.id) ? 'checked' : ''}>${avatar(m.id, 's')}<span>${esc(nameOf(m.id))}</span></label>`).join('') || '<div class="empty" style="padding:12px">Nenhum integrante</div>'}</div>`;
  const lblPick = `<div class="picker">${Object.values(S.labels).map(l => `<label><input type="checkbox" data-chg="cardLabel" data-id="${esc(l.id)}" ${(c.labels || []).includes(l.id) ? 'checked' : ''}>${labelChip(l)}</label>`).join('')}
    <div class="newlbl" style="flex-wrap:wrap"><input type="text" placeholder="Nova etiqueta" maxlength="24" id="lbl-name" data-inp="lblName" value="${esc(S.modal.newName || '')}" style="flex:1;min-width:100px"><button class="btn sm" data-act="lblCreate">Criar</button>
    <div style="width:100%">${swatches(nc, 'lblColor')}</div></div></div>`;
  const body = `
    <div class="card-grid"><div>
      <input class="card-title-in" type="text" value="${esc(c.title)}" maxlength="140" data-chg="cardField" data-f="title" ${d} aria-label="Título">
      <div class="muted" style="font-size:12px">em <b style="color:var(--text-2)">${esc(b.name)}</b> · criada por ${esc(nameOf(c.createdBy))} ${c.createdAt ? ago(c.createdAt) : ''}${c.completedAt && kindOf(c) === 'done' ? ` · concluída em ${fmtTs(c.completedAt)}` : ''}</div>
      <div class="sec"><h4>Descrição</h4><textarea placeholder="Adicione detalhes, links, critérios de aceite…" data-chg="cardField" data-f="description" ${d}>${esc(c.description || '')}</textarea></div>
      <div class="sec"><h4>${ic('checksq', 'sm')} Checklist ${ck.length ? `<span class="faint" style="text-transform:none;letter-spacing:0">${cd}/${ck.length}</span>` : ''}</h4>
        ${ck.length ? `<div class="bar" style="margin-bottom:8px"><i style="width:${Math.round(cd / ck.length * 100)}%"></i></div>` : ''}
        ${ck.map(i => `<div class="chk ${i.done ? 'done' : ''}"><input type="checkbox" data-chg="ckToggle" data-id="${esc(i.id)}" ${i.done ? 'checked' : ''} ${d}><span>${esc(i.text)}</span>${ro ? '' : `<button class="icon-btn x" style="width:26px;height:26px" data-act="ckDel" data-id="${esc(i.id)}" aria-label="Remover">${ic('x', 'sm')}</button>`}</div>`).join('')}
        ${ro ? '' : `<input type="text" id="ck-in" placeholder="Adicionar item e pressionar Enter" data-enter="ckAdd" maxlength="140" style="margin-top:6px">`}</div>
      <div class="sec"><h4>${ic('clip', 'sm')} Anexos</h4>
        ${(c.attachments || []).map(a => { const u = '/api/files/' + encodeURIComponent(a.id); const img = /^image\//.test(a.type || ''); return `<div class="att">${img ? `<img src="${u}" alt="">` : `<span class="ic">${ic('clip')}</span>`}<div class="grow"><a href="${u}" target="_blank" rel="noopener">${esc(a.name)}</a><span class="faint" style="font-size:11px">${a.size ? Math.max(1, Math.round(a.size / 1024)) + ' KB' : ''}</span></div>${ro ? '' : `<button class="icon-btn" data-act="attDel" data-id="${esc(a.id)}" aria-label="Remover anexo">${ic('x', 'sm')}</button>`}</div>`; }).join('')}
        ${ro ? '' : ASSETS ? `<label class="btn sm" style="cursor:pointer">${ic('plus', 'sm')} Anexar arquivo ou imagem<input type="file" multiple hidden data-chg="attach"></label>` : `<div class="faint" style="font-size:12px">Envio de arquivos indisponível para o seu nível de acesso.</div>`}</div>
      <div class="sec"><h4>${ic('comment', 'sm')} Comentários e atualizações</h4>
        ${cm.map(m => `<div class="cmt">${avatar(m.by)}<div class="bub"><div class="h"><b>${esc(nameOf(m.by))}</b>${ago(m.at)}${m.by === S.me.id || isMgr() ? ` · <button class="faint" style="font-size:12px" data-act="cmtDel" data-id="${esc(m.id)}">excluir</button>` : ''}</div><div class="tx">${renderText(m.text)}</div></div></div>`).join('')}
        ${S.canWrite ? `<div class="cmt">${avatar(S.me.id)}<div class="bub"><textarea id="cmt-in" placeholder="Escreva um comentário… use @ para mencionar" data-inp="cmt" style="min-height:64px"></textarea><div id="mention-pop"></div><div style="margin-top:8px"><button class="btn primary sm" data-act="cmtPost">Comentar</button></div></div></div>` : ''}
        ${hist.length ? `<div style="margin-top:8px">${hist.map(a => `<div class="hist">${esc(nameOf(a.by))} ${esc(a.text)} · ${ago(a.at)}</div>`).join('')}</div>` : ''}</div>
    </div><div>
      <div class="side-f"><label class="f">Coluna</label><select data-chg="cardCol" ${d}>${b.columns.map(x => `<option value="${esc(x.id)}" ${x.id === c.columnId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="side-f"><label class="f">Responsáveis</label>${(c.assignees || []).length ? `<div class="item" style="margin-bottom:6px;flex-wrap:wrap;gap:6px">${c.assignees.map(i => `<span class="pill">${avatar(i, 's')}${esc(firstName(i))}</span>`).join('')}</div>` : ''}
        ${ro ? '' : `<button class="btn sm" data-act="pick" data-p="assignees">${ic('user', 'sm')} ${pick === 'assignees' ? 'Fechar' : 'Definir'}</button>${pick === 'assignees' ? peoplePick : ''}`}</div>
      <div class="side-f"><label class="f">Departamento</label><select data-chg="cardField" data-f="departmentId" ${d}>${deptOpts(c.departmentId, 'Sem departamento')}</select></div>
      <div class="side-f"><label class="f">Prioridade</label><select data-chg="cardField" data-f="priority" ${d}>${optList(PRIORITIES, c.priority)}</select></div>
      <div class="side-f"><label class="f">Entrega</label><input type="date" value="${esc(c.due || '')}" data-chg="cardField" data-f="due" ${d}>${isLate(c) ? `<div class="pill bad" style="margin-top:6px">Atrasada</div>` : ''}</div>
      <div class="side-f"><label class="f">Etiquetas</label>${lbs.length ? `<div class="labels-row">${lbs.map(labelChip).join('')}</div>` : ''}
        ${ro ? '' : `<button class="btn sm" data-act="pick" data-p="labels">${ic('tag', 'sm')} ${pick === 'labels' ? 'Fechar' : 'Gerenciar'}</button>${pick === 'labels' ? lblPick : ''}`}</div>
      ${canDeleteCard(c) ? `<button class="btn danger sm" data-act="cardDelete" data-id="${esc(c.id)}">${ic('trash', 'sm')} Excluir tarefa</button>` : ''}
      ${ro ? `<div class="faint" style="font-size:12px;margin-top:10px">Somente leitura: você pode comentar, mas só responsáveis e gestores editam esta tarefa.</div>` : ''}
    </div></div>`;
  return { cls: 'wide', live: true, html: `${dlgHead(`<span class="pill" style="gap:6px"><i class="k-kind k-${esc(kindOf(c))}"></i>${esc((colOf(c) || {}).name || '')}</span> ${prioPill(c.priority)}`)}<div class="dlg-body">${body}</div>` };
};
const curCard = () => S.cards[S.modal.props.id];
ACT.pick = el => { S.modal.picker = S.modal.picker === el.dataset.p ? null : el.dataset.p; renderModal(true); };
CHG.cardField = async el => {
  const c = curCard(), f = el.dataset.f; let v = el.value;
  if (f === 'title') { v = v.trim(); if (!v) { el.value = c.title; return; } }
  if (f === 'description') v = v.replace(/\s+$/, '');
  if (v === (c[f] || '')) return;
  const ok = await run(() => col('cards').doc(c.id).update({ [f]: f === 'departmentId' ? (v || null) : v }));
  if (!ok) return;
  const ex = { cardId: c.id, boardId: c.boardId, departmentId: cardDept(c) };
  if (f === 'due') { logAct(`${v ? `definiu o prazo de “${c.title}” para ${fmtD(v)}` : `removeu o prazo de “${c.title}”`}`, ex); notify(c.assignees, 'due', v ? `alterou o prazo da tarefa “${c.title}” para ${fmtD(v)}` : `removeu o prazo da tarefa “${c.title}”`, { card: c.id }); }
  if (f === 'priority') logAct(`alterou a prioridade de “${c.title}” para ${PRIORITIES[v]}`, ex);
  if (f === 'title') logAct(`renomeou a tarefa “${c.title}” para “${v}”`, ex);
};
CHG.cardCol = async el => {
  const c = curCard(), cs = sortedCards(c.boardId, el.value);
  await run(() => moveCard(c, el.value, (cs.length ? Math.max(...cs.map(x => x.order || 0)) : 0) + 1));
};
CHG.cardAssignee = async el => {
  const c = curCard(), set = new Set(c.assignees || []);
  el.checked ? set.add(el.dataset.id) : set.delete(el.dataset.id);
  const list = [...set];
  if (await run(() => col('cards').doc(c.id).update({ assignees: list }))) {
    if (el.checked) { notify([el.dataset.id], 'assign', `atribuiu a você a tarefa “${c.title}”`, { card: c.id }); logAct(`atribuiu “${c.title}” a ${nameOf(el.dataset.id)}`, { cardId: c.id, boardId: c.boardId, departmentId: cardDept(c) }); }
  }
};
CHG.cardLabel = el => { const c = curCard(), set = new Set(c.labels || []); el.checked ? set.add(el.dataset.id) : set.delete(el.dataset.id); patchCard(c.id, { labels: [...set] }); };
INP.lblName = el => { S.modal.newName = el.value; };
ACT.lblColor = el => { S.modal.newColor = el.dataset.color; renderModal(true); };
ACT.lblCreate = async () => {
  const name = ($('#lbl-name').value || '').trim(); if (!name) return;
  const id = rid('l'), c = curCard();
  S.modal.newName = '';
  if (await run(() => col('labels').doc(id).set({ name, color: S.modal.newColor || PALETTE[0] }))) patchCard(c.id, { labels: [...(c.labels || []), id] });
};
CHG.ckToggle = el => { const c = curCard(); patchCard(c.id, { checklist: (c.checklist || []).map(i => i.id === el.dataset.id ? { ...i, done: el.checked } : i) }); };
ACT.ckAdd = () => { const el = $('#ck-in'), t = el.value.trim(); if (!t) return; const c = curCard(); el.value = ''; patchCard(c.id, { checklist: [...(c.checklist || []), { id: rid('i'), text: t, done: false }] }).then(() => { const n = $('#ck-in'); if (n) n.focus(); }); };
ACT.ckDel = el => { const c = curCard(); patchCard(c.id, { checklist: (c.checklist || []).filter(i => i.id !== el.dataset.id) }); };
CHG.attach = async el => {
  const files = [...el.files]; if (!files.length || !ASSETS) return;
  const c = curCard(); toast('Enviando arquivo…');
  await run(async () => {
    const added = [];
    for (const f of files) { const r = await ASSETS.upload(f); added.push({ id: r.id, name: f.name.slice(0, 120), type: r.contentType || f.type, size: r.sizeBytes || f.size }); }
    await col('cards').doc(c.id).update({ attachments: [...(S.cards[c.id].attachments || []), ...added] });
    logAct(`anexou ${plural(added.length, 'arquivo', 'arquivos')} em “${c.title}”`, { cardId: c.id, boardId: c.boardId, departmentId: cardDept(c) });
  }, 'Anexo adicionado');
};
ACT.attDel = el => { const c = curCard(); patchCard(c.id, { attachments: (c.attachments || []).filter(a => a.id !== el.dataset.id) }); };
INP.cmt = el => {
  const pre = el.value.slice(0, el.selectionStart), m = pre.match(/@([\p{L}\d]*)$/u), pop = $('#mention-pop'); if (!pop) return;
  if (!m) { pop.innerHTML = ''; return; }
  const q = m[1].toLowerCase(), list = membersList().filter(x => x.id !== S.me.id && nameOf(x.id).toLowerCase().includes(q)).slice(0, 5);
  pop.innerHTML = list.length ? `<div class="mention-pop">${list.map(x => `<button type="button" data-act="mention" data-id="${esc(x.id)}">${avatar(x.id, 's')}${esc(nameOf(x.id))}</button>`).join('')}</div>` : '';
};
ACT.mention = el => {
  const ta = $('#cmt-in'), pre = ta.value.slice(0, ta.selectionStart), post = ta.value.slice(ta.selectionStart);
  ta.value = pre.replace(/@([\p{L}\d]*)$/u, '@' + nameOf(el.dataset.id) + ' ') + post; $('#mention-pop').innerHTML = ''; ta.focus();
};
ACT.cmtPost = async () => {
  const ta = $('#cmt-in'), text = ta.value.trim(); if (!text) return;
  const c = curCard(); ta.value = '';
  if (!(await run(() => col('comments').add({ parentType: 'card', parentId: c.id, by: S.me.id, text, at: Date.now() })))) { ta.value = text; return; }
  const ment = mentionIds(text);
  notify(ment, 'mention', `mencionou você em “${c.title}”`, { card: c.id });
  notify([...(c.assignees || []), c.createdBy].filter(i => !ment.includes(i)), 'comment', `comentou em “${c.title}”`, { card: c.id });
  logAct(`comentou em “${c.title}”`, { cardId: c.id, boardId: c.boardId, departmentId: cardDept(c) });
};
ACT.cmtDel = el => run(() => col('comments').doc(el.dataset.id).delete());
ACT.cardDelete = async el => {
  const c = S.cards[el.dataset.id];
  if (!(await ask('Excluir tarefa', `A tarefa “${c.title}” será excluída permanentemente.`, 'Excluir', true))) return;
  await run(async () => { for (const m of commentsOf(c.id)) await col('comments').doc(m.id).delete(); await col('cards').doc(c.id).delete(); }, 'Tarefa excluída');
  logAct(`excluiu a tarefa “${c.title}”`, { boardId: c.boardId, departmentId: cardDept(c) });
};
