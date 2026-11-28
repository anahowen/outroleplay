'use strict';
/* ============================================================
   APP — shell, roteamento, eventos, inicialização
   ============================================================ */
const NAV = [
  ['dashboard', 'Dashboard', 'dashboard'], ['boards', 'Meus Quadros', 'boards'], ['departments', 'Departamentos', 'departments'], ['dev', 'Desenvolvimento', 'dev'],
  ['suggestions', 'Central de Sugestões', 'suggestions'], ['reports', 'Relatórios', 'reports'], ['team', 'Equipe', 'team'], ['settings', 'Configurações', 'settings'],
];
const TITLES = { dashboard: 'Dashboard', boards: 'Meus Quadros', board: 'Quadro', departments: 'Departamentos', department: 'Departamento', dev: 'Desenvolvimento', suggestions: 'Central de Sugestões', reports: 'Relatórios', team: 'Equipe', settings: 'Configurações' };
const NAV_OF = { board: 'boards', department: 'departments' };

function applyTheme(t) {
  S.theme = t === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = S.theme;
  try { localStorage.setItem('gtarp-theme', S.theme); } catch (e) {}
}

// ---------- render ----------
function render(force) {
  if (!S.me) return;
  if (!S.ready) { $('#view').innerHTML = `<div class="loader"><div class="spin"></div><div>Carregando dados da equipe…</div></div>`; return; }
  if (!force && (S.dragging || typingNow())) { S.dirty = true; return; }
  S.dirty = false;
  renderChrome();
  renderView();
  if (S.modal) renderModal();
}
function renderChrome() {
  const active = NAV_OF[S.view] || S.view, name = S.settings.name || 'GTA RP';
  const ini = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  $('#brand').innerHTML = `<div class="brand-mark">${esc(ini)}</div><div style="min-width:0"><div class="brand-name">${esc(name)}</div><div class="brand-sub">Gestão da equipe</div></div>`;
  const un = unreadCount();
  $('#nav').innerHTML = NAV.map(([k, l, i]) => `<a class="nav-item ${k === active ? 'active' : ''}" href="#${k}">${ic(i)}<span>${l}</span>${k === 'suggestions' && Object.values(S.suggestions).filter(s => s.status === 'pendente').length && canModerate() ? `<span class="pill">${Object.values(S.suggestions).filter(s => s.status === 'pendente').length}</span>` : ''}</a>`).join('');
  $('#sidefoot').innerHTML = `${avatar(S.me.id)}<div class="who"><b>${esc(nameOf(S.me.id))}</b><span>${esc(roleLabel(S.me.id))}</span></div><button class="icon-btn" data-act="toggleTheme" aria-label="Alternar tema">${ic(S.theme === 'dark' ? 'sun' : 'moon')}</button><button class="icon-btn" data-act="logout" aria-label="Sair" title="Sair">${ic('arrow')}</button>`;
  $('#title').textContent = TITLES[S.view] || '';
  $('#notif-host').innerHTML = `<button class="icon-btn" data-act="notifToggle" aria-label="Notificações">${ic('bell')}${un ? `<span class="dot">${un > 9 ? '9+' : un}</span>` : ''}</button>${S.notifOpen ? notifPanel() : ''}`;
  const bn = [];
  if (!S.canWrite) bn.push('Modo somente leitura: o seu acesso não permite alterar dados. Peça acesso de Contribuidor.');
  if (S.slow) bn.push('Alguns dados demoraram a carregar; as informações podem estar desatualizadas.');
  $('#banner').innerHTML = bn.map(t => `<div class="banner">${esc(t)}</div>`).join('');
}
function renderView() {
  const v = $('#view'), fn = V[S.view] || V.dashboard;
  const ae = document.activeElement, keep = ae && ae.dataset ? ae.dataset.keep : null, sel = keep ? [ae.selectionStart, ae.selectionEnd] : null;
  const bs = $('.board-scroll'), bl = bs ? bs.scrollLeft : 0, cols = {}, vt = v.scrollTop;
  $$('.col-body', v).forEach(c => { cols[c.dataset.drop] = c.scrollTop; });
  v.classList.toggle('flush', S.view === 'board');
  v.innerHTML = fn();
  v.scrollTop = vt;
  const nb = $('.board-scroll'); if (nb) { nb.scrollLeft = bl; $$('.col-body', v).forEach(c => { if (cols[c.dataset.drop]) c.scrollTop = cols[c.dataset.drop]; }); }
  if (keep) { const n = $(`[data-keep="${keep}"]`, v); if (n) { n.focus(); try { n.setSelectionRange(sel[0], sel[1]); } catch (e) {} } }
  const af = $('[data-autofocus]', v); if (af && !keep) af.focus();
}

// ---------- rotas ----------
function route() {
  const h = (location.hash || '#dashboard').slice(1), i = h.indexOf('-');
  const base = i > 0 ? h.slice(0, i) : h, param = i > 0 ? h.slice(i + 1) : null;
  S.view = V[base] ? base : 'dashboard'; S.param = param;
  S.notifOpen = false; S.colMenu = null; S.adding = null;
  $('#sidebar').classList.remove('open'); $('#scrim').classList.add('hide');
  render(true); $('#view').scrollTop = 0;
}
ACT.navToggle = () => { $('#sidebar').classList.toggle('open'); $('#scrim').classList.toggle('hide'); };
ACT.toggleTheme = () => { applyTheme(S.theme === 'dark' ? 'light' : 'dark'); render(true); };

// ---------- busca global ----------
INP.gsearch = el => {
  const q = el.value.trim().toLowerCase(), box = $('#gs-res');
  if (!q) { box.classList.add('hide'); return; }
  const r = visibleCards().filter(c => (c.title || '').toLowerCase().includes(q)).slice(0, 8);
  box.innerHTML = r.length ? r.map(c => `<button data-act="gsOpen" data-id="${esc(c.id)}">${esc(c.title)}<small>${esc((S.boards[c.boardId] || {}).name || '')} · ${esc((colOf(c) || {}).name || '')}</small></button>`).join('') : `<div class="empty" style="padding:14px">Nada encontrado</div>`;
  box.classList.remove('hide');
};
ACT.gsOpen = el => { $('#gs').value = ''; $('#gs-res').classList.add('hide'); openModal('card', { id: el.dataset.id }); };

// ---------- eventos ----------
function bindEvents() {
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if ((S.colMenu || S.notifOpen) && !e.target.closest('[data-menu]') && !(el && /^(colMenu|notifToggle)$/.test(el.dataset.act))) { S.colMenu = null; S.notifOpen = false; render(true); }
    if (!e.target.closest('.search')) $('#gs-res').classList.add('hide');
    if (!el) { if (e.target.id === 'modal') closeModal(); return; }
    const inter = e.target.closest('select,input,textarea,label,a[href],button');
    if (inter && inter !== el && el.contains(inter)) return;
    const f = ACT[el.dataset.act]; if (f) f(el, e);
  });
  document.addEventListener('change', e => { const el = e.target.closest('[data-chg]'); if (el && CHG[el.dataset.chg]) CHG[el.dataset.chg](el, e); });
  document.addEventListener('input', e => { const el = e.target.closest('[data-inp]'); if (el && INP[el.dataset.inp]) INP[el.dataset.inp](el, e); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { const el = e.target.closest && e.target.closest('[data-enter]'); if (el && ACT[el.dataset.enter]) { e.preventDefault(); ACT[el.dataset.enter](el, e); } }
    if (e.key === 'Escape') {
      if (S.adding) { S.adding = null; render(true); }
      else if (S.modal) { S.modal.type === 'confirm' ? ACT.confirmNo() : closeModal(); }
      else if (S.notifOpen || S.colMenu) { S.notifOpen = false; S.colMenu = null; render(true); }
    }
  });
  document.addEventListener('focusout', () => setTimeout(() => { if (S.dirty && !typingNow() && !S.dragging) render(); }, 80));
  window.addEventListener('hashchange', route);
  initDnd();
}

// ---------- inicialização ----------
async function boot() {
  try { applyTheme(localStorage.getItem('gtarp-theme') || 'dark'); } catch (e) { applyTheme('dark'); }
  bindEvents();
  showAuth('loading');
  try {
    const me = await API.get('/api/auth/me', { quiet: true }).catch(e => { if (e.status === 401) return null; throw e; });
    const st = await API.get('/api/auth/status', { quiet: true });
    S.hasUsers = st.hasUsers; S.settings = { name: st.name || '' };
    if (me) startSession(me); else showAuth(st.hasUsers ? 'login' : 'setup');
  } catch (e) { console.error(e); showAuth('fatal', e.code === 'unavailable' ? 'Sem conexão com o servidor.' : (e.message || 'Falha ao conectar ao servidor.')); }
}
document.addEventListener('DOMContentLoaded', boot);
