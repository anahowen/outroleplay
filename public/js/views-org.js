'use strict';
/* ============================================================
   DEPARTAMENTOS, EQUIPE, CONFIGURAÇÕES
   ============================================================ */
const roleLabel = id => ROLES[roleOf(id)];
const rolePill = id => { const r = roleOf(id); return `<span class="pill ${r === 'admin' ? 'warn' : r === 'manager' ? 'info' : 'ok'}">${esc(roleLabel(id))}</span>`; };
const deptMembers = id => membersList().filter(m => inDept(m, id));
function deptStats(id) {
  const cs = visibleCards().filter(c => cardDept(c) === id);
  const done = cs.filter(c => kindOf(c) === 'done');
  const t = done.filter(c => c.createdAt && c.completedAt).map(c => c.completedAt - c.createdAt);
  return { total: cs.length, done: done.length, late: cs.filter(isLate).length, open: cs.length - done.length, avg: t.length ? sum(t) / t.length : 0, pct: cs.length ? Math.round(done.length / cs.length * 100) : 0 };
}

// ---------- DEPARTAMENTOS ----------
V.departments = () => {
  const list = deptList();
  return `<div class="page"><div class="page-head"><div><h2>Departamentos</h2><p>Organize a equipe, defina líderes e acompanhe cada área.</p></div>
    ${isMgr() ? `<button class="btn primary" data-act="newDept">${ic('plus', 'sm')} Novo departamento</button>` : ''}</div>
  ${list.length ? `<div class="grid g3">${list.map(d => {
    const st = deptStats(d.id), mem = deptMembers(d.id).length;
    return `<div class="card dept-tile" data-act="goDept" data-id="${esc(d.id)}"><div class="strip" style="background:${esc(d.color || '#8A8F98')}"></div>
      <h4>${esc(d.name)}</h4><p>${esc(d.description || 'Sem descrição.')}</p>
      <div class="item" style="margin-bottom:14px">${d.leaderId ? `${avatar(d.leaderId, 's')}<div class="grow"><div class="t" style="font-size:13px">${esc(nameOf(d.leaderId))}</div><div class="s">Coordenador</div></div>` : `<div class="s">Sem coordenador definido</div>`}</div>
      <div class="bar" style="margin-bottom:8px"><i style="width:${st.pct}%"></i></div>
      <div class="item s" style="justify-content:space-between"><span>${plural(mem, 'integrante', 'integrantes')}</span><span>${st.done}/${st.total} tarefas</span>${st.late ? `<span class="pill bad">${st.late} atrasada${st.late > 1 ? 's' : ''}</span>` : ''}</div></div>`;
  }).join('')}</div>` : empty('Nenhum departamento ainda', isMgr() ? 'Crie departamentos para organizar a equipe do servidor.' : 'Peça à Diretoria para criar os departamentos.',
    isAdm() ? `<button class="btn primary" data-act="seedStructure">Criar estrutura sugerida</button> <button class="btn" data-act="newDept">Novo departamento</button>` : '')}</div>`;
};
ACT.goDept = el => { location.hash = 'department-' + el.dataset.id; };

V.department = () => {
  const d = S.departments[S.param];
  if (!d) return `<div class="page">${empty('Departamento não encontrado', '', `<a class="btn" href="#departments">Voltar</a>`)}</div>`;
  const st = deptStats(d.id), mem = deptMembers(d.id), boards = Object.values(S.boards).filter(b => b.departmentId === d.id && canSeeBoard(b)), manage = canManageDept(d.id);
  const acts = S.activity.filter(a => a.departmentId === d.id).slice(0, 14);
  const outside = membersList().filter(m => !inDept(m, d.id));
  return `<div class="page"><a class="back" href="#departments">${ic('left', 'sm')} Departamentos</a>
  <div class="page-head"><div class="item"><span class="dotc" style="background:${esc(d.color)};width:12px;height:12px"></span><div><h2>${esc(d.name)}</h2><p>${esc(d.description || 'Sem descrição.')}</p></div></div>
    <div class="item">${manage ? `<button class="btn" data-act="editDept" data-id="${esc(d.id)}">${ic('edit', 'sm')} Editar</button>` : ''}${isMgr() ? `<button class="btn danger" data-act="delDept" data-id="${esc(d.id)}">${ic('trash', 'sm')} Excluir</button>` : ''}</div></div>
  <div class="grid g4" style="margin-bottom:16px">${stat('Tarefas', st.total, `${st.open} em aberto`, d.color)}${stat('Concluídas', st.done, st.pct + '% do total', 'var(--ok)')}${stat('Atrasadas', st.late, st.late ? 'precisam de atenção' : 'tudo em dia', 'var(--bad)')}${stat('Tempo médio', dur(st.avg), 'de conclusão', 'var(--info)')}</div>
  <div class="grid g-main">
    <div style="display:grid;gap:16px;align-content:start">
      <div class="card panel"><h3>${ic('team', 'sm')} Integrantes<span class="sub">${mem.length}</span></h3>
        ${d.leaderId ? `<div class="item" style="padding-bottom:12px;border-bottom:1px solid var(--line);margin-bottom:4px">${avatar(d.leaderId, 'l')}<div class="grow"><div class="t">${esc(nameOf(d.leaderId))}</div><div class="s">Coordenador do departamento</div></div><span class="pill info">Coordenador</span></div>` : ''}
        ${mem.length ? `<div class="list">${mem.map(m => `<div class="item">${avatar(m.id)}<div class="grow"><div class="t">${esc(nameOf(m.id))}</div><div class="s">${esc(m.cargo || 'Sem cargo definido')}</div></div>${rolePill(m.id)}${manage && (m.departmentId === d.id || isAdm()) ? `<button class="icon-btn" data-act="deptRemove" data-id="${esc(m.id)}" title="Remover do departamento">${ic('x', 'sm')}</button>` : ''}</div>`).join('')}</div>` : `<div class="faint" style="padding:12px 0">Nenhum integrante neste departamento.</div>`}
        ${manage && outside.length ? `<div class="row" style="margin-top:12px"><select id="dept-add">${memberOpts('', 'Adicionar integrante…').replace('<option value="">', '<option value="">')}</select><button class="btn" style="flex:none" data-act="deptAdd" data-id="${esc(d.id)}">Adicionar</button></div>` : ''}</div>
      <div class="card panel"><h3>${ic('clock', 'sm')} Histórico de atividades</h3>
        ${acts.length ? `<div class="list">${acts.map(a => `<div class="item ${a.cardId && S.cards[a.cardId] ? 'clickable' : ''}" ${a.cardId && S.cards[a.cardId] ? `data-act="openCard" data-id="${esc(a.cardId)}"` : ''} style="align-items:flex-start">${avatar(a.by, 's')}<div class="grow" style="white-space:normal"><b style="font-weight:600">${esc(nameOf(a.by))}</b> <span class="muted">${esc(a.text)}</span><div class="s">${ago(a.at)}</div></div></div>`).join('')}</div>` : empty('Sem atividades', 'As ações deste departamento aparecem aqui.')}</div>
    </div>
    <div class="card panel" style="align-self:start"><h3>${ic('boards', 'sm')} Quadros do departamento</h3>
      ${boards.length ? `<div class="list">${boards.map(b => { const n = cardsOfBoard(b.id); return `<div class="item clickable" data-act="goBoard" data-id="${esc(b.id)}" style="padding-inline:6px;margin-inline:-6px"><div class="grow"><div class="t">${esc(b.name)}</div><div class="s">${plural(n.length, 'cartão', 'cartões')}</div></div>${ic('right', 'sm')}</div>`; }).join('')}</div>` : `<div class="faint">Nenhum quadro.</div>`}
      ${manage ? `<button class="btn sm" style="margin-top:12px" data-act="newBoardDept" data-id="${esc(d.id)}">${ic('plus', 'sm')} Novo quadro</button>` : ''}</div>
  </div></div>`;
};
ACT.newBoardDept = el => openModal('board', { dept: el.dataset.id });
ACT.deptAdd = el => { const id = $('#dept-add').value; if (id) run(() => col('members').doc(id).update({ departmentId: el.dataset.id }), 'Integrante adicionado'); };
ACT.deptRemove = el => { const m = S.members[el.dataset.id], did = S.param; const extra = (m.deptIds || []); if (did && m.departmentId !== did && extra.includes(did)) return run(() => col('members').doc(m.id).update({ deptIds: extra.filter(x => x !== did) })); run(() => col('members').doc(m.id).update({ departmentId: null })); };

M.dept = p => {
  const d = p.id ? S.departments[p.id] : null, colr = S.modal.color || (d && d.color) || PALETTE[0];
  return { cls: '', html: `${dlgHead(d ? 'Editar departamento' : 'Novo departamento')}<div class="dlg-body" data-form>
    <div class="field"><label class="f">Nome</label><input type="text" name="name" maxlength="50" value="${esc(d ? d.name : '')}" data-autofocus></div>
    <div class="field"><label class="f">Descrição</label><textarea name="desc" maxlength="300" style="min-height:70px">${esc(d ? d.description || '' : '')}</textarea></div>
    <div class="field"><label class="f">Coordenador responsável</label><select name="leader">${memberOpts(d && d.leaderId, 'Sem coordenador')}</select></div>
    <div class="field"><label class="f">Cor</label>${swatches(colr, 'deptColor')}</div></div>
    <div class="dlg-foot"><button class="btn" data-act="closeModal">Cancelar</button><button class="btn primary" data-act="deptSave" data-id="${esc(d ? d.id : '')}">Salvar</button></div>` };
};
ACT.newDept = () => openModal('dept', {});
ACT.editDept = el => openModal('dept', { id: el.dataset.id });
ACT.deptColor = el => { S.modal.color = el.dataset.color; const root = $('#modal'); const keep = { name: val(root, 'name'), desc: val(root, 'desc'), leader: val(root, 'leader') }; $$('.swatch', root).forEach(s => s.classList.toggle('on', s.dataset.color === el.dataset.color)); S.modal.keep = keep; };
ACT.deptSave = async el => {
  const root = $('#modal'), name = val(root, 'name'); if (!name) return toast('Informe o nome do departamento.', 'bad');
  const id = el.dataset.id, existing = id ? S.departments[id] : null;
  const data = { name, description: val(root, 'desc'), leaderId: val(root, 'leader') || null, color: S.modal.color || (existing && existing.color) || PALETTE[0] };
  closeModal();
  if (id) await run(() => col('departments').doc(id).update(data), 'Departamento atualizado');
  else {
    const nid = rid('d');
    if (await run(async () => {
      await col('departments').doc(nid).set({ ...data, createdAt: Date.now() });
      await col('boards').doc(rid('b')).set({ name: `Quadro — ${name}`, departmentId: nid, columns: DEFAULT_COLS(), createdAt: Date.now(), createdBy: S.me.id });
      if (data.leaderId) await col('members').doc(data.leaderId).update({ departmentId: nid });
    }, 'Departamento criado')) { logAct(`criou o departamento ${name}`, { departmentId: nid }); location.hash = 'department-' + nid; }
  }
};
ACT.delDept = async el => {
  const d = S.departments[el.dataset.id];
  if (!(await ask('Excluir departamento', `“${d.name}” será excluído. Os quadros e tarefas continuam existindo como “Geral” e os integrantes ficam sem departamento.`, 'Excluir', true))) return;
  await run(async () => {
    for (const b of Object.values(S.boards).filter(x => x.departmentId === d.id)) await col('boards').doc(b.id).update({ departmentId: null });
    for (const c of Object.values(S.cards).filter(x => x.departmentId === d.id)) await col('cards').doc(c.id).update({ departmentId: null });
    for (const m of Object.values(S.members).filter(x => x.departmentId === d.id)) await col('members').doc(m.id).update({ departmentId: null });
    await col('departments').doc(d.id).delete();
  }, 'Departamento excluído');
  location.hash = 'departments';
};
// o modal de quadro aceita dept pré-selecionado
const _mBoard = M.board;
M.board = p => { const r = _mBoard(p); if (p.dept && !p.id) r.html = r.html.replace(`value="${esc(p.dept)}"`, `value="${esc(p.dept)}" selected`); return r; };

// ---------- EQUIPE ----------
V.team = () => {
  const f = S.f.team; let list = membersList(); if (f.dept) list = list.filter(m => inDept(m, f.dept));
  const hint = '';
  return `<div class="page"><div class="page-head"><div><h2>Equipe</h2><p>${plural(membersList().length, 'integrante', 'integrantes')} · clique em um perfil para ver o histórico.</p></div>${isAdm() ? `<button class="btn primary" data-act="newAccount">${ic('plus', 'sm')} Novo integrante</button>` : ''}</div>
  ${hint}<div class="toolbar"><select data-chg="teamF">${deptOpts(f.dept, 'Todos os departamentos')}</select></div>
  ${list.length ? `<div class="grid g4">${list.map(m => {
    const cs = visibleCards().filter(c => (c.assignees || []).includes(m.id)), open = cs.filter(c => kindOf(c) !== 'done').length;
    return `<div class="card person" data-act="openMember" data-id="${esc(m.id)}"><div class="top">${avatar(m.id, 'l')}<div style="min-width:0"><div class="nm" style="overflow:hidden;text-overflow:ellipsis">${esc(nameOf(m.id))}${m.id === S.me.id ? ' <span class="faint">(você)</span>' : ''}</div><div class="muted" style="font-size:12px">${esc(m.cargo || 'Sem cargo definido')}</div></div></div>
      <div class="item" style="flex-wrap:wrap;gap:6px">${rolePill(m.id)}${m.departmentId && S.departments[m.departmentId] ? `<span class="pill" style="gap:6px"><i class="dotc" style="background:${esc(deptColor(m.departmentId))}"></i>${esc(deptName(m.departmentId))}</span>` : (m.role === 'manager' && (m.deptIds || []).some(x => S.departments[x]) ? '' : '<span class="pill">Sem departamento</span>')}${m.role === 'manager' ? (m.deptIds || []).filter(x => S.departments[x] && x !== m.departmentId).map(x => `<span class="pill" style="gap:6px"><i class="dotc" style="background:${esc(deptColor(x))}"></i>${esc(deptName(x))}</span>`).join('') : ''}</div>
      <div class="s faint" style="font-size:12px">${open} em aberto · ${cs.length - open} concluídas</div></div>`;
  }).join('')}</div>` : empty('Nenhum integrante encontrado', 'Convide a equipe compartilhando o link da plataforma.')}</div>`;
};
CHG.teamF = el => { S.f.team.dept = el.value; render(true); };
ACT.openMember = el => openModal('member', { id: el.dataset.id });
M.member = p => {
  const m = S.members[p.id]; if (!m) return null;
  const self = m.id === S.me.id, canProfile = self || isAdm(), canDept = isAdm() || (isCoord() && !self && roleOf(m.id) !== 'admin' && (!m.departmentId || managedDepts().includes(m.departmentId)));
  const cs = visibleCards().filter(c => (c.assignees || []).includes(m.id)), done = cs.filter(c => kindOf(c) === 'done').length, late = cs.filter(isLate).length;
  const acts = S.activity.filter(a => a.by === m.id).slice(0, 15);
  const canRole = isAdm() && !self, canReset = !self && isAdm();
  return { cls: 'mid', live: true, html: `${dlgHead('Perfil')}<div class="dlg-body">
    <div class="item" style="margin-bottom:18px">${avatar(m.id, 'xl')}<div class="grow"><h3 style="font-size:18px">${esc(nameOf(m.id))}</h3><div class="muted">${esc(m.cargo || 'Sem cargo definido')}</div><div style="margin-top:6px">${rolePill(m.id)}</div></div></div>
    <div class="grid g3" style="margin-bottom:18px">${stat('Atribuídas', cs.length, 'total', 'var(--info)')}${stat('Concluídas', done, 'entregues', 'var(--ok)')}${stat('Atrasadas', late, 'em aberto', 'var(--bad)')}</div>
    <div class="row"><div class="field"><label class="f">Nome</label><input type="text" maxlength="60" value="${esc(m.name || '')}" data-chg="memName" data-id="${esc(m.id)}" ${canProfile ? '' : 'disabled'}></div>
    <div class="field"><label class="f">Usuário</label><input type="text" value="${esc(m.username || '')}" disabled></div></div>
    <div class="row"><div class="field"><label class="f">Cargo</label><input type="text" maxlength="60" value="${esc(m.cargo || '')}" data-chg="memCargo" data-id="${esc(m.id)}" ${canProfile ? '' : 'disabled'} placeholder="Ex.: Desenvolvedor Lua"></div>
    <div class="field"><label class="f">Departamento</label><select data-chg="memDept" data-id="${esc(m.id)}" ${canDept ? '' : 'disabled'}>${deptOpts(m.departmentId, 'Sem departamento')}</select></div></div>
    ${isAdm() && m.role === 'manager' ? `<div class="field"><label class="f">Departamentos adicionais (Coordenador)</label><div class="item" style="flex-wrap:wrap;gap:6px 14px">${deptList().filter(d => d.id !== m.departmentId).map(d => `<label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-chg="memExtra" data-id="${esc(m.id)}" data-dept="${esc(d.id)}" ${(m.deptIds || []).includes(d.id) ? 'checked' : ''}>${esc(d.name)}</label>`).join('') || '<span class="faint">Nenhum outro departamento.</span>'}</div></div>` : ''}
    ${canRole ? `<div class="field"><label class="f">Nível de acesso</label><select data-chg="memRole" data-id="${esc(m.id)}">${optList(ROLES, roleOf(m.id))}</select></div>` : ''}
    <div class="sec"><h4>Histórico de atividades</h4>${acts.length ? `<div class="list">${acts.map(a => `<div class="item"><div class="grow" style="white-space:normal"><span class="muted">${esc(a.text)}</span></div><span class="s">${ago(a.at)}</span></div>`).join('')}</div>` : `<div class="faint">Nenhuma atividade registrada.</div>`}</div></div>
    ${isAdm() && !self ? `<div class="dlg-foot"><button class="btn danger" style="margin-right:auto" data-act="memRemove" data-id="${esc(m.id)}">Remover da equipe</button>${canReset ? `<button class="btn" data-act="pwReset" data-id="${esc(m.id)}">Redefinir senha</button>` : ''}<button class="btn" data-act="closeModal">Fechar</button></div>` : ''}` };
};
CHG.memCargo = el => run(() => col('members').doc(el.dataset.id).update({ cargo: el.value.trim() }), 'Cargo atualizado');
CHG.memDept = el => run(() => col('members').doc(el.dataset.id).update({ departmentId: el.value || null }), 'Departamento atualizado');
CHG.memExtra = el => { const m = S.members[el.dataset.id]; const cur = new Set(m.deptIds || []); el.checked ? cur.add(el.dataset.dept) : cur.delete(el.dataset.dept); run(() => col('members').doc(m.id).update({ deptIds: [...cur] }), 'Departamentos atualizados'); };
CHG.memRole = el => run(() => col('members').doc(el.dataset.id).update({ role: el.value }), 'Nível de acesso atualizado');
CHG.memName = el => { const v = el.value.trim(); if (!v) { el.value = nameOf(el.dataset.id); return; } run(() => col('members').doc(el.dataset.id).update({ name: v }), 'Nome atualizado'); };
ACT.memRemove = async el => { const m = S.members[el.dataset.id]; if (!(await ask('Remover da equipe', `${nameOf(m.id)} deixará de aparecer na equipe e nas listas de responsáveis. As tarefas permanecem. O acesso (login) da pessoa será excluído.`, 'Remover', true))) return; await run(async () => { await API.del('/api/users/' + m.id); await DB.sync(true); }, 'Integrante removido'); };

// ---------- CONFIGURAÇÕES ----------
V.settings = () => {
  const me = S.members[S.me.id] || {}, canLbl = isMgr();
  const nm = S.settings.name || '';
  return `<div class="page" style="max-width:860px"><div class="page-head"><div><h2>Configurações</h2><p>Perfil, aparência e preferências da plataforma.</p></div></div>
  <div class="card panel" style="margin-bottom:16px"><h3>${ic('user', 'sm')} Meu perfil</h3>
    <div class="item" style="margin-bottom:16px">${avatar(S.me.id, 'xl')}<div class="grow"><div style="font-size:16px;font-weight:600">${esc(nameOf(S.me.id))}</div><div class="s">@${esc(me.username || '')} · ${rolePill(S.me.id)}</div></div>
      ${ASSETS ? `<label class="btn sm" style="cursor:pointer">Trocar foto<input type="file" accept="image/*" hidden data-chg="myPhoto"></label>` : ''}${me.photo ? `<button class="btn ghost sm" data-act="rmPhoto">Remover foto</button>` : ''}</div>
    <div class="row"><div class="field"><label class="f">Nome</label><input type="text" maxlength="60" value="${esc(me.name || '')}" data-chg="memName" data-id="${esc(S.me.id)}"></div>
    <div class="field"><label class="f">Cargo</label><input type="text" maxlength="60" value="${esc(me.cargo || '')}" data-chg="memCargo" data-id="${esc(S.me.id)}" placeholder="Ex.: Desenvolvedor Lua"></div></div>
    <div class="field"><label class="f">Departamento</label><select data-chg="memDept" data-id="${esc(S.me.id)}" ${isMgr() ? '' : 'disabled'}>${deptOpts(me.departmentId, 'Sem departamento')}</select></div>
    <div class="item" style="gap:8px"><button class="btn" data-act="pwSelf">Alterar senha</button><button class="btn ghost" data-act="logout">Sair da conta</button></div></div>
  <div class="card panel" style="margin-bottom:16px"><h3>${ic('sun', 'sm')} Aparência</h3>
    <div class="tabs" style="display:inline-flex"><button class="${S.theme === 'dark' ? 'on' : ''}" data-act="setTheme" data-v="dark">Escuro</button><button class="${S.theme === 'light' ? 'on' : ''}" data-act="setTheme" data-v="light">Claro (grafite suave)</button></div>
    <p class="faint" style="margin-top:8px;font-size:12px">A preferência fica salva neste navegador.</p></div>
  ${isAdm() ? `<div class="card panel" style="margin-bottom:16px"><h3>${ic('settings', 'sm')} Plataforma</h3><div class="field"><label class="f">Nome do servidor / projeto</label><input type="text" maxlength="40" value="${esc(nm)}" placeholder="Ex.: Los Santos RP" data-chg="srvName"></div>
    ${!deptList().length ? `<button class="btn" data-act="seedStructure">Criar estrutura sugerida (departamentos, quadros e etiquetas)</button>` : ''}</div>` : ''}
  <div class="card panel" style="margin-bottom:16px"><h3>${ic('tag', 'sm')} Etiquetas</h3>
    <div class="item" style="flex-wrap:wrap;gap:8px;margin-bottom:${canLbl ? 14 : 0}px">${Object.values(S.labels).map(l => `<span class="pill" style="padding:3px 4px 3px 4px;gap:6px">${labelChip(l)}${canLbl ? `<button class="icon-btn" style="width:22px;height:22px" data-act="lblRename" data-id="${esc(l.id)}" aria-label="Renomear">${ic('edit', 'sm')}</button><button class="icon-btn" style="width:22px;height:22px" data-act="lblDelete" data-id="${esc(l.id)}" aria-label="Excluir">${ic('x', 'sm')}</button>` : ''}</span>`).join('') || '<span class="faint">Nenhuma etiqueta criada.</span>'}</div>
    ${canLbl ? `<div class="row" style="align-items:center"><input type="text" id="set-lbl" maxlength="24" placeholder="Nova etiqueta" data-enter="lblAddSet"><div style="flex:none">${swatches(S.f.lblColor || PALETTE[0], 'lblColorSet')}</div><button class="btn" style="flex:none" data-act="lblAddSet">Criar</button></div>` : ''}</div>
  <div class="card panel"><h3>${ic('team', 'sm')} Níveis de acesso</h3><div class="scroll-x"><table class="tbl"><thead><tr><th>Nível</th><th>O que pode fazer</th></tr></thead><tbody>
    <tr><td>${ROLES.admin}</td><td class="muted">Acesso completo: departamentos, quadros, contas, cargos, etiquetas e configurações. Aprova, rejeita e encaminha sugestões para desenvolvimento.</td></tr>
    <tr><td>${ROLES.manager}</td><td class="muted">Gerencia o próprio departamento: integrantes, quadros e tarefas do departamento. Pode votar e comentar nas sugestões.</td></tr>
    <tr><td>${ROLES.leader}</td><td class="muted">Vê os quadros do seu departamento e gerais; atualiza tarefas atribuídas a si ou criadas por si; comenta e vota.</td></tr></tbody></table></div></div></div>`;
};
ACT.setTheme = el => { applyTheme(el.dataset.v); render(true); };
CHG.srvName = el => run(() => col('settings').doc('app').set({ name: el.value.trim() }), 'Nome atualizado');
ACT.lblColorSet = el => { S.f.lblColor = el.dataset.color; $$('#view .swatch').forEach(s => s.classList.toggle('on', s.dataset.color === el.dataset.color)); };
ACT.lblAddSet = async () => { const i = $('#set-lbl'), n = i.value.trim(); if (!n) return; i.value = ''; await run(() => col('labels').doc(rid('l')).set({ name: n, color: S.f.lblColor || PALETTE[0] })); };
ACT.lblRename = el => { const l = S.labels[el.dataset.id]; openModal('prompt', { title: 'Renomear etiqueta', label: 'Nome', value: l.name, ok: v => run(() => col('labels').doc(l.id).update({ name: v })) }); };
ACT.lblDelete = async el => {
  const l = S.labels[el.dataset.id]; if (!(await ask('Excluir etiqueta', `A etiqueta “${l.name}” será removida de todos os cartões.`, 'Excluir', true))) return;
  await run(async () => { for (const c of Object.values(S.cards).filter(x => (x.labels || []).includes(l.id))) await col('cards').doc(c.id).update({ labels: c.labels.filter(x => x !== l.id) }); await col('labels').doc(l.id).delete(); });
};

// ---------- estrutura sugerida ----------
ACT.seedStructure = async () => {
  if (!(await ask('Criar estrutura sugerida', 'Serão criados 6 departamentos típicos de um servidor de GTA RP (cada um com seu quadro), um quadro Geral e algumas etiquetas. Você pode editar ou excluir tudo depois.', 'Criar estrutura'))) return;
  const D = [
    ['Desenvolvimento', 'Scripts, sistemas, correções de bugs e performance do servidor.'],
    ['Administração / Staff', 'Moderação, suporte aos jogadores, regras e punições.'],
    ['Roleplay & Facções', 'Gestão de facções, empresas, lore e narrativa do servidor.'],
    ['Mapping & Design', 'Mapas, interiores, veículos e identidade visual.'],
    ['Economia & Balanceamento', 'Preços, empregos, itens e equilíbrio da economia.'],
    ['Comunidade & Mídia', 'Discord, redes sociais, eventos e comunicação.'],
  ];
  await run(async () => {
    for (let i = 0; i < D.length; i++) {
      const id = rid('d'); await col('departments').doc(id).set({ name: D[i][0], description: D[i][1], color: PALETTE[i % PALETTE.length], leaderId: null, createdAt: Date.now() });
      await col('boards').doc(rid('b')).set({ name: `Quadro — ${D[i][0]}`, departmentId: id, columns: DEFAULT_COLS(), createdAt: Date.now(), createdBy: S.me.id });
    }
    await col('boards').doc(rid('b')).set({ name: 'Quadro Geral', departmentId: null, columns: DEFAULT_COLS(), createdAt: Date.now(), createdBy: S.me.id });
    if (!Object.keys(S.labels).length) {
      const L = [['Bug', 3], ['Funcionalidade', 0], ['Urgente', 3], ['Mapping', 4], ['Evento', 2], ['Documentação', 1]];
      for (const [n, ci] of L) await col('labels').doc(rid('l')).set({ name: n, color: PALETTE[ci] });
    }
  }, 'Estrutura criada');
};

CHG.myPhoto = async el => {
  const f = el.files[0]; if (!f || !ASSETS) return;
  if (f.size > 4e6) return toast('Escolha uma imagem de até 4 MB.', 'bad');
  await run(async () => { const r = await ASSETS.upload(f); await col('members').doc(S.me.id).update({ photo: r.id }); }, 'Foto atualizada');
};
ACT.rmPhoto = () => run(() => col('members').doc(S.me.id).update({ photo: null }));
