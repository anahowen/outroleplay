'use strict';
/* ============================================================
   AUTENTICAÇÃO PRÓPRIA (usuário + senha, sem provedores externos)
   O servidor guarda a senha com scrypt e mantém a sessão em cookie HttpOnly.
   Este arquivo cuida apenas da interface: login, criação de contas e troca de senha.
   ============================================================ */
const normUser = u => String(u || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 32);
const genPw = () => { const c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const a = crypto.getRandomValues(new Uint8Array(12)); return [...a].map(x => c[x % c.length]).join(''); };

// ---------- tela de login ----------
let _unsubs = [];
function showAuth(mode, msg = '') {
  const name = S.settings.name || 'GTA RP', setup = mode === 'setup';
  const ini = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const host = $('#auth'); host.classList.remove('hide');
  if (mode === 'loading') { host.innerHTML = `<div class="loader"><div class="spin"></div><div>${esc(msg || 'Conectando…')}</div></div>`; return; }
  if (mode === 'fatal') { host.innerHTML = `<div class="card auth-card"><h2>Não foi possível iniciar</h2><p class="muted" style="margin:8px 0 0">${esc(msg)}</p></div>`; return; }
  host.innerHTML = `<div class="card auth-card"><div class="brand"><div class="brand-mark">${esc(ini)}</div><div><div class="brand-name">${esc(name)}</div><div class="brand-sub">Gestão da equipe</div></div></div>
    <h2>${setup ? 'Criar administrador' : 'Entrar'}</h2>
    <p class="muted">${setup ? 'Nenhuma conta existe ainda. O primeiro cadastro será o Administrador da plataforma.' : 'Use o usuário e a senha fornecidos pelo administrador.'}</p>
    ${setup ? `<div class="field"><label class="f">Nome completo</label><input type="text" id="au-name" maxlength="60" autocomplete="name"></div>` : ''}
    <div class="field"><label class="f">Usuário</label><input type="text" id="au-user" maxlength="32" autocomplete="username" autocapitalize="none" spellcheck="false" ${setup ? '' : 'data-autofocus'}></div>
    <div class="field"><label class="f">Senha</label><input type="password" id="au-pass" autocomplete="${setup ? 'new-password' : 'current-password'}" ${setup ? '' : 'data-enter="authSubmit"'} style="width:100%;background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-sm);padding:8px 11px;font-size:13px;outline:none"></div>
    ${setup ? `<div class="field"><label class="f">Confirmar senha</label><input type="password" id="au-pass2" autocomplete="new-password" data-enter="authSubmit" style="width:100%;background:var(--bg);border:1px solid var(--line);border-radius:var(--radius-sm);padding:8px 11px;font-size:13px;outline:none"></div>` : ''}
    <div class="auth-err" id="au-err" role="alert">${esc(msg)}</div>
    <button class="btn primary" id="au-btn" data-act="authSubmit">${setup ? 'Criar conta e entrar' : 'Entrar'}</button></div>`;
  const af = $('#au-name') || $('#au-user'); if (af) af.focus();
}
const authErr = m => { const e = $('#au-err'); if (e) e.textContent = m; const b = $('#au-btn'); if (b) b.disabled = false; };
ACT.authSubmit = async () => {
  const setup = !S.hasUsers, user = normUser($('#au-user').value), pw = $('#au-pass').value;
  $('#au-btn').disabled = true; $('#au-err').textContent = '';
  try {
    let me;
    if (setup) {
      const name = $('#au-name').value.trim(), pw2 = $('#au-pass2').value;
      if (!name) return authErr('Informe o seu nome.');
      if (user.length < 3) return authErr('O usuário precisa ter ao menos 3 caracteres (letras, números, ponto, hífen ou _).');
      if (pw.length < 8) return authErr('A senha precisa ter ao menos 8 caracteres.');
      if (pw !== pw2) return authErr('As senhas não coincidem.');
      me = await API.post('/api/auth/setup', { name, username: user, password: pw }, { quiet: true });
    } else {
      if (!user || !pw) return authErr('Informe usuário e senha.');
      me = await API.post('/api/auth/login', { username: user, password: pw }, { quiet: true });
    }
    startSession(me);
  } catch (e) { authErr(e.message || 'Não foi possível entrar.'); }
};

// ---------- sessão ----------
function onUnauthorized() { if (S.me) logout('Sua sessão expirou. Entre novamente.'); }
function startSession(me) {
  S.me = { id: me.id, username: me.username }; S.ready = false; S.slow = false; S.loaded = {};
  $('#auth').classList.add('hide'); $('#auth').innerHTML = '';
  DB = createDb(); ASSETS = ASSETS_API;
  const subs = [['members', col('members')], ['departments', col('departments')], ['boards', col('boards')], ['cards', col('cards')], ['labels', col('labels')], ['dev', col('dev')],
    ['suggestions', col('suggestions')], ['votes', col('votes')], ['comments', col('comments')], ['notifications', col('notifications').where('to', '==', me.id)]];
  _unsubs = subs.map(([n, r]) => sub(n, r));
  _unsubs.push(sub('activity', col('activity').orderBy('at', 'desc').limit(150), 'list'));
  _unsubs.push(sub('settings', DB.doc('settings/app'), 'doc'));
  DB.start();
  clearTimeout(S._slowT); S._slowT = setTimeout(() => { if (!S.ready && S.me) { S.ready = true; S.slow = true; scheduleRender(); } }, 10000);
  if (!location.hash || location.hash === '#') location.hash = '#dashboard';
  route();
  if (me.mustChange) openModal('pwChange', { force: true });
}
function logout(msg = '') {
  if (S.me) API.post('/api/auth/logout', {}, { quiet: true }).catch(() => {});
  _unsubs.forEach(u => { try { u(); } catch (e) {} }); _unsubs = [];
  if (DB && DB.stop) DB.stop();
  S.me = null; S.ready = false; S.modal = null; $('#modal').classList.remove('open'); $('#modal').innerHTML = '';
  ['members', 'departments', 'boards', 'cards', 'labels', 'dev', 'suggestions', 'votes', 'comments', 'notifications'].forEach(k => { S[k] = {}; }); S.activity = []; S.settings = S.settings || {};
  showAuth(S.hasUsers ? 'login' : 'setup', msg);
}
ACT.logout = () => logout();

// ---------- novo integrante (conta) ----------
M.newAccount = p => {
  const roles = isAdm() ? ROLES : { member: ROLES.member, leader: ROLES.leader };
  return { cls: '', html: `${dlgHead('Novo integrante')}<div class="dlg-body" data-form>
    <div class="field"><label class="f">Nome completo</label><input type="text" name="name" maxlength="60" data-autofocus></div>
    <div class="row"><div class="field"><label class="f">Usuário (login)</label><input type="text" name="username" maxlength="32" autocapitalize="none" spellcheck="false" placeholder="ex.: joao.silva"></div>
    <div class="field"><label class="f">Senha temporária</label><input type="text" name="pw" value="${esc(genPw())}" spellcheck="false"></div></div>
    <div class="row"><div class="field"><label class="f">Nível de acesso</label><select name="role">${optList(roles, 'member')}</select></div>
    <div class="field"><label class="f">Departamento</label><select name="dept">${deptOpts('', 'Sem departamento')}</select></div></div>
    <div class="field"><label class="f">Cargo</label><input type="text" name="cargo" maxlength="60" placeholder="Ex.: Desenvolvedor Lua"></div>
    <div class="faint" style="font-size:12px">A pessoa será obrigada a trocar a senha no primeiro acesso.</div></div>
    <div class="dlg-foot"><button class="btn" data-act="closeModal">Cancelar</button><button class="btn primary" data-act="accountSave">Criar acesso</button></div>` };
};
ACT.newAccount = () => openModal('newAccount', {});
ACT.accountSave = async el => {
  const root = $('#modal'), name = val(root, 'name'), username = normUser(val(root, 'username')), pw = val(root, 'pw'), role = val(root, 'role') || 'member';
  if (!name) return toast('Informe o nome.', 'bad');
  if (username.length < 3) return toast('Usuário inválido (mín. 3 caracteres: letras, números, . - _).', 'bad');
  if (pw.length < 8) return toast('A senha temporária precisa ter ao menos 8 caracteres.', 'bad');
  el.disabled = true;
  try {
    await API.post('/api/users', { name, username, password: pw, role, departmentId: val(root, 'dept') || null, cargo: val(root, 'cargo') });
    await DB.sync(true);
    logAct(`adicionou ${name} à equipe`, {});
    S.modal = { type: 'accountDone', props: { name, username, pw }, picker: null, live: false }; renderModal(true);
  } catch (e) { toast(errMsg(e), 'bad'); el.disabled = false; }
};
M.accountDone = p => ({ cls: '', html: `${dlgHead('Acesso criado')}<div class="dlg-body"><p class="muted" style="margin-bottom:14px">Envie estes dados para <b style="color:var(--text)">${esc(p.name)}</b>. A senha temporária não poderá ser vista de novo.</p>
  <div class="field"><label class="f">Usuário</label><div class="mono">${esc(p.username)}</div></div><div class="field"><label class="f">Senha temporária</label><div class="mono">${esc(p.pw)}</div></div></div>
  <div class="dlg-foot"><button class="btn" data-act="copyCred">Copiar dados</button><button class="btn primary" data-act="closeModal">Concluir</button></div>` });
ACT.copyCred = async () => { const p = S.modal.props; try { await navigator.clipboard.writeText(`Usuário: ${p.username}\nSenha temporária: ${p.pw}`); toast('Copiado.', 'ok'); } catch (e) { toast('Não foi possível copiar. Selecione o texto manualmente.'); } };

// ---------- trocar / redefinir senha ----------
M.pwChange = p => ({ cls: '', html: `${dlgHead(p.force ? 'Defina uma nova senha' : 'Alterar senha')}<div class="dlg-body" data-form>
  ${p.force ? '<p class="muted" style="margin-bottom:14px">Por segurança, troque a senha temporária antes de continuar.</p>' : ''}
  <div class="field"><label class="f">Senha atual</label><input type="password" name="cur" autocomplete="current-password" data-autofocus></div>
  <div class="field"><label class="f">Nova senha (mín. 8 caracteres)</label><input type="password" name="n1" autocomplete="new-password"></div>
  <div class="field"><label class="f">Confirmar nova senha</label><input type="password" name="n2" autocomplete="new-password" data-enter="pwSave"></div></div>
  <div class="dlg-foot">${p.force ? '<button class="btn" data-act="logout">Sair</button>' : '<button class="btn" data-act="closeModal">Cancelar</button>'}<button class="btn primary" data-act="pwSave">Salvar senha</button></div>` });
ACT.pwSelf = () => openModal('pwChange', {});
ACT.pwSave = async () => {
  const root = $('#modal'), cur = $('[name=cur]', root).value, n1 = $('[name=n1]', root).value, n2 = $('[name=n2]', root).value;
  if (n1.length < 8) return toast('A nova senha precisa ter ao menos 8 caracteres.', 'bad');
  if (n1 !== n2) return toast('As senhas não coincidem.', 'bad');
  try { await API.post('/api/auth/password', { current: cur, next: n1 }); toast('Senha alterada', 'ok'); closeModal(); }
  catch (e) { toast(errMsg(e), 'bad'); }
};
ACT.pwReset = el => { const m = S.members[el.dataset.id];
  openModal('prompt', { title: `Redefinir senha de ${m.name}`, label: 'Nova senha temporária (mín. 8 caracteres)', value: genPw(), ok: async v => {
    if (v.length < 8) return toast('A senha precisa ter ao menos 8 caracteres.', 'bad');
    try { await API.post(`/api/users/${m.id}/password`, { password: v }); S.modal = { type: 'accountDone', props: { name: m.name, username: m.username, pw: v }, picker: null, live: false }; renderModal(true); }
    catch (e) { toast(errMsg(e), 'bad'); }
  } }); };
