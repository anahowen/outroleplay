'use strict';
process.env.PGLITE_DIR = 'memory';
process.env.SESSION_SECRET = 'test-secret-0123456789abcdef';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const handler = require('../server/router');

let base;
const server = http.createServer(handler);
test.before(async () => { await new Promise(r => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

function client() {
  let cookie = '';
  const call = async (method, path, body, raw) => {
    const headers = { 'x-gtarp': '1' };
    if (cookie) headers.cookie = cookie;
    let payload;
    if (raw) { payload = raw; headers['content-type'] = 'application/octet-stream'; }
    else if (body !== undefined) { payload = JSON.stringify(body); headers['content-type'] = 'application/json'; }
    const r = await fetch(base + path, { method, headers, body: payload });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const ct = r.headers.get('content-type') || '';
    return { status: r.status, body: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()), headers: r.headers };
  };
  return { call, get: p => call('GET', p), post: (p, b) => call('POST', p, b), del: p => call('DELETE', p), clear: () => { cookie = ''; } };
}
const W = (c, op, coll, id, data) => c.post('/api/write', { op, c: coll, id, data });

let admin, mgr, lead, mem, deptA, deptB, boardA, boardB, ids = {};

test('status vazio e criação do administrador', async () => {
  admin = client();
  assert.deepEqual((await admin.get('/api/auth/status')).body, { hasUsers: false, name: '' });
  assert.equal((await admin.get('/api/sync')).status, 401);
  assert.equal((await admin.post('/api/auth/setup', { name: 'Ana Admin', username: 'ana', password: 'curta' })).status, 400);
  const r = await admin.post('/api/auth/setup', { name: 'Ana Admin', username: 'ana', password: 'senha-forte-1' });
  assert.equal(r.status, 200); ids.admin = r.body.id;
  assert.equal((await client().post('/api/auth/setup', { name: 'X', username: 'xx1', password: 'senha-forte-1' })).status, 409);
  assert.equal((await admin.get('/api/auth/me')).body.username, 'ana');
});

test('CSRF: escrita sem cabeçalho é recusada', async () => {
  const r = await fetch(base + '/api/auth/logout', { method: 'POST' });
  assert.equal(r.status, 403);
});

test('departamentos, quadros e usuários com papéis', async () => {
  let r = await W(admin, 'set', 'departments', 'dA', { name: 'Desenvolvimento', description: 'x', color: '#7C8DA6', leaderId: null });
  assert.equal(r.status, 200);
  await W(admin, 'set', 'departments', 'dB', { name: 'Mapping', description: '', color: '#7FA08A', leaderId: null });
  const cols = [{ id: 'c1', name: 'A fazer', kind: 'todo' }, { id: 'c2', name: 'Em andamento', kind: 'doing' }, { id: 'c3', name: 'Concluído', kind: 'done' }];
  assert.equal((await W(admin, 'set', 'boards', 'bA', { name: 'Dev', departmentId: 'dA', columns: cols })).status, 200);
  assert.equal((await W(admin, 'set', 'boards', 'bB', { name: 'Map', departmentId: 'dB', columns: cols })).status, 200);
  const mk = async (username, role, dept) => (await admin.post('/api/users', { name: username.toUpperCase(), username, password: 'temporaria-1', role, departmentId: dept })).body.id;
  ids.mgr = await mk('gestor', 'manager', null); ids.lead = await mk('lider', 'leader', 'dA'); ids.mem = await mk('membro', 'member', 'dA');
  assert.ok(ids.mgr && ids.lead && ids.mem);
  assert.equal((await admin.post('/api/users', { name: 'D', username: 'gestor', password: 'temporaria-1' })).status, 409);
  await W(admin, 'update', 'departments', 'dA', { leaderId: ids.lead });
  for (const [k, u] of [['mgr', 'gestor'], ['lead', 'lider'], ['mem', 'membro']]) {
    const c = client(); const l = await c.post('/api/auth/login', { username: u, password: 'temporaria-1' });
    assert.equal(l.status, 200); assert.equal(l.body.mustChange, true);
    ({ mgr, lead, mem }[k] ?? 0); if (k === 'mgr') mgr = c; if (k === 'lead') lead = c; if (k === 'mem') mem = c;
  }
});

test('login: senha errada, throttling e usuário inexistente', async () => {
  const c = client();
  for (let i = 0; i < 5; i++) assert.equal((await c.post('/api/auth/login', { username: 'ghost', password: 'x'.repeat(9) })).status, 401);
  assert.equal((await c.post('/api/auth/login', { username: 'ghost', password: 'x'.repeat(9) })).status, 429);
  assert.equal((await client().post('/api/auth/login', { username: 'membro', password: 'temporaria-1' })).status, 200, 'outro usuário não é afetado');
});

test('permissões de escrita no servidor', async () => {
  // membro não cria departamento, quadro, nem altera papéis
  assert.equal((await W(mem, 'set', 'departments', 'dX', { name: 'Hack' })).status, 403);
  assert.equal((await W(mem, 'set', 'boards', 'bX', { name: 'Hack', departmentId: null, columns: [{ id: 'c', name: 'a', kind: 'todo' }] })).status, 403);
  assert.equal((await W(mem, 'update', 'members', ids.mem, { role: 'admin' })).status, 403);
  assert.equal((await W(mem, 'update', 'members', ids.mem, { active: true })).status, 403);
  assert.equal((await W(mem, 'update', 'members', ids.mem, { cargo: 'Dev Lua', name: 'Membro Um' })).status, 200);
  assert.ok([403, 404].includes((await W(mem, 'update', 'settings', 'app', { name: 'X' })).status));
  assert.equal((await W(mem, 'set', 'settings', 'app', { name: 'X' })).status, 403);
  // membro cria cartão no quadro do seu departamento, mas não no de outro
  assert.equal((await W(mem, 'set', 'cards', 'k1', { boardId: 'bA', columnId: 'c1', title: 'Corrigir bug', order: 1, createdBy: 'forjado' })).status, 200);
  assert.equal((await W(mem, 'set', 'cards', 'k2', { boardId: 'bB', columnId: 'c1', title: 'Intruso', order: 1 })).status, 403);
  // createdBy é forçado pelo servidor
  const s = (await mem.get('/api/sync')).body;
  assert.equal(s.data.cards.find(c => c.id === 'k1').createdBy, ids.mem);
  // não vê quadro de outro departamento
  assert.deepEqual(s.data.boards.map(b => b.id), ['bA']);
  // gestor cria cartão em B; membro não o vê nem edita
  assert.equal((await W(mgr, 'set', 'cards', 'k3', { boardId: 'bB', columnId: 'c1', title: 'Mapa', order: 1 })).status, 200);
  assert.equal((await W(mem, 'update', 'cards', 'k3', { title: 'x' })).status, 403);
  assert.ok(!(await mem.get('/api/sync')).body.data.cards.some(c => c.id === 'k3'));
  // membro não edita cartão alheio (do gestor) no seu quadro; líder edita
  await W(mgr, 'set', 'cards', 'k4', { boardId: 'bA', columnId: 'c1', title: 'Do gestor', order: 2 });
  assert.equal((await W(mem, 'update', 'cards', 'k4', { columnId: 'c2' })).status, 403);
  assert.equal((await W(lead, 'update', 'cards', 'k4', { columnId: 'c2' })).status, 200);
  assert.equal((await W(lead, 'update', 'cards', 'k3', { title: 'x' })).status, 403, 'líder de A não mexe em B');
  // membro move o próprio cartão (concluir) e validação de coluna
  assert.equal((await W(mem, 'update', 'cards', 'k1', { columnId: 'c3', completedAt: Date.now() })).status, 200);
  assert.equal((await W(mem, 'update', 'cards', 'k1', { columnId: 'inexistente' })).status, 400);
  assert.equal((await W(mem, 'update', 'cards', 'k1', { boardId: 'bB' })).status, 403);
  assert.equal((await W(mem, 'update', 'cards', 'k1', { priority: 'ultra' })).status, 400);
  // gestor edita qualquer departamento; líder só edita o próprio
  assert.equal((await W(lead, 'update', 'departments', 'dA', { description: 'novo' })).status, 200);
  assert.equal((await W(lead, 'update', 'departments', 'dB', { description: 'novo' })).status, 403);
  assert.equal((await W(lead, 'set', 'boards', 'bL', { name: 'Quadro líder', departmentId: 'dA', columns: [{ id: 'c', name: 'a', kind: 'todo' }] })).status, 200);
  assert.equal((await W(lead, 'set', 'boards', 'bL2', { name: 'Geral', departmentId: null, columns: [{ id: 'c', name: 'a', kind: 'todo' }] })).status, 403);
  // somente admin altera papéis; gestor não promove
  assert.equal((await W(mgr, 'update', 'members', ids.mem, { role: 'leader' })).status, 403);
  assert.equal((await W(admin, 'update', 'members', ids.mem, { role: 'member' })).status, 200);
  assert.equal((await W(admin, 'set', 'settings', 'app', { name: 'Los Santos RP' })).status, 200);
});

test('sugestões, votos, comentários e notificações', async () => {
  assert.equal((await W(mem, 'set', 'suggestions', 's1', { title: 'Nova loja', description: 'x', status: 'aprovada', authorId: 'outro' })).status, 200);
  let s = (await mem.get('/api/sync')).body.data.suggestions[0]; assert.equal(s.status, 'pendente'); assert.equal(s.authorId, ids.mem);
  assert.equal((await W(mem, 'update', 'suggestions', 's1', { status: 'aprovada' })).status, 403);
  assert.equal((await W(mgr, 'update', 'suggestions', 's1', { status: 'aprovada' })).status, 200);
  // voto: só no próprio id
  assert.equal((await W(mem, 'set', 'votes', 's1_' + ids.mem, { sid: 's1', uid: ids.mem })).status, 200);
  assert.equal((await W(mem, 'set', 'votes', 's1_' + ids.lead, { sid: 's1', uid: ids.lead })).status, 403);
  assert.equal((await W(mem, 'delete', 'votes', 's1_' + ids.lead)).status, 403);
  // comentário forçando autor
  assert.equal((await W(mem, 'set', 'comments', 'cm1', { parentType: 'card', parentId: 'k1', text: 'ok', by: 'forjado' })).status, 200);
  assert.equal((await W(mem, 'set', 'comments', 'cm2', { parentType: 'card', parentId: 'k3', text: 'invisível' })).status, 403);
  assert.equal((await W(lead, 'delete', 'comments', 'cm1')).status, 403);
  assert.equal((await W(mgr, 'set', 'notifications', 'n1', { to: ids.mem, type: 'assign', text: 'atribuiu', link: { card: 'k1' }, read: true })).status, 200);
  assert.equal((await W(lead, 'update', 'notifications', 'n1', { read: true })).status, 403);
  assert.ok(!(await lead.get('/api/sync')).body.data.notifications.length);
  assert.equal((await mem.get('/api/sync')).body.data.notifications[0].read, false);
  assert.equal((await W(mem, 'update', 'notifications', 'n1', { read: true })).status, 200);
  assert.equal((await W(mem, 'set', 'activity', 'a1', { text: 'fez algo', cardId: 'k1', boardId: 'bA' })).status, 200);
  assert.equal((await W(mem, 'update', 'activity', 'a1', { text: 'editado' })).status, 403);
});

test('sincronização por versão', async () => {
  const a = (await admin.get('/api/sync')).body;
  assert.equal(a.data.boards.length, 3);
  assert.equal((await admin.get('/api/sync?v=' + a.v)).body.unchanged, true);
  await W(admin, 'set', 'labels', 'l1', { name: 'Bug', color: '#A67C7C' });
  const b = (await admin.get('/api/sync?v=' + a.v)).body;
  assert.ok(b.v > a.v && b.data.labels.length === 1);
});

test('arquivos: upload, download seguro e exigência de login', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const up = await mem.call('POST', '/api/files?name=a.png&type=image/png', undefined, png);
  assert.equal(up.status, 200);
  const dl = await mem.get('/api/files/' + up.body.id);
  assert.equal(dl.headers.get('content-type'), 'image/png'); assert.deepEqual(dl.body, png);
  const html = await mem.call('POST', '/api/files?name=x.html&type=text/html', undefined, Buffer.from('<script>alert(1)</script>'));
  const dh = await mem.get('/api/files/' + html.body.id);
  assert.equal(dh.headers.get('content-type'), 'application/octet-stream'); assert.match(dh.headers.get('content-disposition'), /attachment/);
  assert.equal((await client().get('/api/files/' + up.body.id)).status, 401);
  assert.equal((await mem.call('POST', '/api/files?name=g.bin', undefined, Buffer.alloc(4 * 1024 * 1024 + 1))).status, 413);
});

test('senha: troca invalida sessões antigas; reset exige papel; remoção bloqueia login', async () => {
  const old = client(); await old.post('/api/auth/login', { username: 'membro', password: 'temporaria-1' });
  assert.equal((await mem.post('/api/auth/password', { current: 'errada', next: 'nova-senha-123' })).status, 400);
  assert.equal((await mem.post('/api/auth/password', { current: 'temporaria-1', next: 'nova-senha-123' })).status, 200);
  assert.equal((await mem.get('/api/auth/me')).status, 200, 'sessão atual reemitida');
  assert.equal((await old.get('/api/auth/me')).status, 401, 'sessão antiga invalidada');
  assert.equal((await mem.post('/api/users/' + ids.lead + '/password', { password: 'x-x-x-x-x-x' })).status, 403);
  assert.equal((await mgr.post('/api/users/' + ids.admin + '/password', { password: 'hackeando-123' })).status, 403);
  assert.equal((await admin.post('/api/users/' + ids.lead + '/password', { password: 'reset-senha-12' })).status, 200);
  assert.equal((await client().post('/api/auth/login', { username: 'lider', password: 'reset-senha-12' })).status, 200);
  assert.equal((await mgr.del('/api/users/' + ids.admin)).status, 403);
  assert.equal((await admin.del('/api/users/' + ids.admin)).status, 403, 'não remove a si mesmo');
  assert.equal((await mgr.del('/api/users/' + ids.mem)).status, 200);
  assert.equal((await mem.get('/api/auth/me')).status, 401, 'sessão do removido cai');
  assert.equal((await client().post('/api/auth/login', { username: 'membro', password: 'nova-senha-123' })).status, 401);
});
