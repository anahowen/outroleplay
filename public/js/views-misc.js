'use strict';
/* ============================================================
   DESENVOLVIMENTO, SUGESTÕES, NOTIFICAÇÕES
   ============================================================ */

// ---------- DESENVOLVIMENTO ----------
const canEditDev = r => S.canWrite && (isMgr() || isLeader() || r.assigneeId === S.me.id || r.createdBy === S.me.id);
V.dev = () => {
  const f = S.f.dev;
  let list = Object.values(S.dev);
  const counts = {}; list.forEach(r => { counts[r.type] = (counts[r.type] || 0) + 1; });
  if (f.type) list = list.filter(r => r.type === f.type);
  if (f.status) list = list.filter(r => r.status === f.status);
  if (f.q) list = list.filter(r => (r.title + ' ' + (r.description || '')).toLowerCase().includes(f.q.toLowerCase()));
  list.sort(by(r => (r.status === 'concluido' ? 1 : 0) * 1e13 + (r.due ? parseD(r.due).getTime() : 9e12)));
  const all = Object.values(S.dev), open = all.filter(r => r.status !== 'concluido');
  return `<div class="page"><div class="page-head"><div><h2>Desenvolvimento</h2><p>Sistemas, atualizações, bugs, melhorias, implementações e homologações do servidor.</p></div>
    ${S.canWrite ? `<button class="btn primary" data-act="newDev">${ic('plus', 'sm')} Novo registro</button>` : ''}</div>
  <div class="grid g4" style="margin-bottom:16px">${stat('Registros', all.length, 'no total', '#A1A1AA')}${stat('Em aberto', open.length, 'não concluídos', 'var(--info)')}${stat('Em teste / homolog.', all.filter(r => r.status === 'teste' || r.status === 'homologacao').length, 'aguardando validação', 'var(--warn)')}${stat('Bugs abertos', open.filter(r => r.type === 'bug').length, 'correções pendentes', 'var(--bad)')}</div>
  <div class="toolbar"><div class="tabs"><button class="${!f.type ? 'on' : ''}" data-act="devType" data-v="">Todos</button>${Object.entries(DEV_TYPES).map(([k, v]) => `<button class="${f.type === k ? 'on' : ''}" data-act="devType" data-v="${k}">${v}${counts[k] ? ` · ${counts[k]}` : ''}</button>`).join('')}</div>
    <div class="grow"></div><select data-chg="devF" data-k="status">${optList(DEV_STATUS, f.status, 'Todos os status')}</select>
    <input type="search" placeholder="Buscar…" value="${esc(f.q)}" data-keep="dq" data-live data-inp="devQ" style="width:180px"></div>
  <div class="card">${list.length ? `<div class="scroll-x"><table class="tbl stack"><thead><tr><th>Tipo</th><th>Registro</th><th>Responsável</th><th>Prioridade</th><th>Status</th><th>Prazo</th><th></th></tr></thead><tbody>${list.map(r => {
    const late = r.due && r.status !== 'concluido' && r.due < todayStr(), ed = canEditDev(r);
    return `<tr class="clickable" data-act="editDev" data-id="${esc(r.id)}"><td data-l="Tipo"><span class="pill">${esc(DEV_TYPES[r.type] || r.type)}</span></td>
      <td data-l="Registro" style="max-width:340px"><div class="t" style="font-weight:500">${esc(r.title)}</div>${r.description ? `<div class="s faint" style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.description)}</div>` : ''}</td>
      <td data-l="Responsável">${r.assigneeId ? `<div class="item">${avatar(r.assigneeId, 's')}<span>${esc(firstName(r.assigneeId))}</span></div>` : '<span class="faint">—</span>'}</td>
      <td data-l="Prioridade">${prioPill(r.priority)}</td>
      <td data-l="Status"><select data-chg="devStatus" data-id="${esc(r.id)}" ${ed ? '' : 'disabled'}>${optList(DEV_STATUS, r.status)}</select></td>
      <td data-l="Prazo">${r.due ? `<span class="pill ${late ? 'bad' : r.status === 'concluido' ? 'ok' : ''}">${fmtD(r.due)}${late ? ' · atrasado' : ''}</span>` : '<span class="faint">—</span>'}</td>
      <td>${ic('right', 'sm')}</td></tr>`;
  }).join('')}</tbody></table></div>` : empty('Nenhum registro encontrado', all.length ? 'Ajuste os filtros.' : 'Registre novos sistemas, bugs, melhorias e testes.', S.canWrite && !all.length ? `<button class="btn primary" data-act="newDev">Novo registro</button>` : '')}</div></div>`;
};
ACT.devType = el => { S.f.dev.type = el.dataset.v; render(true); };
CHG.devF = el => { S.f.dev[el.dataset.k] = el.value; render(true); };
INP.devQ = el => { S.f.dev.q = el.value; render(true); };
CHG.devStatus = async el => {
  const r = S.dev[el.dataset.id];
  if (await run(() => col('dev').doc(r.id).update({ status: el.value }))) logAct(`alterou o status de “${r.title}” para ${DEV_STATUS[el.value]}`, {});
};
M.dev = p => {
  const r = p.id ? S.dev[p.id] : null; if (p.id && !r) return null;
  const ed = !r || canEditDev(r), d = ed ? '' : 'disabled';
  return { cls: 'mid', html: `${dlgHead(r ? 'Registro de desenvolvimento' : 'Novo registro')}<div class="dlg-body" data-form>
    <div class="row"><div class="field"><label class="f">Tipo</label><select name="type" ${d}>${optList(DEV_TYPES, r ? r.type : 'sistema')}</select></div>
    <div class="field"><label class="f">Status</label><select name="status" ${d}>${optList(DEV_STATUS, r ? r.status : 'backlog')}</select></div></div>
    <div class="field"><label class="f">Título</label><input type="text" name="title" maxlength="120" value="${esc(r ? r.title : '')}" data-autofocus ${d}></div>
    <div class="field"><label class="f">Descrição</label><textarea name="desc" ${d}>${esc(r ? r.description || '' : '')}</textarea></div>
    <div class="row"><div class="field"><label class="f">Responsável</label><select name="assignee" ${d}>${memberOpts(r && r.assigneeId, 'Sem responsável')}</select></div>
    <div class="field"><label class="f">Prioridade</label><select name="prio" ${d}>${optList(PRIORITIES, r ? r.priority : 'media')}</select></div>
    <div class="field"><label class="f">Prazo</label><input type="date" name="due" value="${esc(r ? r.due || '' : '')}" ${d}></div></div>
    ${r ? `<div class="faint" style="font-size:12px">Criado por ${esc(nameOf(r.createdBy))} ${r.createdAt ? ago(r.createdAt) : ''}</div>` : ''}</div>
    <div class="dlg-foot">${r && (isMgr() || r.createdBy === S.me.id) ? `<button class="btn danger" style="margin-right:auto" data-act="devDelete" data-id="${esc(r.id)}">Excluir</button>` : ''}<button class="btn" data-act="closeModal">${ed ? 'Cancelar' : 'Fechar'}</button>${ed ? `<button class="btn primary" data-act="devSave" data-id="${esc(r ? r.id : '')}">Salvar</button>` : ''}</div>` };
};
ACT.newDev = () => openModal('dev', {});
ACT.editDev = el => { if (el.closest && 0) return; openModal('dev', { id: el.dataset.id }); };
ACT.devSave = async el => {
  const root = $('#modal'), title = val(root, 'title'); if (!title) return toast('Informe o título.', 'bad');
  const id = el.dataset.id, old = id ? S.dev[id] : null;
  const data = { type: val(root, 'type'), status: val(root, 'status'), title, description: val(root, 'desc'), assigneeId: val(root, 'assignee') || null, priority: val(root, 'prio'), due: val(root, 'due') };
  closeModal();
  if (old) { if (await run(() => col('dev').doc(id).update(data), 'Registro atualizado') && data.assigneeId && data.assigneeId !== old.assigneeId) notify([data.assigneeId], 'assign', `atribuiu a você o registro de desenvolvimento “${title}”`, { view: 'dev' }); }
  else { if (await run(() => col('dev').doc(rid('v')).set({ ...data, createdBy: S.me.id, createdAt: Date.now() }), 'Registro criado')) { logAct(`registrou em Desenvolvimento: “${title}”`, {}); notify([data.assigneeId], 'assign', `atribuiu a você o registro de desenvolvimento “${title}”`, { view: 'dev' }); } }
};
ACT.devDelete = async el => { const r = S.dev[el.dataset.id]; if (!(await ask('Excluir registro', `Excluir “${r.title}”?`, 'Excluir', true))) return; run(() => col('dev').doc(r.id).delete(), 'Registro excluído'); };

// ---------- SUGESTÕES ----------
V.suggestions = () => {
  const f = S.f.sug, votes = {}, mine = {};
  Object.values(S.votes).forEach(v => { votes[v.sid] = (votes[v.sid] || 0) + 1; if (v.uid === S.me.id) mine[v.sid] = true; });
  let list = Object.values(S.suggestions); const total = list.length;
  if (f.status) list = list.filter(s => s.status === f.status);
  list.sort(f.sort === 'new' ? by(s => s.createdAt, -1) : by(s => (votes[s.id] || 0) * 1e13 + (s.createdAt || 0), -1));
  return `<div class="page" style="max-width:860px"><div class="page-head"><div><h2>Central de Sugestões</h2><p>Envie ideias e melhorias, vote nas que importam e acompanhe o andamento.</p></div></div>
  ${S.canWrite ? `<div class="card panel" style="margin-bottom:16px"><h3>${ic('suggestions', 'sm')} Nova sugestão</h3>
    <div class="field"><input type="text" id="sg-title" maxlength="120" placeholder="Título da sugestão"></div>
    <div class="field"><textarea id="sg-desc" maxlength="1500" placeholder="Descreva a ideia: qual problema resolve e como poderia funcionar?"></textarea></div>
    <button class="btn primary" data-act="sugSend">Enviar sugestão</button></div>` : ''}
  <div class="toolbar"><div class="tabs"><button class="${!f.status ? 'on' : ''}" data-act="sugStatus" data-v="">Todas · ${total}</button>${Object.entries(SUG_STATUS).map(([k, v]) => `<button class="${f.status === k ? 'on' : ''}" data-act="sugStatus" data-v="${k}">${v}</button>`).join('')}</div>
    <div class="grow"></div><select data-chg="sugSort"><option value="votes" ${f.sort === 'votes' ? 'selected' : ''}>Mais votadas</option><option value="new" ${f.sort === 'new' ? 'selected' : ''}>Mais recentes</option></select></div>
  ${list.length ? `<div style="display:grid;gap:12px">${list.map(s => {
    const cm = Object.values(S.comments).filter(c => c.parentType === 'suggestion' && c.parentId === s.id).sort(by(c => c.at)), open = S.sugOpen[s.id];
    return `<div class="card sug"><button class="vote ${mine[s.id] ? 'on' : ''}" data-act="sugVote" data-id="${esc(s.id)}" aria-label="Votar" ${S.canWrite ? '' : 'disabled'}>${ic('up', 'sm')}<b>${votes[s.id] || 0}</b></button>
    <div class="body"><div class="item" style="align-items:flex-start;gap:10px"><h4 class="grow">${esc(s.title)}</h4><span class="pill ${SUG_PILL[s.status] || ''}">${esc(SUG_STATUS[s.status] || s.status)}</span></div>
      ${s.description ? `<div class="desc">${esc(s.description)}</div>` : ''}
      <div class="foot">${avatar(s.authorId, 's')}<span>${esc(nameOf(s.authorId))}</span><span>·</span><span>${ago(s.createdAt)}</span><button class="faint" data-act="sugToggle" data-id="${esc(s.id)}">${ic('comment', 'sm')} ${plural(cm.length, 'comentário', 'comentários')}</button>
        ${s.authorId === S.me.id || canModerate() ? `<button class="faint" data-act="sugDelete" data-id="${esc(s.id)}">excluir</button>` : ''}</div>
      ${canModerate() ? `<div class="acts">${s.status !== 'aprovada' ? `<button class="btn sm" data-act="sugSet" data-v="aprovada" data-id="${esc(s.id)}">${ic('check', 'sm')} Aprovar</button>` : ''}${s.status !== 'rejeitada' ? `<button class="btn sm danger" data-act="sugSet" data-v="rejeitada" data-id="${esc(s.id)}">${ic('x', 'sm')} Rejeitar</button>` : ''}${s.status !== 'desenvolvimento' ? `<button class="btn sm" data-act="sugDev" data-id="${esc(s.id)}">${ic('arrow', 'sm')} Encaminhar para desenvolvimento</button>` : ''}${s.status !== 'pendente' ? `<button class="btn sm ghost" data-act="sugSet" data-v="pendente" data-id="${esc(s.id)}">Voltar para pendente</button>` : ''}</div>` : ''}
      ${open ? `<div class="cmts">${cm.map(c => `<div class="cmt">${avatar(c.by, 's')}<div class="bub"><div class="h"><b>${esc(nameOf(c.by))}</b>${ago(c.at)}${c.by === S.me.id || isMgr() ? ` · <button class="faint" style="font-size:12px" data-act="cmtDel" data-id="${esc(c.id)}">excluir</button>` : ''}</div><div class="tx">${renderText(c.text)}</div></div></div>`).join('')}
        ${S.canWrite ? `<div class="row" style="gap:8px"><input type="text" id="sc-${esc(s.id)}" maxlength="500" placeholder="Escreva um comentário…" data-enter="sugComment" data-id="${esc(s.id)}"><button class="btn sm" style="flex:none" data-act="sugComment" data-id="${esc(s.id)}">Enviar</button></div>` : ''}</div>` : ''}
    </div></div>`;
  }).join('')}</div>` : empty('Nenhuma sugestão encontrada', total ? 'Ajuste o filtro.' : 'Seja o primeiro a enviar uma ideia.')}</div>`;
};
ACT.sugStatus = el => { S.f.sug.status = el.dataset.v; render(true); };
CHG.sugSort = el => { S.f.sug.sort = el.value; render(true); };
ACT.sugToggle = el => { S.sugOpen[el.dataset.id] = !S.sugOpen[el.dataset.id]; render(true); };
ACT.sugSend = async () => {
  const t = $('#sg-title').value.trim(), d = $('#sg-desc').value.trim(); if (!t) return toast('Informe um título.', 'bad');
  if (await run(() => col('suggestions').doc(rid('s')).set({ title: t, description: d, authorId: S.me.id, status: 'pendente', createdAt: Date.now() }), 'Sugestão enviada')) { $('#sg-title').value = ''; $('#sg-desc').value = ''; logAct(`enviou a sugestão “${t}”`, {}); }
};
ACT.sugVote = el => { const sid = el.dataset.id, ref = col('votes').doc(sid + '_' + S.me.id); run(() => S.votes[sid + '_' + S.me.id] ? ref.delete() : ref.set({ sid, uid: S.me.id, at: Date.now() })); };
ACT.sugSet = async el => {
  const s = S.suggestions[el.dataset.id], v = el.dataset.v;
  if (await run(() => col('suggestions').doc(s.id).update({ status: v, decidedBy: S.me.id }), 'Status atualizado')) {
    if (v === 'aprovada') notify([s.authorId], 'sug', `aprovou a sua sugestão “${s.title}”`, { view: 'suggestions' });
    if (v === 'rejeitada') notify([s.authorId], 'sug', `rejeitou a sua sugestão “${s.title}”`, { view: 'suggestions' });
    logAct(`marcou a sugestão “${s.title}” como ${SUG_STATUS[v].toLowerCase()}`, {});
  }
};
ACT.sugDev = async el => {
  const s = S.suggestions[el.dataset.id];
  if (await run(async () => {
    const id = rid('v');
    await col('dev').doc(id).set({ type: 'melhoria', status: 'backlog', title: s.title, description: s.description || '', assigneeId: null, priority: 'media', due: '', createdBy: S.me.id, createdAt: Date.now(), fromSuggestion: s.id });
    await col('suggestions').doc(s.id).update({ status: 'desenvolvimento', decidedBy: S.me.id, devId: id });
  }, 'Encaminhada para Desenvolvimento')) { notify([s.authorId], 'sug', `encaminhou a sua sugestão “${s.title}” para desenvolvimento`, { view: 'suggestions' }); logAct(`encaminhou a sugestão “${s.title}” para desenvolvimento`, {}); }
};
ACT.sugComment = async el => {
  const id = el.dataset.id, inp = $('#sc-' + id), text = inp.value.trim(); if (!text) return; inp.value = '';
  const s = S.suggestions[id];
  if (await run(() => col('comments').add({ parentType: 'suggestion', parentId: id, by: S.me.id, text, at: Date.now() }))) { notify([s.authorId], 'comment', `comentou na sua sugestão “${s.title}”`, { view: 'suggestions' }); notify(mentionIds(text), 'mention', `mencionou você em uma sugestão`, { view: 'suggestions' }); }
};
ACT.sugDelete = async el => { const s = S.suggestions[el.dataset.id]; if (!(await ask('Excluir sugestão', `Excluir “${s.title}”?`, 'Excluir', true))) return; run(async () => { for (const c of Object.values(S.comments).filter(x => x.parentId === s.id)) await col('comments').doc(c.id).delete(); for (const v of Object.values(S.votes).filter(x => x.sid === s.id)) await col('votes').doc(v.id).delete(); await col('suggestions').doc(s.id).delete(); }); };

// ---------- NOTIFICAÇÕES ----------
const NOTIF_ICON = { assign: 'user', comment: 'comment', mention: 'at', due: 'clock', sug: 'suggestions' };
function notifPanel() {
  const list = allNotifs().slice(0, 40), un = list.some(n => !n.read && !n.virtual);
  return `<div class="notif-panel" data-menu><div class="hd"><span>Notificações</span>${un ? `<button class="btn ghost sm" data-act="notifAll">Marcar como lidas</button>` : ''}</div>
  <div class="bd">${list.length ? list.map(n => `<div class="notif ${n.read ? '' : 'unread'}" data-act="notifOpen" data-id="${esc(n.id)}"><span class="ic">${ic(NOTIF_ICON[n.type] || 'bell', 'sm')}</span><div>${n.by ? `<b>${esc(nameOf(n.by))}</b> ` : ''}${esc(n.text)}<small>${n.virtual ? 'Prazo' : ago(n.at)}</small></div></div>`).join('') : empty('Tudo em dia', 'Você não tem notificações.')}</div></div>`;
}
ACT.notifToggle = () => { S.notifOpen = !S.notifOpen; render(true); };
ACT.notifAll = () => Object.values(S.notifications).filter(n => !n.read).forEach(n => col('notifications').doc(n.id).update({ read: true }).catch(() => {}));
ACT.notifOpen = el => {
  const n = allNotifs().find(x => x.id === el.dataset.id); if (!n) return;
  if (!n.virtual && !n.read) col('notifications').doc(n.id).update({ read: true }).catch(() => {});
  S.notifOpen = false;
  const l = n.link || {};
  if (l.card && S.cards[l.card]) { render(true); openModal('card', { id: l.card }); }
  else if (l.view) location.hash = l.view; else render(true);
};
