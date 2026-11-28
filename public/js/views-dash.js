'use strict';
/* ============================================================
   DASHBOARD + RELATÓRIOS
   ============================================================ */
const V = {};   // registro de telas: nome -> () => html

// ---------- gráfico de barras em SVG ----------
function barChart(labels, series, { h = 210 } = {}) {
  const W = 640, L = 30, R = 8, T = 10, B = 24, pw = W - L - R, ph = h - T - B;
  const n = labels.length;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const top = max <= 4 ? max : Math.ceil(max / 4) * 4;
  const ticks = max <= 4 ? Array.from({ length: max + 1 }, (_, i) => i) : [0, 1, 2, 3, 4].map(i => (top / 4) * i);
  const gw = pw / n, k = series.length, bw = Math.min(26, (gw * 0.68) / k);
  const every = n > 20 ? 4 : n > 12 ? 2 : 1;
  let g = '';
  ticks.forEach(t => {
    const y = T + ph - (t / top) * ph;
    g += `<line class="gl" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text x="${L - 6}" y="${y + 3}" text-anchor="end">${t}</text>`;
  });
  series.forEach((s, si) => s.values.forEach((v, i) => {
    const bh = (v / top) * ph;
    const x = L + gw * i + (gw - bw * k) / 2 + si * bw;
    if (v > 0) g += `<rect x="${x.toFixed(1)}" y="${(T + ph - bh).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${s.color}"><title>${esc(s.name)} · ${esc(labels[i])}: ${v}</title></rect>`;
  }));
  labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${(L + gw * i + gw / 2).toFixed(1)}" y="${h - 7}" text-anchor="middle">${esc(l)}</text>`; });
  return `<svg class="chart" viewBox="0 0 ${W} ${h}" role="img" aria-label="Gráfico de produtividade">${g}</svg>`;
}
const legend = series => `<div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}</div>`;
const COL_OK = '#6FA37F', COL_INFO = '#7C93B0';

function dueChip(c) {
  if (!c.due) return '';
  const d = diffDays(c.due), k = kindOf(c);
  if (k === 'done') return `<span class="pill ok">${fmtD(c.due)}</span>`;
  if (d < 0) return `<span class="pill bad">${fmtD(c.due)} · atrasada</span>`;
  if (d === 0) return `<span class="pill warn">Hoje</span>`;
  if (d <= 2) return `<span class="pill warn">${fmtD(c.due)}</span>`;
  return `<span class="pill">${fmtD(c.due)}</span>`;
}

// ---------- DASHBOARD ----------
V.dashboard = () => {
  const cards = visibleCards();
  const today = todayStr();
  const n = { todo: 0, doing: 0, done: 0, late: 0 };
  cards.forEach(c => { n[bucketOf(c)]++; if (isLate(c)) n.late++; });
  const mine = myOpenCards().length;
  const range = S.f.dash.range;

  // produtividade
  const labels = [], created = [], completed = [];
  for (let i = range - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const ds = todayStr(d);
    labels.push(`${pad(d.getDate())}/${pad(d.getMonth() + 1)}`);
    created.push(cards.filter(c => c.createdAt && todayStr(new Date(c.createdAt)) === ds).length);
    completed.push(cards.filter(c => kindOf(c) === 'done' && c.completedAt && todayStr(new Date(c.completedAt)) === ds).length);
  }
  const series = [{ name: 'Criadas', color: COL_INFO, values: created }, { name: 'Concluídas', color: COL_OK, values: completed }];

  // departamentos
  const groups = {};
  cards.forEach(c => { const k = cardDept(c) || ''; (groups[k] = groups[k] || []).push(c); });
  const depRows = Object.entries(groups).map(([id, cs]) => {
    const done = cs.filter(c => kindOf(c) === 'done').length, late = cs.filter(isLate).length;
    return { id, name: id ? deptName(id) : 'Sem departamento', color: id ? deptColor(id) : '#8A8F98', total: cs.length, done, late, pct: Math.round((done / cs.length) * 100) };
  }).sort(by(r => r.total, -1));

  const upcoming = cards.filter(c => c.due && kindOf(c) !== 'done').sort(by(c => c.due)).slice(0, 7);
  const acts = S.activity.slice(0, 9);

  return `<div class="page">
  <div class="page-head"><div><h2>Olá, ${esc(firstName(S.me.id))}</h2><p>${mine ? `Você tem ${plural(mine, 'tarefa aberta', 'tarefas abertas')} atribuída${mine > 1 ? 's' : ''} a você.` : 'Visão geral das atividades da equipe.'}</p></div></div>

  <div class="grid g5" style="margin-bottom:16px">
    ${stat('Total de tarefas', cards.length, 'em todos os quadros', '#A1A1AA')}
    ${stat('Pendentes', n.todo, 'aguardando início', '#71717A')}
    ${stat('Em andamento', n.doing, 'incluindo em revisão', 'var(--info)')}
    ${stat('Concluídas', n.done, cards.length ? Math.round((n.done / cards.length) * 100) + '% do total' : '—', 'var(--ok)')}
    ${stat('Atrasadas', n.late, n.late ? 'precisam de atenção' : 'tudo em dia', 'var(--bad)')}
  </div>

  <div class="grid g-main" style="margin-bottom:16px">
    <div class="card panel"><h3>${ic('reports', 'sm')} Produtividade<span class="sub"><span class="tabs" style="display:inline-flex">${[7, 14, 30].map(r => `<button class="${r === range ? 'on' : ''}" data-act="dashRange" data-v="${r}">${r} dias</button>`).join('')}</span></span></h3>
      ${cards.length ? barChart(labels, series) : empty('Sem dados ainda', 'O gráfico aparece assim que houver tarefas.')}
      <div style="margin-top:10px">${legend(series)}</div></div>
    <div class="card panel"><h3>${ic('calendar', 'sm')} Próximos prazos</h3>
      ${upcoming.length ? `<div class="list">${upcoming.map(c => `<div class="item clickable" data-act="openCard" data-id="${esc(c.id)}" style="padding-inline:6px;margin-inline:-6px;border-radius:6px"><div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${esc(deptName(cardDept(c)))}${(c.assignees || []).length ? ' · ' + esc(firstName(c.assignees[0])) + ((c.assignees.length > 1) ? ` +${c.assignees.length - 1}` : '') : ''}</div></div>${dueChip(c)}</div>`).join('')}</div>` : empty('Nenhum prazo definido', 'Defina datas de entrega nos cartões.')}
    </div>
  </div>

  <div class="grid g2">
    <div class="card panel"><h3>${ic('departments', 'sm')} Desempenho dos departamentos</h3>
      ${depRows.length ? `<div class="list">${depRows.map(r => `<div style="display:block"><div class="item" style="margin-bottom:8px"><span class="dotc" style="background:${esc(r.color)}"></span><div class="grow t">${esc(r.name)}</div>${r.late ? `<span class="pill bad">${r.late} atrasada${r.late > 1 ? 's' : ''}</span>` : ''}<span class="muted" style="font-size:12px">${r.done}/${r.total} · ${r.pct}%</span></div><div class="bar"><i style="width:${r.pct}%"></i></div></div>`).join('')}</div>` : empty('Sem tarefas por departamento', 'Crie departamentos e tarefas para acompanhar o desempenho.')}
    </div>
    <div class="card panel"><h3>${ic('clock', 'sm')} Atividades recentes</h3>
      ${acts.length ? `<div class="list">${acts.map(a => `<div class="item ${a.cardId && S.cards[a.cardId] ? 'clickable' : ''}" ${a.cardId && S.cards[a.cardId] ? `data-act="openCard" data-id="${esc(a.cardId)}"` : ''} style="align-items:flex-start">${avatar(a.by, 's')}<div class="grow" style="white-space:normal"><b style="font-weight:600">${esc(nameOf(a.by))}</b> <span class="muted">${esc(a.text)}</span><div class="s">${ago(a.at)}</div></div></div>`).join('')}</div>` : empty('Nenhuma atividade ainda', 'As ações da equipe aparecem aqui.')}
    </div>
  </div></div>`;
};
const stat = (l, v, h, color) => `<div class="card stat"><div class="lbl"><span class="bar-dot" style="background:${color}"></span>${l}</div><div class="val">${v}</div><div class="hint">${h}</div></div>`;
ACT.dashRange = el => { S.f.dash.range = +el.dataset.v; render(true); };

// ---------- RELATÓRIOS ----------
V.reports = () => {
  const f = S.f.rep;
  const now = Date.now();
  const since = f.period === 'all' ? 0 : now - (+f.period) * 864e5;
  let base = visibleCards();
  if (f.dept) base = base.filter(c => cardDept(c) === f.dept);
  const scoped = f.member ? base.filter(c => (c.assignees || []).includes(f.member)) : base;
  const doneIn = cs => cs.filter(c => kindOf(c) === 'done' && c.completedAt && c.completedAt >= since);
  const done = doneIn(scoped);
  const late = scoped.filter(isLate);
  const times = done.filter(c => c.createdAt).map(c => c.completedAt - c.createdAt);
  const avg = times.length ? sum(times) / times.length : 0;
  const withDue = done.filter(c => c.due);
  const onTime = withDue.filter(c => todayStr(new Date(c.completedAt)) <= c.due).length;

  // série temporal
  const daily = f.period === '7' || f.period === '30';
  const nb = f.period === '7' ? 7 : f.period === '30' ? 30 : f.period === '90' ? 13 : 26;
  const labels = [], coll = [], indiv = [];
  for (let i = nb - 1; i >= 0; i--) {
    let a, b, lb;
    if (daily) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i); a = d.getTime(); b = a + 864e5; lb = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`; }
    else { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i * 7); b = d.getTime() + 864e5; a = b - 7 * 864e5; lb = `${pad(new Date(a).getDate())}/${pad(new Date(a).getMonth() + 1)}`; }
    labels.push(lb);
    const inB = c => kindOf(c) === 'done' && c.completedAt >= a && c.completedAt < b;
    coll.push(base.filter(inB).length);
    if (f.member) indiv.push(scoped.filter(inB).length);
  }
  const series = [{ name: f.member ? 'Equipe (filtro atual)' : 'Concluídas', color: COL_INFO, values: coll }];
  if (f.member) series.push({ name: nameOf(f.member), color: COL_OK, values: indiv });

  // por integrante
  const mids = (f.member ? [f.member] : membersList().map(m => m.id));
  const memRows = mids.map(id => {
    const mine = base.filter(c => (c.assignees || []).includes(id));
    const d = doneIn(mine), t = d.filter(c => c.createdAt).map(c => c.completedAt - c.createdAt);
    return { id, open: mine.filter(c => kindOf(c) !== 'done').length, done: d.length, late: mine.filter(isLate).length, avg: t.length ? sum(t) / t.length : 0 };
  }).filter(r => r.open || r.done || r.late).sort(by(r => r.done, -1));
  const maxMem = Math.max(1, ...memRows.map(r => r.done));

  // por departamento
  const dids = f.dept ? [f.dept] : deptList().map(d => d.id);
  const depRows = dids.map(id => {
    const cs = visibleCards().filter(c => cardDept(c) === id && (!f.member || (c.assignees || []).includes(f.member)));
    const d = doneIn(cs), t = d.filter(c => c.createdAt).map(c => c.completedAt - c.createdAt);
    return { id, open: cs.filter(c => kindOf(c) !== 'done').length, done: d.length, late: cs.filter(isLate).length, avg: t.length ? sum(t) / t.length : 0 };
  }).filter(r => r.open || r.done || r.late).sort(by(r => r.done, -1));
  const maxDep = Math.max(1, ...depRows.map(r => r.done));

  const hist = [...done].sort(by(c => c.completedAt, -1)).slice(0, 60);
  const lateList = [...late].sort(by(c => c.due)).slice(0, 12);

  return `<div class="page">
  <div class="page-head"><div><h2>Relatórios e produtividade</h2><p>Acompanhe entregas, atrasos e desempenho por integrante e departamento.</p></div></div>
  <div class="toolbar">
    <select data-chg="repF" data-k="period">${optList({ 7: 'Últimos 7 dias', 30: 'Últimos 30 dias', 90: 'Últimos 90 dias', all: 'Todo o período' }, f.period)}</select>
    <select data-chg="repF" data-k="dept">${deptOpts(f.dept, 'Todos os departamentos')}</select>
    <select data-chg="repF" data-k="member">${memberOpts(f.member, 'Todos os integrantes')}</select>
  </div>
  <div class="grid g4" style="margin-bottom:16px">
    ${stat('Concluídas no período', done.length, f.period === 'all' ? 'desde o início' : `últimos ${f.period} dias`, 'var(--ok)')}
    ${stat('Atrasadas agora', late.length, late.length ? 'abertas e vencidas' : 'nenhuma atrasada', 'var(--bad)')}
    ${stat('Tempo médio de conclusão', dur(avg), times.length ? `base: ${plural(times.length, 'tarefa', 'tarefas')}` : 'sem entregas no período', 'var(--info)')}
    ${stat('Entregas no prazo', withDue.length ? Math.round((onTime / withDue.length) * 100) + '%' : '—', withDue.length ? `${onTime} de ${withDue.length} com prazo` : 'sem prazos no período', 'var(--warn)')}
  </div>
  <div class="card panel" style="margin-bottom:16px"><h3>${ic('reports', 'sm')} Entregas ao longo do tempo<span class="sub">${daily ? 'por dia' : 'por semana'}</span></h3>
    ${barChart(labels, series)}<div style="margin-top:10px">${legend(series)}</div></div>
  <div class="grid g2" style="margin-bottom:16px">
    <div class="card panel"><h3>${ic('team', 'sm')} Produtividade por integrante</h3>
      ${memRows.length ? `<div class="scroll-x"><table class="tbl"><thead><tr><th>Integrante</th><th>Concluídas</th><th>Abertas</th><th>Atrasadas</th><th>Tempo médio</th></tr></thead><tbody>${memRows.map(r => `<tr><td><div class="item">${avatar(r.id, 's')}<span class="t">${esc(nameOf(r.id))}</span></div></td><td style="min-width:110px"><div class="item"><b style="width:22px">${r.done}</b><div class="bar grow"><i style="width:${(r.done / maxMem) * 100}%"></i></div></div></td><td>${r.open}</td><td>${r.late ? `<span class="pill bad">${r.late}</span>` : '0'}</td><td>${dur(r.avg)}</td></tr>`).join('')}</tbody></table></div>` : empty('Sem dados para os filtros', 'Atribua tarefas aos integrantes.')}
    </div>
    <div class="card panel"><h3>${ic('departments', 'sm')} Produtividade por departamento</h3>
      ${depRows.length ? `<div class="scroll-x"><table class="tbl"><thead><tr><th>Departamento</th><th>Concluídas</th><th>Abertas</th><th>Atrasadas</th><th>Tempo médio</th></tr></thead><tbody>${depRows.map(r => `<tr><td><div class="item"><span class="dotc" style="background:${esc(deptColor(r.id))}"></span><span class="t">${esc(deptName(r.id))}</span></div></td><td style="min-width:110px"><div class="item"><b style="width:22px">${r.done}</b><div class="bar grow"><i style="width:${(r.done / maxDep) * 100}%"></i></div></div></td><td>${r.open}</td><td>${r.late ? `<span class="pill bad">${r.late}</span>` : '0'}</td><td>${dur(r.avg)}</td></tr>`).join('')}</tbody></table></div>` : empty('Sem dados para os filtros', 'Associe tarefas a departamentos.')}
    </div>
  </div>
  <div class="grid g2">
    <div class="card panel"><h3>${ic('alert', 'sm')} Tarefas atrasadas<span class="sub">${late.length}</span></h3>
      ${lateList.length ? `<div class="list">${lateList.map(c => `<div class="item clickable" data-act="openCard" data-id="${esc(c.id)}" style="padding-inline:6px;margin-inline:-6px"><div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${esc(deptName(cardDept(c)))} · ${(c.assignees || []).map(firstName).join(', ') || 'sem responsável'}</div></div><span class="pill bad">${plural(-diffDays(c.due), 'dia', 'dias')}</span></div>`).join('')}</div>` : empty('Nenhuma tarefa atrasada', 'Ótimo trabalho!')}
    </div>
    <div class="card panel"><h3>${ic('checksq', 'sm')} Histórico de entregas<span class="sub">${done.length}</span></h3>
      ${hist.length ? `<div class="list" style="max-height:420px;overflow:auto">${hist.map(c => `<div class="item clickable" data-act="openCard" data-id="${esc(c.id)}" style="padding-inline:6px;margin-inline:-6px"><div class="grow"><div class="t">${esc(c.title)}</div><div class="s">${(c.assignees || []).map(nameOf).join(', ') || 'sem responsável'} · ${fmtTs(c.completedAt)}</div></div><span class="pill">${dur(c.completedAt - (c.createdAt || c.completedAt))}</span></div>`).join('')}</div>` : empty('Nenhuma entrega no período', 'As tarefas concluídas aparecem aqui.')}
    </div>
  </div></div>`;
};
CHG.repF = el => { S.f.rep[el.dataset.k] = el.value; render(true); };
