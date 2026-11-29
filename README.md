# GTA RP Ops — Gestão da Equipe

Plataforma de gerenciamento de projetos e tarefas (estilo Trello) para a equipe de um servidor de GTA RP.
Front-end estático + API serverless (Node) + Postgres. Login próprio por usuário e senha — sem Google, sem terceiros.

## O que tem
Dashboard · Meus Quadros (Kanban com arrastar e soltar) · Departamentos · Desenvolvimento · Central de Sugestões · Relatórios · Equipe · Configurações · Notificações · tema escuro/claro.
Cargos: **Diretoria** (tudo; aprova sugestões), **Coordenador** (gerencia o próprio departamento e vota), **Administração** (vê quadros do departamento e gerais, atualiza as próprias tarefas, comenta e vota) — validados **no servidor** a cada escrita.

## Publicar na Vercel (passo a passo)

1. **Suba o projeto** para um repositório no GitHub (ou use `npm i -g vercel` e rode `vercel` na pasta).
2. Na Vercel: **Add New → Project** → importe o repositório. Não precisa de build command; deixe os padrões.
3. **Banco de dados:** no projeto, aba **Storage → Create Database → Neon (Postgres)** e conecte ao projeto.
   Isso cria a variável `DATABASE_URL` automaticamente. (O plano gratuito do Neon basta para 10–20 pessoas.)
4. **Segredo da sessão:** em **Settings → Environment Variables**, crie `SESSION_SECRET` com um valor longo e aleatório
   (`openssl rand -base64 32`). Marque Production, Preview e Development.
5. **Redeploy** (Deployments → ⋯ → Redeploy) para as variáveis valerem.
6. Abra a URL do projeto. No primeiro acesso aparece **"Criar administrador"**: esse cadastro vira a Diretoria.
7. Em **Equipe → Novo integrante**, crie o acesso de cada pessoa (usuário + senha temporária). Ela troca a senha no primeiro login.
   Em **Departamentos → Criar estrutura sugerida** você cria de uma vez departamentos, quadros e etiquetas típicos de GTA RP.

> Dica: use um domínio próprio em **Settings → Domains** (ex.: `equipe.seuservidor.com`).

## Rodar localmente
```bash
npm install
npm run dev          # http://localhost:3000  (Postgres embutido em .data/)
npm test             # testes da API (permissões, login, sincronização, arquivos)
```

## Segurança
- Senhas com **scrypt** + sal individual; nunca ficam em texto. Sessão em cookie **HttpOnly, Secure, SameSite=Lax**, assinada (HMAC) e invalidada ao trocar a senha ou remover o usuário.
- Bloqueio progressivo contra tentativas de senha (por usuário e por IP); o login não revela se um usuário existe.
- **Permissões no servidor:** cada escrita passa por `server/policy.js`. Coordenador e Administração só veem quadros do seu departamento (o servidor nem envia os outros).
- Proteção contra CSRF (cabeçalho obrigatório + SameSite), CSP restritiva e demais cabeçalhos em `vercel.json`.
- Arquivos anexados exigem login; só imagens PNG/JPG/GIF/WebP abrem inline — o resto é sempre baixado.

## Como funciona o "tempo real"
A Vercel não mantém conexões persistentes, então o app consulta uma versão leve a cada ~4 s (a cada 20 s se ocioso; pausa com a aba oculta) e as próprias alterações aparecem na hora. Para tempo real instantâneo, o caminho seria adicionar um serviço de WebSocket (Ably, Pusher) — a estrutura já está preparada (`public/js/db.js`).

## Limites conhecidos
- Anexos de até **4 MB** (limite da Vercel para o corpo da requisição); ficam no próprio Postgres.
- Para ~20 pessoas o uso cabe no plano gratuito; se crescer muito, revise o intervalo de sincronização em `db.js`.
- Esqueceu a senha do administrador? Outro administrador/gestor redefine em **Equipe → perfil → Redefinir senha**.

## Estrutura
```
api/index.js     função serverless única (todas as rotas /api/*)
server/router.js     rotas: auth, usuários, sincronização, escrita, arquivos
server/policy.js     regras de permissão por coleção
server/auth.js      scrypt, sessão assinada, cookies
server/db.js         Postgres (Neon em produção, PGlite local) e criação das tabelas
public/              front-end (HTML/CSS/JS puros, sem build)
test/api.test.js     testes automatizados
```


## Usando Supabase como banco

1. No Supabase: **Connect → Transaction pooler** e copie a string de conexão (`postgresql://postgres.xxxx:SENHA@...pooler.supabase.com:6543/postgres`).
2. Na Vercel: **Settings → Environment Variables** → crie `DATABASE_URL` com essa string (Production e Preview).
3. Faça **Redeploy**. As tabelas usam o prefixo `gtarp_` e são criadas sozinhas (RLS ligado, sem políticas públicas: só o servidor acessa).
