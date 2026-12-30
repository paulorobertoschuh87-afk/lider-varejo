// Líder Varejo — servidor independente (Node.js)
// Banco: PostgreSQL externo gratuito (Neon/Supabase) quando DATABASE_URL está
// definida — é o modo da hospedagem gratuita, sem perder dados. Sem
// DATABASE_URL, usa o SQLite embutido do Node (teste no computador).
// Sem framework: módulos do Node + pacotes "qrcode" e "pg".
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let QRCode = null;
try { QRCode = require('qrcode'); } catch (e) { console.warn('Pacote qrcode não instalado; QR Code indisponível (rode npm install).'); }

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'troque-esta-senha';
const DATABASE_URL = process.env.DATABASE_URL || '';
const USE_PG = !!DATABASE_URL;
let pool = null;
let sqlite = null;
if (USE_PG) {
  const { Pool } = require('pg');
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);
  pool = new Pool({
    connectionString: DATABASE_URL,
    max: 5,
    // Neon/Supabase exigem SSL; banco local de teste, não.
    ssl: /sslmode=disable/.test(DATABASE_URL) || isLocal ? false : { rejectUnauthorized: false },
  });
  pool.on('error', (err) => console.error('Erro no pool do PostgreSQL:', err.message));
} else {
  const { DatabaseSync } = require('node:sqlite');
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  sqlite = new DatabaseSync(path.join(DATA_DIR, 'lider-varejo.db'));
}

// Camada de banco única: as consultas usam "?" e são convertidas para
// "$1, $2..." no PostgreSQL. run() devolve a linha do RETURNING, se houver.
function pgSql(sql) { let i = 0; return sql.replace(/\?/g, () => '$' + (++i)); }
const normParams = (params) => params.map((v) => (v === undefined ? null : v));
const db = {
  async all(sql, ...params) {
    if (pool) return (await pool.query(pgSql(sql), normParams(params))).rows;
    return sqlite.prepare(sql).all(...normParams(params));
  },
  async get(sql, ...params) {
    const rows = await db.all(sql, ...params);
    return rows[0];
  },
  async run(sql, ...params) {
    if (pool) return (await pool.query(pgSql(sql), normParams(params))).rows[0];
    const stmt = sqlite.prepare(sql);
    if (/RETURNING/i.test(sql)) return stmt.get(...normParams(params));
    stmt.run(...normParams(params));
    return undefined;
  },
};

const DEFAULT_SETTINGS = {
  pix_key: '51892253000158',
  pix_key_display: '51.892.253/0001-58',
  pix_bank: 'Banco Stone',
  receiver_name: 'LIDER VAREJO',
  receiver_city: 'BRASIL',
  admin_whatsapp: '5551997254096',
  price_monthly_cents: '4990',
  price_quarterly_cents: '13490',
  price_yearly_cents: '47990',
};
// Configurações ficam em cache na memória (recarregadas ao salvar no painel).
let settingsCache = { ...DEFAULT_SETTINGS };
const setting = (k) => settingsCache[k];
async function loadSettings() {
  for (const r of await db.all('SELECT key, value FROM settings')) settingsCache[r.key] = r.value;
}

async function initDb() {
  const ID = USE_PG ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
  const ddl = [
    `CREATE TABLE IF NOT EXISTS markets(
      id ${ID}, name TEXT, cnpj TEXT, city TEXT, uf TEXT,
      responsible TEXT, whatsapp TEXT, email TEXT, password_hash TEXT,
      trial_start TEXT, trial_end TEXT, created_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS workers(
      id ${ID}, name TEXT, city TEXT, uf TEXT, whatsapp TEXT,
      email TEXT, password_hash TEXT, sector TEXT, role TEXT, has_experience INTEGER,
      experience_time TEXT, shift TEXT, about TEXT, created_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS vacancies(
      id ${ID}, market_id INTEGER, title TEXT, sector TEXT,
      role TEXT, city TEXT, uf TEXT, shift TEXT, experience_required TEXT,
      description TEXT, created_at TEXT, active INTEGER DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS interests(
      id ${ID}, vacancy_id INTEGER, worker_id INTEGER,
      created_at TEXT, UNIQUE(vacancy_id, worker_id))`,
    `CREATE TABLE IF NOT EXISTS subscriptions(
      id ${ID}, market_id INTEGER, plan TEXT, amount_cents INTEGER,
      status TEXT, paid_claimed_at TEXT, confirmed_at TEXT, expires_at TEXT, created_at TEXT)`,
    `CREATE TABLE IF NOT EXISTS sessions(
      token TEXT PRIMARY KEY, kind TEXT, ref_id INTEGER, created_at TEXT)`,
    // Diárias por demanda: mercado publica o dia, trabalhador se candidata.
    `CREATE TABLE IF NOT EXISTS shifts(
      id ${ID}, market_id INTEGER, role TEXT, date TEXT,
      start_time TEXT, end_time TEXT, amount_cents INTEGER,
      city TEXT, uf TEXT, neighborhood TEXT, spots INTEGER DEFAULT 1,
      description TEXT, created_at TEXT, active INTEGER DEFAULT 1)`,
    `CREATE TABLE IF NOT EXISTS shift_applications(
      id ${ID}, shift_id INTEGER, worker_id INTEGER,
      status TEXT DEFAULT 'pendente', created_at TEXT, decided_at TEXT,
      UNIQUE(shift_id, worker_id))`,
    `CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT)`,
  ];
  for (const sql of ddl) await db.run(sql);
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    await db.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO NOTHING', k, v);
  }
  await loadSettings();
}

const SECTORS = {
  'Caixa / Frente de caixa': ['Operador(a) de caixa', 'Fiscal de caixa', 'Empacotador(a)', 'Atendente de frente de caixa'],
  'Reposição / Mercearia': ['Repositor(a)', 'Auxiliar de mercearia', 'Conferente', 'Promotor(a) de vendas'],
  'Açougue': ['Açougueiro(a)', 'Auxiliar de açougue', 'Desossador(a)', 'Atendente de balcão'],
  'Padaria / Confeitaria': ['Padeiro(a)', 'Confeiteiro(a)', 'Auxiliar de padaria', 'Atendente de padaria'],
  'Hortifrúti': ['Repositor(a) de hortifrúti', 'Auxiliar de hortifrúti', 'Selecionador(a) de frutas'],
  'Frios e Laticínios': ['Atendente de frios', 'Fatiador(a)', 'Repositor(a) de frios'],
  'Estoque / Depósito': ['Estoquista', 'Auxiliar de depósito', 'Conferente de mercadorias', 'Operador(a) de empilhadeira'],
  'Limpeza': ['Auxiliar de limpeza', 'Zelador(a)'],
  'Segurança / Prevenção de perdas': ['Fiscal de loja', 'Prevenção de perdas', 'Porteiro(a)'],
  'Gerência / Subgerência': ['Gerente de loja', 'Subgerente', 'Encarregado(a) de setor', 'Supervisor(a)'],
  'Entregas': ['Entregador(a)', 'Motorista', 'Auxiliar de entregas'],
  'Administrativo': ['Auxiliar administrativo', 'Auxiliar de RH', 'Financeiro', 'Recepcionista'],
};
// Funções das diárias por demanda (as mais pedidas em supermercado).
const SHIFT_ROLES = [
  'Repositor(a)', 'Operador(a) de caixa', 'Empacotador(a)', 'Auxiliar de padaria',
  'Auxiliar de açougue', 'Auxiliar de limpeza', 'Outros',
];
const PLANS = {
  mensal: { label: 'Mensal', months: 1, priceKey: 'price_monthly_cents' },
  trimestral: { label: 'Trimestral', months: 3, priceKey: 'price_quarterly_cents' },
  anual: { label: 'Anual', months: 12, priceKey: 'price_yearly_cents' },
};

// ---------- utilidades ----------
const now = () => new Date();
const iso = (d) => d.toISOString();
const digits = (s) => String(s || '').replace(/\D/g, '');
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return salt + ':' + hash;
}
function checkPassword(pw, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(String(pw), salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(test));
}
async function newSession(res, kind, refId) {
  const token = crypto.randomBytes(32).toString('hex');
  await db.run('INSERT INTO sessions(token,kind,ref_id,created_at) VALUES(?,?,?,?)', token, kind, refId, iso(now()));
  res.setHeader('Set-Cookie', `lv_session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${60 * 60 * 24 * 30}`);
  return token;
}
async function sessionOf(req) {
  const m = /(?:^|;\s*)lv_session=([a-f0-9]+)/.exec(req.headers.cookie || '');
  if (!m) return null;
  return await db.get('SELECT * FROM sessions WHERE token=?', m[1]) || null;
}
async function marketAccess(market) {
  if (!market) return { active: false, trial: false, trialDaysLeft: 0, planExpires: null };
  const t = now();
  const trialActive = market.trial_end && new Date(market.trial_end) > t;
  const sub = await db.get("SELECT * FROM subscriptions WHERE market_id=? AND status='confirmed' AND expires_at>? ORDER BY expires_at DESC", market.id, iso(t));
  return {
    active: !!(trialActive || sub),
    trial: !!trialActive && !sub,
    trialDaysLeft: trialActive ? Math.max(1, Math.ceil((new Date(market.trial_end) - t) / 86400000)) : 0,
    trialEnd: market.trial_end,
    planExpires: sub ? sub.expires_at : null,
    plan: sub ? sub.plan : null,
  };
}
async function publicMarket(m, withAccess) {
  if (!m) return null;
  const out = { id: m.id, name: m.name, city: m.city, uf: m.uf, responsible: m.responsible, whatsapp: m.whatsapp, email: m.email, cnpj: m.cnpj };
  if (withAccess) out.access = await marketAccess(m);
  return out;
}
function publicWorker(w, showPhone) {
  return {
    id: w.id, name: w.name, city: w.city, uf: w.uf, sector: w.sector, role: w.role,
    hasExperience: !!w.has_experience, experienceTime: w.experience_time, shift: w.shift,
    about: w.about, whatsapp: showPhone ? w.whatsapp : null,
  };
}

// ---------- diárias ----------
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
async function acceptedCount(shiftId) {
  const r = await db.get("SELECT COUNT(*) c FROM shift_applications WHERE shift_id=? AND status='aceita'", shiftId);
  return Number(r.c);
}
async function publicShift(s, workerId) {
  const accepted = await acceptedCount(s.id);
  let myStatus = null;
  if (workerId) {
    const a = await db.get('SELECT status FROM shift_applications WHERE shift_id=? AND worker_id=?', s.id, workerId);
    myStatus = a ? a.status : null;
  }
  return {
    id: s.id, marketId: s.market_id, marketName: s.market_name || null,
    role: s.role, date: s.date, startTime: s.start_time, endTime: s.end_time,
    amountCents: Number(s.amount_cents), city: s.city, uf: s.uf,
    neighborhood: s.neighborhood, spots: Number(s.spots), accepted,
    spotsLeft: Math.max(0, Number(s.spots) - accepted),
    description: s.description, active: !!s.active, myStatus,
  };
}

// ---------- Pix (BR Code / copia e cola) ----------
function pixField(id, value) { return id + String(value.length).padStart(2, '0') + value; }
function crc16(str) {
  let crc = 0xFFFF;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xFFFF;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
function pixPayload(amountCents, txid) {
  const key = setting('pix_key');
  const name = (setting('receiver_name') || 'LIDER VAREJO').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().slice(0, 25);
  const city = (setting('receiver_city') || 'BRASIL').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().slice(0, 15);
  const amount = (amountCents / 100).toFixed(2);
  const merchantAccount = pixField('00', 'br.gov.bcb.pix') + pixField('01', key);
  let payload = pixField('00', '01') + pixField('26', merchantAccount) + pixField('52', '0000')
    + pixField('53', '986') + pixField('54', amount) + pixField('58', 'BR')
    + pixField('59', name) + pixField('60', city)
    + pixField('62', pixField('05', (txid || 'LIDERVAREJO').replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || 'LIDERVAREJO'))
    + '6304';
  return payload + crc16(payload);
}

// ---------- HTTP ----------
function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch { resolve({}); } });
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8' };
function serveStatic(req, res, urlPath) {
  const file = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
  const full = path.join(__dirname, 'public', file);
  if (!full.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404); return res.end('Não encontrado');
  }
  const headers = { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' };
  // Service worker e manifest sempre frescos, para o app atualizar sem travar.
  if (file === 'sw.js' || file === 'manifest.webmanifest') headers['Cache-Control'] = 'no-cache';
  if (file === 'sw.js') headers['Service-Worker-Allowed'] = '/';
  res.writeHead(200, headers);
  fs.createReadStream(full).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  try {
    if (!p.startsWith('/api/')) return serveStatic(req, res, p);
    const body = req.method === 'POST' ? await readBody(req) : {};
    const session = await sessionOf(req);
    const myMarket = session && session.kind === 'market'
      ? await db.get('SELECT * FROM markets WHERE id=?', session.ref_id) : null;
    const myWorker = session && session.kind === 'worker'
      ? await db.get('SELECT * FROM workers WHERE id=?', session.ref_id) : null;
    const isAdmin = session && session.kind === 'admin';

    // ---- públicos ----
    if (p === '/api/bootstrap' && req.method === 'GET') {
      return sendJson(res, 200, {
        sectors: SECTORS,
        shiftRoles: SHIFT_ROLES,
        plans: Object.entries(PLANS).map(([id, pl]) => ({ id, label: pl.label, months: pl.months, priceCents: Number(setting(pl.priceKey)) })),
        pix: { keyDisplay: setting('pix_key_display'), bank: setting('pix_bank') },
        adminWhatsapp: setting('admin_whatsapp'),
        me: {
          kind: session ? session.kind : null,
          market: await publicMarket(myMarket, true),
          worker: myWorker ? publicWorker(myWorker, true) : null,
          admin: !!isAdmin,
        },
        counts: {
          markets: Number((await db.get('SELECT COUNT(*) c FROM markets')).c),
          workers: Number((await db.get('SELECT COUNT(*) c FROM workers')).c),
          vacancies: Number((await db.get('SELECT COUNT(*) c FROM vacancies WHERE active=1')).c),
          shifts: Number((await db.get('SELECT COUNT(*) c FROM shifts WHERE active=1 AND date>=?', todayStr())).c),
        },
      });
    }
    if (p === '/api/workers' && req.method === 'GET') {
      const q = url.searchParams;
      let rows = await db.all('SELECT * FROM workers ORDER BY id DESC');
      const f = (key, fn) => { const v = q.get(key); if (v) rows = rows.filter((r) => fn(r, v)); };
      f('sector', (r, v) => r.sector === v);
      f('role', (r, v) => r.role === v);
      f('city', (r, v) => (r.city || '').toLowerCase().includes(v.toLowerCase()));
      f('shift', (r, v) => r.shift === v);
      f('experience', (r, v) => v === 'com' ? !!r.has_experience : !r.has_experience);
      f('search', (r, v) => (r.name + ' ' + r.role + ' ' + r.sector).toLowerCase().includes(v.toLowerCase()));
      const showPhone = isAdmin || (myMarket && (await marketAccess(myMarket)).active);
      return sendJson(res, 200, { workers: rows.map((w) => publicWorker(w, showPhone)), phoneVisible: !!showPhone });
    }
    if (p === '/api/vacancies' && req.method === 'GET') {
      const rows = await db.all(`SELECT v.*, m.name AS market_name FROM vacancies v
        JOIN markets m ON m.id=v.market_id WHERE v.active=1 ORDER BY v.id DESC`);
      return sendJson(res, 200, { vacancies: rows });
    }

    // ---- diárias por demanda ----
    if (p === '/api/diarias' && req.method === 'GET') {
      const q = url.searchParams;
      let rows = await db.all(`SELECT s.*, m.name AS market_name FROM shifts s
        JOIN markets m ON m.id=s.market_id
        WHERE s.active=1 AND s.date>=? ORDER BY s.date ASC, s.start_time ASC, s.id DESC`, todayStr());
      if (q.get('role')) rows = rows.filter((r) => r.role === q.get('role'));
      if (q.get('city')) rows = rows.filter((r) => (r.city || '').toLowerCase().includes(q.get('city').toLowerCase()));
      const shifts = [];
      for (const r of rows) shifts.push(await publicShift(r, myWorker ? myWorker.id : null));
      return sendJson(res, 200, { shifts });
    }
    if (p === '/api/diarias' && req.method === 'POST') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado para publicar uma diária.' });
      const { role, date, startTime, endTime, neighborhood, description } = body;
      const amountCents = body.amountCents != null
        ? Math.round(Number(body.amountCents))
        : Math.round(Number(String(body.amount || '').replace(',', '.')) * 100);
      const spots = Math.min(50, Math.max(1, parseInt(body.spots, 10) || 1));
      if (!SHIFT_ROLES.includes(role)) return sendJson(res, 400, { error: 'Escolha a função da diária.' });
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || date < todayStr())
        return sendJson(res, 400, { error: 'Escolha uma data de hoje em diante.' });
      if (!/^\d{2}:\d{2}$/.test(startTime || '') || !/^\d{2}:\d{2}$/.test(endTime || ''))
        return sendJson(res, 400, { error: 'Informe o horário de início e de fim.' });
      if (!amountCents || amountCents <= 0) return sendJson(res, 400, { error: 'Informe o valor da diária.' });
      const info = await db.run(`INSERT INTO shifts(market_id,role,date,start_time,end_time,amount_cents,city,uf,neighborhood,spots,description,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`, myMarket.id, role, date, startTime, endTime,
        amountCents, body.city || myMarket.city, body.uf || myMarket.uf, neighborhood || '', spots,
        description || '', iso(now()));
      const shift = await db.get('SELECT * FROM shifts WHERE id=?', info.id);
      shift.market_name = myMarket.name;
      return sendJson(res, 200, { ok: true, shift: await publicShift(shift, null) });
    }
    const mCandidatar = /^\/api\/diarias\/(\d+)\/candidatar$/.exec(p);
    if (mCandidatar && req.method === 'POST') {
      if (!myWorker) return sendJson(res, 401, { error: 'Cadastre-se como trabalhador para pegar diárias.' });
      const shift = await db.get('SELECT * FROM shifts WHERE id=? AND active=1', Number(mCandidatar[1]));
      if (!shift || shift.date < todayStr()) return sendJson(res, 404, { error: 'Essa diária não está mais disponível.' });
      const existing = await db.get('SELECT * FROM shift_applications WHERE shift_id=? AND worker_id=?', shift.id, myWorker.id);
      if (existing) return sendJson(res, 200, { ok: true, already: true, status: existing.status });
      if ((await acceptedCount(shift.id)) >= Number(shift.spots))
        return sendJson(res, 409, { error: 'As vagas dessa diária já foram preenchidas.' });
      await db.run('INSERT INTO shift_applications(shift_id,worker_id,status,created_at) VALUES(?,?,?,?)',
        shift.id, myWorker.id, 'pendente', iso(now()));
      return sendJson(res, 200, { ok: true, status: 'pendente' });
    }
    const mCancelar = /^\/api\/diarias\/(\d+)\/cancelar$/.exec(p);
    if (mCancelar && req.method === 'POST') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado.' });
      const shift = await db.get('SELECT * FROM shifts WHERE id=? AND market_id=?', Number(mCancelar[1]), myMarket.id);
      if (!shift) return sendJson(res, 404, { error: 'Diária não encontrada.' });
      await db.run('UPDATE shifts SET active=0 WHERE id=?', shift.id);
      return sendJson(res, 200, { ok: true });
    }
    // Agenda do trabalhador: candidaturas dele (pendentes, aceitas, recusadas).
    if (p === '/api/minha-agenda' && req.method === 'GET') {
      if (!myWorker) return sendJson(res, 401, { error: 'Entre como trabalhador para ver sua agenda.' });
      const rows = await db.all(`SELECT a.id AS application_id, a.status, s.*, m.name AS market_name, m.whatsapp AS market_whatsapp
        FROM shift_applications a JOIN shifts s ON s.id=a.shift_id JOIN markets m ON m.id=s.market_id
        WHERE a.worker_id=? ORDER BY s.date ASC, s.start_time ASC`, myWorker.id);
      const agenda = [];
      for (const r of rows) {
        const shift = await publicShift(r, myWorker.id);
        agenda.push({
          applicationId: r.application_id, status: r.status, shift,
          marketWhatsapp: r.status === 'aceita' ? r.market_whatsapp : null,
        });
      }
      return sendJson(res, 200, { agenda });
    }
    // Diárias que o mercado publicou, com os candidatos de cada uma.
    if (p === '/api/diarias/publicadas' && req.method === 'GET') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado para ver suas diárias.' });
      const rows = await db.all('SELECT * FROM shifts WHERE market_id=? ORDER BY date DESC, id DESC', myMarket.id);
      const published = [];
      for (const r of rows) {
        r.market_name = myMarket.name;
        const apps = await db.all(`SELECT w.*, a.id AS application_id, a.status AS application_status
          FROM shift_applications a
          JOIN workers w ON w.id=a.worker_id WHERE a.shift_id=? ORDER BY a.id ASC`, r.id);
        published.push({
          shift: await publicShift(r, null),
          candidates: apps.map((a) => ({
            applicationId: a.application_id, status: a.application_status,
            // Telefone do candidato só aparece depois de aceitar.
            worker: publicWorker(a, a.application_status === 'aceita'),
          })),
        });
      }
      return sendJson(res, 200, { published });
    }
    const mDecidir = /^\/api\/diarias\/candidatura\/(\d+)\/decidir$/.exec(p);
    if (mDecidir && req.method === 'POST') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado.' });
      const decision = body.decision === 'aceita' ? 'aceita' : body.decision === 'recusada' ? 'recusada' : null;
      if (!decision) return sendJson(res, 400, { error: 'Decisão inválida.' });
      const appRow = await db.get(`SELECT a.*, s.market_id, s.spots FROM shift_applications a
        JOIN shifts s ON s.id=a.shift_id WHERE a.id=?`, Number(mDecidir[1]));
      if (!appRow || appRow.market_id !== myMarket.id) return sendJson(res, 404, { error: 'Candidatura não encontrada.' });
      if (decision === 'aceita' && appRow.status !== 'aceita'
          && (await acceptedCount(appRow.shift_id)) >= Number(appRow.spots))
        return sendJson(res, 409, { error: 'As vagas dessa diária já foram preenchidas.' });
      await db.run('UPDATE shift_applications SET status=?, decided_at=? WHERE id=?', decision, iso(now()), appRow.id);
      return sendJson(res, 200, { ok: true, status: decision });
    }

    // ---- cadastros e login ----
    if (p === '/api/register/market' && req.method === 'POST') {
      const { name, cnpj, city, uf, responsible, whatsapp, email, password } = body;
      if (!name || !city || !whatsapp || !password) return sendJson(res, 400, { error: 'Preencha nome do mercado, cidade, WhatsApp e senha.' });
      const wa = digits(whatsapp);
      const existing = await db.get("SELECT * FROM markets WHERE whatsapp=? OR (email<>'' AND email=?) OR (cnpj<>'' AND cnpj=?)", wa, email || '', digits(cnpj));
      if (existing && checkPassword(password, existing.password_hash)) {
        await newSession(res, 'market', existing.id);
        return sendJson(res, 200, { ok: true, market: await publicMarket(existing, true), returning: true });
      }
      if (existing) return sendJson(res, 409, { error: 'Já existe um mercado cadastrado com esse WhatsApp/e-mail/CNPJ. Faça login com sua senha.' });
      // Um teste grátis por mercado: só quem nunca se cadastrou ganha o mês grátis.
      const trialStart = now();
      const trialEnd = new Date(trialStart.getTime() + 30 * 86400000);
      const info = await db.run(`INSERT INTO markets(name,cnpj,city,uf,responsible,whatsapp,email,password_hash,trial_start,trial_end,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?) RETURNING id`, name, digits(cnpj), city, uf || '', responsible || '', wa, email || '',
        hashPassword(password), iso(trialStart), iso(trialEnd), iso(now()));
      const market = await db.get('SELECT * FROM markets WHERE id=?', info.id);
      await newSession(res, 'market', market.id);
      return sendJson(res, 200, { ok: true, market: await publicMarket(market, true), trial: true });
    }
    if (p === '/api/register/worker' && req.method === 'POST') {
      const { name, city, uf, whatsapp, email, password, sector, role, hasExperience, experienceTime, shift, about } = body;
      if (!name || !city || !whatsapp || !password || !sector || !role)
        return sendJson(res, 400, { error: 'Preencha nome, cidade, WhatsApp, senha, setor e função.' });
      const wa = digits(whatsapp);
      const existing = await db.get('SELECT * FROM workers WHERE whatsapp=?', wa);
      if (existing) {
        if (!checkPassword(password, existing.password_hash))
          return sendJson(res, 409, { error: 'Já existe cadastro com esse WhatsApp. Faça login com sua senha.' });
        await db.run(`UPDATE workers SET name=?,city=?,uf=?,email=?,sector=?,role=?,has_experience=?,experience_time=?,shift=?,about=? WHERE id=?`, name, city, uf || '', email || '', sector, role, hasExperience ? 1 : 0, experienceTime || '', shift || '', about || '', existing.id);
        await newSession(res, 'worker', existing.id);
        return sendJson(res, 200, { ok: true, updated: true });
      }
      const info = await db.run(`INSERT INTO workers(name,city,uf,whatsapp,email,password_hash,sector,role,has_experience,experience_time,shift,about,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`, name, city, uf || '', wa, email || '', hashPassword(password),
        sector, role, hasExperience ? 1 : 0, experienceTime || '', shift || '', about || '', iso(now()));
      await newSession(res, 'worker', info.id);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/login' && req.method === 'POST') {
      const wa = digits(body.whatsapp);
      const market = await db.get('SELECT * FROM markets WHERE whatsapp=?', wa);
      if (market && checkPassword(body.password, market.password_hash)) {
        await newSession(res, 'market', market.id);
        return sendJson(res, 200, { ok: true, kind: 'market', market: await publicMarket(market, true) });
      }
      const worker = await db.get('SELECT * FROM workers WHERE whatsapp=?', wa);
      if (worker && checkPassword(body.password, worker.password_hash)) {
        await newSession(res, 'worker', worker.id);
        return sendJson(res, 200, { ok: true, kind: 'worker' });
      }
      return sendJson(res, 401, { error: 'WhatsApp ou senha não conferem.' });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      if (session) await db.run('DELETE FROM sessions WHERE token=?', session.token);
      res.setHeader('Set-Cookie', 'lv_session=; HttpOnly; Path=/; Max-Age=0');
      return sendJson(res, 200, { ok: true });
    }

    // ---- mercado logado ----
    if (p === '/api/vacancies' && req.method === 'POST') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado para publicar uma vaga.' });
      const { title, sector, role, shift, experienceRequired, description } = body;
      if (!title || !sector || !role) return sendJson(res, 400, { error: 'Preencha título, setor e função da vaga.' });
      const info = await db.run(`INSERT INTO vacancies(market_id,title,sector,role,city,uf,shift,experience_required,description,created_at)
        VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING id`, myMarket.id, title, sector, role, myMarket.city, myMarket.uf,
        shift || '', experienceRequired || '', description || '', iso(now()));
      return sendJson(res, 200, { ok: true, id: info.id });
    }
    if (p === '/api/checkout' && req.method === 'POST') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado para assinar um plano.' });
      const plan = PLANS[body.plan];
      if (!plan) return sendJson(res, 400, { error: 'Plano inválido.' });
      const amountCents = Number(setting(plan.priceKey));
      let sub = await db.get("SELECT * FROM subscriptions WHERE market_id=? AND plan=? AND status='pending' ORDER BY id DESC", myMarket.id, body.plan);
      if (!sub) {
        const info = await db.run(`INSERT INTO subscriptions(market_id,plan,amount_cents,status,created_at)
          VALUES(?,?,?,'pending',?) RETURNING id`, myMarket.id, body.plan, amountCents, iso(now()));
        sub = await db.get('SELECT * FROM subscriptions WHERE id=?', info.id);
      }
      const payload = pixPayload(amountCents, 'LV' + sub.id);
      let qrDataUrl = null;
      if (QRCode) { try { qrDataUrl = await QRCode.toDataURL(payload, { width: 320, margin: 2 }); } catch (e) { /* segue sem QR */ } }
      return sendJson(res, 200, {
        ok: true, subscriptionId: sub.id, plan: body.plan, planLabel: plan.label,
        amountCents, pixPayload: payload, qrDataUrl,
        pixKeyDisplay: setting('pix_key_display'), pixBank: setting('pix_bank'),
      });
    }
    if (p === '/api/checkout/paid' && req.method === 'POST') {
      if (!myMarket) return sendJson(res, 401, { error: 'Entre como mercado.' });
      const sub = await db.get("SELECT * FROM subscriptions WHERE id=? AND market_id=? AND status='pending'", body.subscriptionId, myMarket.id);
      if (!sub) return sendJson(res, 404, { error: 'Assinatura não encontrada.' });
      await db.run('UPDATE subscriptions SET paid_claimed_at=? WHERE id=?', iso(now()), sub.id);
      return sendJson(res, 200, { ok: true, status: 'aguardando confirmação' });
    }

    // ---- trabalhador logado ----
    if (p === '/api/interest' && req.method === 'POST') {
      if (!myWorker) return sendJson(res, 401, { error: 'Cadastre-se como trabalhador para demonstrar interesse.' });
      try {
        await db.run('INSERT INTO interests(vacancy_id,worker_id,created_at) VALUES(?,?,?)', body.vacancyId, myWorker.id, iso(now()));
      } catch (e) { return sendJson(res, 200, { ok: true, already: true }); }
      return sendJson(res, 200, { ok: true });
    }

    // ---- administrador ----
    if (p === '/api/admin/login' && req.method === 'POST') {
      if (String(body.password || '') !== ADMIN_PASSWORD)
        return sendJson(res, 401, { error: 'Senha do administrador incorreta.' });
      await newSession(res, 'admin', 0);
      return sendJson(res, 200, { ok: true });
    }
    if (p.startsWith('/api/admin/')) {
      if (!isAdmin) return sendJson(res, 401, { error: 'Acesso restrito ao administrador.' });
      if (p === '/api/admin/overview' && req.method === 'GET') {
        const markets = await Promise.all((await db.all('SELECT * FROM markets ORDER BY id DESC'))
          .map(async (m) => ({ ...(await publicMarket(m, true)), createdAt: m.created_at })));
        const workers = (await db.all('SELECT * FROM workers ORDER BY id DESC'))
          .map((w) => publicWorker(w, true));
        const subscriptions = await db.all(`SELECT s.*, m.name AS market_name FROM subscriptions s
          JOIN markets m ON m.id=s.market_id ORDER BY s.id DESC`);
        const settings = {};
        for (const r of await db.all('SELECT * FROM settings')) settings[r.key] = r.value;
        return sendJson(res, 200, { markets, workers, subscriptions, settings });
      }
      if (p === '/api/admin/subscription/confirm' && req.method === 'POST') {
        const sub = await db.get('SELECT * FROM subscriptions WHERE id=?', body.id);
        if (!sub) return sendJson(res, 404, { error: 'Assinatura não encontrada.' });
        const months = (PLANS[sub.plan] || {}).months || 1;
        const base = Math.max(Date.now(), sub.expires_at ? new Date(sub.expires_at).getTime() : 0);
        const expires = new Date(base); expires.setMonth(expires.getMonth() + months);
        await db.run("UPDATE subscriptions SET status='confirmed', confirmed_at=?, expires_at=? WHERE id=?", iso(now()), iso(expires), sub.id);
        return sendJson(res, 200, { ok: true, expiresAt: iso(expires) });
      }
      if (p === '/api/admin/subscription/cancel' && req.method === 'POST') {
        await db.run("UPDATE subscriptions SET status='cancelled' WHERE id=?", body.id);
        return sendJson(res, 200, { ok: true });
      }
      if (p === '/api/admin/market/trial' && req.method === 'POST') {
        const m = await db.get('SELECT * FROM markets WHERE id=?', body.marketId);
        if (!m) return sendJson(res, 404, { error: 'Mercado não encontrado.' });
        if (body.action === 'end') {
          await db.run('UPDATE markets SET trial_end=? WHERE id=?', iso(now()), m.id);
        } else { // extend / grant: +7 dias a partir de hoje ou do fim atual
          const base = Math.max(Date.now(), m.trial_end ? new Date(m.trial_end).getTime() : 0);
          await db.run('UPDATE markets SET trial_start=COALESCE(trial_start,?), trial_end=? WHERE id=?', iso(now()), iso(new Date(base + 7 * 86400000)), m.id);
        }
        const updated = await db.get('SELECT * FROM markets WHERE id=?', m.id);
        return sendJson(res, 200, { ok: true, market: await publicMarket(updated, true) });
      }
      if (p === '/api/admin/settings' && req.method === 'POST') {
        const allowed = Object.keys(DEFAULT_SETTINGS);
        for (const k of allowed) {
          if (body[k] !== undefined && body[k] !== '')
            await db.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(body[k]));
        }
        if (body.pix_key) { // mantém a exibição formatada se for CNPJ
          const d = digits(body.pix_key);
          if (d.length === 14) {
            const fmt = d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
            await db.run("UPDATE settings SET value=? WHERE key='pix_key_display'", fmt);
            await db.run("UPDATE settings SET value=? WHERE key='pix_key'", d);
          }
        }
        await loadSettings();
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { error: 'Rota não encontrada.' });
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: 'Erro interno do servidor.' });
  }
});

initDb().then(() => {
  server.listen(PORT, () => {
    console.log(`Líder Varejo rodando em http://localhost:${PORT} (banco: ${USE_PG ? 'PostgreSQL externo' : 'SQLite local'})`);
    if (ADMIN_PASSWORD === 'troque-esta-senha')
      console.warn('ATENÇÃO: defina a variável ADMIN_PASSWORD com uma senha forte antes de publicar.');
  });
}).catch((err) => {
  console.error('Erro ao conectar no banco de dados:', err.message || err.code || err);
  if (USE_PG) console.error('Confira se a variável DATABASE_URL está correta (copiada do Neon/Supabase).');
  process.exit(1);
});
