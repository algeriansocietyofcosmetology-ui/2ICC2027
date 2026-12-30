/*
 * API — Portail ASCo (même projet que le congrès ICC 2027).
 * Base partagée : chaque collection du portail est un hash Redis (id → JSON) ; settings, pages, traductions sont des clés.
 * Les visiteurs lisent le contenu public (GET ?public=1, mis en cache 30 s) ; les membres lisent en plus leurs propres données ;
 * l'équipe (rôles) lit et écrit selon ses droits. Les écritures arrivent par lots (ascoSync) et sont contrôlées ici, élément par élément.
 * Connexion unique : le compte « admin » + ADMIN_PASSWORD (même mot de passe que l'administration du congrès) est super admin,
 * et l'administration du portail ouvre celles du congrès sans nouvelle saisie.
 */
const crypto = require('crypto');
const { Redis } = require('@upstash/redis');

const NS = (process.env.DB_PREFIX || 'icc27') + ':asco';
let _r; const db = () => _r || (_r = new Redis({ url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL, token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN }));
class UserError extends Error {}
const fail = m => { throw new UserError(m); };
const parse = s => { if (s == null) return null; if (typeof s === 'object') return s; try { return JSON.parse(s); } catch (e) { return null; } };
const hObj = h => h || {};
const today = () => new Date().toISOString().slice(0, 10);

const COLS = ['users', 'members', 'memberships', 'companies', 'finances', 'articles', 'points', 'payments', 'registrations', 'certificates', 'events', 'news', 'documents', 'videos', 'albums', 'publications', 'partners', 'board', 'speakers', 'categories', 'notifications', 'newsletter', 'messages', 'auditLogs'];
const OBJS = ['settings', 'pages', 'translations', 'meta'];
const kc = c => `${NS}:c:${c}`, ko = o => `${NS}:o:${o}`, kb = id => `${NS}:b:${id}`, KEMAIL = `${NS}:email`;

/* Droits de l'équipe : module → collections (miroir de MODULES / ROLES du portail) */
const MODCOLS = { points: ['points'], journal: ['articles', 'pages'], finance: ['finances'], bilan: [], companies: ['companies', 'payments'], requests: ['memberships', 'members'], members: ['members', 'memberships'], payments: ['payments', 'memberships'], categories: ['categories'], events: ['events'], registrations: ['registrations'], certificates: ['certificates'], speakers: ['speakers'],
  news: ['news'], documents: ['documents'], publications: ['publications'], videos: ['videos'], albums: ['albums'], partners: ['partners'], board: ['board'], content: ['pages'], notifications: ['notifications'], newsletter: ['newsletter'], messages: ['messages'],
  settings: ['settings', 'meta'], translations: ['translations'], users: ['users'], audit: ['auditLogs'], backup: COLS.concat(OBJS) };
const ROLEMODS = { treasurer: ['dashboard', 'finance'], secretary: ['dashboard', 'bilan', 'mailing'], training: ['dashboard', 'events', 'registrations', 'certificates', 'speakers', 'documents', 'notifications', 'icc'], events: ['dashboard', 'events', 'registrations', 'certificates', 'speakers', 'partners', 'albums', 'videos', 'documents', 'notifications', 'icc'],
  communication: ['dashboard', 'mailing', 'journal', 'news', 'videos', 'albums', 'publications', 'partners', 'content', 'board', 'newsletter', 'messages', 'notifications', 'translations'] };
const STAFF = ['super_admin', 'admin', 'training', 'events', 'communication', 'treasurer', 'secretary'];
const FIN_ROLES = ['super_admin', 'treasurer'];
/* Matrice des permissions modifiable par le super admin (settings.rolePerms) ; à défaut, ROLEMODS */
let ROLE_OVR = null;
const roleMods = r => (ROLE_OVR && Array.isArray(ROLE_OVR[r])) ? ROLE_OVR[r] : (ROLEMODS[r] || []);
const finRole = r => r === 'super_admin' || (ROLE_OVR && Array.isArray(ROLE_OVR[r]) ? ROLE_OVR[r].includes('finance') : FIN_ROLES.includes(r));
function staffCan(role, col) {
  if (col === 'finances') return finRole(role);
  if (role === 'super_admin') return true;
  if (role === 'admin' && !(ROLE_OVR && Array.isArray(ROLE_OVR.admin))) return true; // « users » contrôlé à part (comptes membres seulement)
  if (role === 'admin' && col === 'settings') return roleMods('admin').includes('settings') || roleMods('admin').includes('content');
  return roleMods(role).some(m => (MODCOLS[m] || []).includes(col));
}

/* Jetons signés (8 h) */
const secret = () => process.env.SESSION_SECRET || ('asco:' + (process.env.ADMIN_PASSWORD || ''));
const sign = p => crypto.createHmac('sha256', secret()).update('asco|' + p).digest('base64url');
const makeToken = o => { const p = Buffer.from(JSON.stringify({ ...o, exp: Date.now() + 8 * 3600e3 })).toString('base64url'); return p + '.' + sign(p); };
function session(token) {
  if (!token) return null; const [p, s] = String(token).split('.'); if (!p || !s) return null;
  const a = Buffer.from(sign(p)), b = Buffer.from(s); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const o = parse(Buffer.from(p, 'base64url').toString()); if (!o || Date.now() > o.exp) return null; return o;
}
const isStaff = s => !!s && STAFF.includes(s.role);
const ROOT = { id: 'u-root', email: 'admin', role: 'super_admin', active: true };

/* Mots de passe : scrypt côté serveur */
const hashPw = pw => { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex'); };
const checkPw = (pw, ph) => { if (!ph || !ph.includes(':')) return false; const [salt, h] = ph.split(':'); const x = crypto.scryptSync(String(pw), salt, 32); const y = Buffer.from(h, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const pwOk = p => typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
const cleanUser = u => { if (!u) return u; const o = { ...u }; delete o.ph; delete o.hash; delete o.salt; delete o._pwd; return o; };

async function rateLimit(ip, bucket, max, sec) {
  const k = `${NS}:rl:${bucket}:${ip}`; const n = await db().incr(k); if (n === 1) await db().expire(k, sec); if (n > max) fail('Trop de tentatives. Réessayez dans quelques minutes.');
}

/* ---- Points fidélité : barème, niveaux, avantages, calcul du solde (code identique côté navigateur et serveur) ---- */
const POINTS_DEF = { enabled: true,
  rules: { signup: 50, adhesion: 200, renouvellement: 150, presence: 50, events: { congres: 300, formation: 100, workshop: 80, journee: 60, conference: 50, table_ronde: 40, webinar: 30 } },
  levels: [{ name: 'Membre', min: 0, perks: 'Accès à l’espace membre et aux tarifs membres.' }, { name: 'Bronze', min: 500, perks: 'Priorité d’inscription aux formations à places limitées.' },
    { name: 'Argent', min: 1500, perks: 'Avantages Bronze + accès aux webinaires et documents réservés.' }, { name: 'Or', min: 3000, perks: 'Avantages Argent + places réservées aux conférences et mention dans le rapport annuel.' },
    { name: 'Platine', min: 6000, perks: 'Avantages Or + invitation aux dîners officiels et aux comités scientifiques.' }],
  rewards: [{ id: 'rw-web', name: 'Webinaire payant offert', cost: 300, desc: 'Une inscription gratuite à un webinaire payant de l’ASCo.', active: true },
    { id: 'rw-guide', name: 'Guide ou document imprimé de l’ASCo', cost: 400, desc: 'Un guide, un recueil de recommandations ou un document imprimé, remis lors d’un événement.', active: true },
    { id: 'rw-f20', name: 'Réduction de 20 % sur une formation', cost: 500, desc: 'À valoir sur une formation au choix.', active: true },
    { id: 'rw-form', name: 'Formation offerte', cost: 1200, desc: 'Une inscription gratuite à une formation au choix (selon les places disponibles).', active: true },
    { id: 'rw-cot', name: 'Cotisation annuelle à moitié prix', cost: 1500, desc: '50 % de réduction sur le renouvellement de l’adhésion.', active: true },
    { id: 'rw-icc', name: 'Inscription au congrès ICC offerte', cost: 3000, desc: 'Une inscription gratuite au congrès international de l’ASCo.', active: true }] };
function pointsCfg(st) { const p = (st && st.points) || {}; return { ...POINTS_DEF, ...p, rules: { ...POINTS_DEF.rules, ...(p.rules || {}), events: { ...POINTS_DEF.rules.events, ...((p.rules || {}).events || {}) } },
  levels: Array.isArray(p.levels) && p.levels.length ? p.levels.slice().sort((a, b) => (+a.min || 0) - (+b.min || 0)) : POINTS_DEF.levels, rewards: Array.isArray(p.rewards) ? p.rewards : POINTS_DEF.rewards }; }
function pointsLedger(D, uid, cfg) { const R = cfg.rules, out = [], u = (D.users || []).find(x => x.id === uid) || {}, mb = (D.members || []).find(x => x.userId === uid) || {};
  const created = u.createdAt || mb.createdAt; if (+R.signup) out.push({ date: String(created || '').slice(0, 10), label: 'Création du compte', pts: +R.signup, kind: 'gain' });
  (D.memberships || []).filter(m => m.userId === uid && m.validatedAt && ['validee', 'expiree', 'suspendue'].includes(m.status)).forEach(m => { const ren = m.type === 'renouvellement'; const v = +(ren ? R.renouvellement : R.adhesion) || 0;
    if (v) out.push({ date: String(m.validatedAt).slice(0, 10), label: ren ? 'Renouvellement de l’adhésion' : 'Adhésion validée', pts: v, kind: 'gain' }); });
  (D.registrations || []).filter(r => r.userId === uid && r.status === 'confirmee').forEach(r => { const e = (D.events || []).find(x => x.id === r.eventId); if (!e || e.published === false) return;
    const paidOK = !(+r.amount) || ['paye', 'exonere', 'gratuit'].includes(r.payStatus || ''); if (!paidOK) return;
    const base = e.points !== undefined && e.points !== null && e.points !== '' && isFinite(+e.points) ? +e.points : +((R.events || {})[e.type] || 0);
    const t = (e.title && (e.title.fr || e.title.en)) || e.title || 'Événement'; if (base) out.push({ date: String(e.date || r.date || '').slice(0, 10), label: 'Inscription : ' + t, pts: base, kind: 'gain' });
    if (r.present && +R.presence) out.push({ date: String(e.date || '').slice(0, 10), label: 'Présence : ' + t, pts: +R.presence, kind: 'gain' }); });
  (D.points || []).filter(x => x.userId === uid && x.status !== 'refuse').forEach(x => out.push({ date: String(x.at || '').slice(0, 10), label: x.label || (x.kind === 'redeem' ? 'Avantage utilisé' : 'Ajustement'), pts: +x.amount || 0, kind: x.kind, status: x.status, id: x.id }));
  out.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const earned = out.filter(x => x.kind === 'gain' || (x.kind === 'adjust' && x.pts > 0)).reduce((t, x) => t + x.pts, 0), balance = out.reduce((t, x) => t + x.pts, 0);
  const lv = cfg.levels.filter(l => earned >= (+l.min || 0)).pop() || cfg.levels[0], next = cfg.levels.find(l => (+l.min || 0) > earned) || null;
  return { items: out, earned, balance, spent: earned - balance, level: lv, next }; }

/* Lecture de toute la base */
async function readAll() {
  const p = db().pipeline(); COLS.forEach(c => p.hgetall(kc(c))); OBJS.forEach(o => p.get(ko(o)));
  p.get(`${NS}:visits`); p.get(`${NS}:app:installs`); p.get(`${NS}:app:launches`); p.hgetall(`${NS}:app:plat`);
  const r = await p.exec(); const D = {};
  COLS.forEach((c, i) => { D[c] = Object.values(hObj(r[i])).map(parse).filter(Boolean); });
  OBJS.forEach((o, i) => { D[o] = parse(r[COLS.length + i]) || (o === 'translations' ? { fr: {}, en: {}, ar: {} } : null); });
  if (D.settings) D.settings.visits = +r[COLS.length + OBJS.length] || 0;
  ROLE_OVR = (D.settings && D.settings.rolePerms && typeof D.settings.rolePerms === 'object') ? D.settings.rolePerms : null;
  if (D.settings) { const a = r.slice(COLS.length + OBJS.length + 1); D.settings.appStats = { installs: +a[0] || 0, launches: +a[1] || 0, platforms: hObj(a[2]) }; }
  return D;
}
const activeMember = (D, uid) => D.memberships.some(m => m.userId === uid && m.status === 'validee' && (m.end || '') >= today());
function viewFor(D, s) {
  if (isStaff(s)) { const o = { ...D, users: D.users.map(cleanUser) }; if (!finRole(s.role)) o.finances = []; return o; }
  const uid = s && s.uid, mine = x => uid && x.userId === uid, act = uid && activeMember(D, uid);
  const regCount = {}; D.registrations.forEach(r => { if (r.status === 'confirmee') regCount[r.eventId] = (regCount[r.eventId] || 0) + 1; });
  const pub = x => x.published !== false;
  const out = {
    settings: D.settings, pages: D.pages, translations: D.translations, meta: D.meta,
    events: D.events.filter(pub).map(e => ({ ...e, _reg: regCount[e.id] || 0 })), news: D.news.filter(pub), articles: D.articles.filter(pub), videos: D.videos, albums: D.albums, publications: D.publications,
    partners: D.partners, board: D.board, speakers: D.speakers, categories: D.categories.filter(c => c.active !== false),
    documents: D.documents.filter(d => d.visibility !== 'admins').map(d => (d.visibility === 'public' || (d.visibility === 'members' && act)) ? d : { ...d, file: d.file ? { name: d.file.name } : undefined }),
    users: [], members: [], memberships: [], companies: [], finances: [], payments: [], registrations: [], certificates: [], notifications: [], newsletter: [], messages: [], auditLogs: [], points: []
  };
  const listed = D.members.filter(m => m.privacy && m.privacy.listed && !mine(m));
  out.members = listed.map(m => { const o = { id: m.id, userId: m.userId, title: m.title, firstName: m.firstName, lastName: m.lastName, tags: m.tags, privacy: m.privacy }; (m.privacy.fields || []).forEach(f => { if (f in m) o[f] = m[f]; }); return o; });
  const listedIds = new Set(listed.map(m => m.userId));
  out.memberships = D.memberships.filter(m => listedIds.has(m.userId) && m.status === 'validee').map(m => ({ id: m.id, userId: m.userId, status: m.status, start: m.start, end: m.end, categoryId: m.categoryId }));
  if (uid) {
    const u = D.users.find(x => x.id === uid); if (u) out.users.push(cleanUser(u));
    out.members.push(...D.members.filter(mine)); out.memberships.push(...D.memberships.filter(mine));
    ['payments', 'registrations', 'certificates', 'notifications', 'points'].forEach(c => { out[c] = (D[c] || []).filter(mine); });
  }
  return out;
}

/* Contrôle d'une écriture */
async function applyOps(s, ops, ctx) {
  if (!Array.isArray(ops) || ops.length > 400) fail('Lot invalide.');
  const D = await readAll(), rejected = [], role = s ? s.role : 'anon', uid = s && s.uid, fresh = [];
  const p = db().pipeline(); let n = 0;
  const get = (c, id) => D[c] && D[c].find(x => x.id === id);
  for (const op of ops) {
    const c = String(op.c || ''), id = op.id != null ? String(op.id).slice(0, 80) : null, del = !!op.del;
    let v = op.v && typeof op.v === 'object' ? op.v : null;
    const no = r => rejected.push({ c, id, reason: r });
    try {
      if (OBJS.includes(c)) {
        if (!v) { no('vide'); continue; }
        if (c === 'settings' && !(isStaff(s) && staffCan(role, 'settings'))) {
          const cur = D.settings || {}; const cnt = { ...(cur.counters || {}) }; Object.entries(v.counters || {}).forEach(([k, x]) => { if (/^[A-Z]{2,6}\d{4}$/.test(k) && Number.isFinite(+x)) cnt[k] = Math.max(+cnt[k] || 0, Math.min(+x, 1e6)); });
          D.settings = { ...cur, counters: cnt }; if (s && s.role === 'secretary' && v.bilanMoral && typeof v.bilanMoral === 'object') D.settings.bilanMoral = v.bilanMoral;
          p.set(ko('settings'), JSON.stringify(D.settings)); n++; continue;
        }
        if (!isStaff(s) || !staffCan(role, c) || (c === 'meta' && role !== 'super_admin')) { no('droits'); continue; }
        if (c === 'settings') { const cur = (D.settings || {}).counters || {}, cnt = { ...(v.counters || {}) }; Object.entries(cur).forEach(([k, x]) => { cnt[k] = Math.max(+cnt[k] || 0, +x || 0); }); v = { ...v, counters: cnt }; delete v.visits; delete v.pageviews; delete v.appStats; if (role !== 'super_admin') { if (D.settings && D.settings.rolePerms) v.rolePerms = D.settings.rolePerms; else delete v.rolePerms; } }
        const j = JSON.stringify(v); if (j.length > 900000) { no('trop volumineux'); continue; }
        p.set(ko(c), j); D[c] = v; n++; continue;
      }
      if (!COLS.includes(c) || !id || !/^[\w.-]{1,80}$/.test(id)) { no('collection'); continue; }
      const ex = get(c, id);
      if (v) { v = { ...v, id }; }
      let ok = false;
      if (c === 'auditLogs') { ok = del ? ['super_admin', 'admin'].includes(role) : !ex; if (ok && v) { v.email = s ? (s.email || 'admin') : 'visiteur'; v.userId = uid || null; v.at = v.at || new Date().toISOString(); } }
      else if (c === 'companies') {
        ok = isStaff(s) ? staffCan(role, c) : (!ex && !del && !!v); if (ok && isStaff(s) && v && ex && ex.keyHash) v.keyHash = ex.keyHash;
        if (ok && !isStaff(s)) { v.status = 'recue'; v.createdAt = new Date().toISOString(); delete v.paidAt; delete v.end; delete v.payProof; delete v.exempt; v.keyHash = v.accessKey ? crypto.createHash('sha256').update(String(v.accessKey)).digest('hex') : ''; delete v.accessKey; if (!Array.isArray(v.collaborators) || v.collaborators.length > 50) ok = false; }
      }
      else if (c === 'messages' || c === 'newsletter') { ok = isStaff(s) ? staffCan(role, c) : (!ex && !del); if (ok && !isStaff(s) && c === 'newsletter') { const em = String(v.email || '').toLowerCase().trim(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) || D.newsletter.some(x => x.email === em)) ok = false; else v.email = em; } }
      else if (c === 'users') {
        if (isStaff(s) && role === 'super_admin') ok = true;
        else if (isStaff(s) && role === 'admin') ok = (!ex || ex.role === 'member') && (!v || v.role === 'member');
        else if (!s) ok = !ex && !del && v && v.role === 'member' && !!v._pwd;
        else ok = ex && uid === id && !del; // un membre : sa dernière connexion seulement
        if (ok && v) {
          if (!isStaff(s) && s) v = { ...ex, lastLogin: v.lastLogin || ex.lastLogin };
          v.email = String(v.email || (ex && ex.email) || '').toLowerCase().trim();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { no('e-mail invalide'); continue; }
          const other = await db().hget(KEMAIL, v.email); if (other && other !== id) { no('e-mail déjà utilisé'); continue; }
          if (v._pwd) { if (!pwOk(v._pwd)) { no('mot de passe trop faible'); continue; } v.ph = hashPw(v._pwd); } else if (ex && ex.ph) v.ph = ex.ph;
          delete v._pwd; delete v.hash; delete v.salt;
          if (!s) Object.assign(v, { role: 'member', active: true });
          if (ex && ex.email && ex.email !== v.email) p.hdel(KEMAIL, ex.email);
          p.hset(KEMAIL, { [v.email]: id });
        }
        if (ok && del && ex) p.hdel(KEMAIL, ex.email || '');
      }
      else if (c === 'points') {
        if (isStaff(s)) ok = staffCan(role, c);
        else if (s && !del && !ex && v && v.userId === uid && v.kind === 'redeem') { const cfg = pointsCfg(D.settings), rw = (cfg.rewards || []).find(x => x.id === v.rewardId && x.active !== false);
          ok = !!rw && cfg.enabled !== false && pointsLedger(D, uid, cfg).balance >= (+rw.cost || 0);
          if (ok) { Object.assign(v, { amount: -(+rw.cost || 0), label: 'Avantage : ' + rw.name, status: 'demande', at: new Date().toISOString(), by: s.email }); (D.points = D.points || []).push(v); } }
      }
      else if (c === 'members') { ok = isStaff(s) ? staffCan(role, c) : (s && !del && v && v.userId === uid && (!ex || ex.userId === uid)); }
      else if (c === 'memberships') {
        if (isStaff(s)) ok = staffCan(role, c);
        else if (s) { const st = ['brouillon', 'envoyee']; ok = v ? (v.userId === uid && st.includes(v.status) && (!ex || (ex.userId === uid && st.includes(ex.status)))) : (del && ex && ex.userId === uid && ex.status === 'brouillon'); if (ok && v) { v.paid = false; delete v.number; delete v.validatedAt; } }
      }
      else if (c === 'registrations') {
        if (isStaff(s)) ok = staffCan(role, c);
        else if (s && !del && v && v.userId === uid && (!ex || ex.userId === uid) && ['confirmee', 'attente', 'annulee'].includes(v.status)) { ok = true; v.present = ex ? !!ex.present : false; const ev = get('events', v.eventId); if (!ev || ev.regOpen === false && !ex) ok = false;
          /* paiement : le membre ne peut que déclarer (en cours) ; seul le secrétariat valide */
          if (ok) { const LOCK = ['paye', 'exonere', 'rembourse'], PF = ['payStatus', 'paidAt', 'amount', 'payMethod', 'payRef', 'payProof', 'payDate', 'payDeclaredAt', 'payNote'];
            if (ex && LOCK.includes(ex.payStatus)) PF.forEach(k => { if (k in ex) v[k] = ex[k]; else delete v[k]; });
            else { const full = +ev.price || 0, min = ev.priceMember != null && ev.priceMember !== '' ? +ev.priceMember : full;
              v.amount = ex ? (+ex.amount || 0) : Math.max(min, Math.min(+v.amount || 0, full || min));
              const OPEN = ['non_paye', 'en_cours']; v.payStatus = v.amount > 0 ? (OPEN.includes(v.payStatus) ? v.payStatus : ex && OPEN.includes(ex.payStatus) ? ex.payStatus : 'non_paye') : 'gratuit'; delete v.paidAt; delete v.payNote; } } }
      }
      else if (c === 'notifications') {
        if (isStaff(s)) ok = staffCan(role, c) || !ex; // l'équipe crée des notifications système
        else if (s && !del) { if (ex) { ok = ex.userId === uid; if (ok) v = { ...ex, read: !!(v && v.read) }; } else ok = v && v.userId === uid; }
      }
      else if (c === 'payments' || c === 'certificates') ok = isStaff(s) && staffCan(role, c);
      else ok = isStaff(s) && staffCan(role, c);
      if (!ok) { no('droits'); continue; }
      if (del) { if (ex) { p.hdel(kc(c), id); D[c] = D[c].filter(x => x.id !== id); n++; } continue; }
      const j = JSON.stringify(v); if (j.length > 900000) { no('élément trop volumineux'); continue; }
      if (isStaff(s) && (c === 'news' || c === 'events') && v.published !== false && (!ex || ex.published === false)) fresh.push({ c, v });
      p.hset(kc(c), { [id]: j }); if (ex) Object.assign(ex, v); else D[c].push(v); n++;
    } catch (e) { no(e instanceof UserError ? e.message : 'erreur'); }
  }
  if (n) await p.exec();
  let pushed = null;
  if (fresh.length && !(D.settings && D.settings.pushAuto === false) && fresh.length <= 5) {
    try { for (const f of fresh) pushed = await pushSend(f.c === 'news'
      ? { title: 'Nouvelle actualité ASCo', body: txt(f.v.title), url: '/#/actualite/' + f.v.id, tag: 'news-' + f.v.id }
      : { title: (EV_TYPE[f.v.type] || 'Nouvel événement') + ' — ASCo', body: txt(f.v.title) + (f.v.date ? ' · ' + f.v.date.split('-').reverse().join('/') : ''), url: '/#/evenement/' + f.v.id, tag: 'event-' + f.v.id }); } catch (e) { console.error('push', e.message); }
  }
  return { applied: n, rejected, pushed };
}

/* Notifications push (Web Push) : clés VAPID créées automatiquement au premier usage et gardées dans la base. */
let _wp; const webpush = () => _wp || (_wp = require('web-push'));
const KPUSH = `${NS}:push`;
async function vapid() {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  let v = parse(await db().get(`${NS}:vapid`));
  if (!v || !v.publicKey) { v = webpush().generateVAPIDKeys(); await db().set(`${NS}:vapid`, JSON.stringify(v)); }
  return v;
}
async function pushSend(payload) {
  const v = await vapid(), subs = hObj(await db().hgetall(KPUSH));
  webpush().setVapidDetails('mailto:' + (process.env.PUSH_CONTACT || 'algeriansocietyofcosmetology@gmail.com'), v.publicKey, v.privateKey);
  const body = JSON.stringify(payload), gone = []; let sent = 0;
  await Promise.allSettled(Object.entries(subs).map(async ([id, x]) => {
    const sub = parse(x); if (!sub || !sub.endpoint) { gone.push(id); return; }
    try { await webpush().sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, body, { TTL: 3 * 86400, urgency: 'normal' }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) gone.push(id); }
  }));
  if (gone.length) await db().hdel(KPUSH, ...gone);
  return { sent, removed: gone.length, total: Object.keys(subs).length };
}
const EV_TYPE = { congres: 'Congrès', formation: 'Formation', webinar: 'Webinaire', workshop: 'Atelier', conference: 'Conférence', journee: 'Journée scientifique', table_ronde: 'Table ronde' };
const txt = v => !v ? '' : typeof v === 'object' ? (v.fr || v.en || '') : String(v);
const pushStaff = s => isStaff(s) && ['super_admin', 'admin', 'communication', 'events'].includes(s.role);

/* Vérification publique d'une carte, d'un certificat ou d'un badge */
const fmtD = iso => { if (!iso) return '—'; const d = new Date(String(iso).slice(0, 10) + 'T12:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
async function verify(code) {
  code = String(code || '').trim().toUpperCase(); if (!code || code.length > 40) return null;
  const D = await readAll(); const name = uid => { const m = D.members.find(x => x.userId === uid); return m ? [m.title, m.firstName, m.lastName].filter(Boolean).join(' ') : '—'; };
  const L = v => v && typeof v === 'object' ? (v.fr || v.en || '') : (v || '');
  const ms = D.memberships.find(m => (m.number || '').toUpperCase() === code), ce = D.certificates.find(x => (x.code || '').toUpperCase() === code), bd = D.registrations.find(r => (r.badge || '').toUpperCase() === code);
  if (ms) { const ok = ms.status === 'validee' && (ms.end || '') >= today(); const cat = D.categories.find(x => x.id === ms.categoryId); return { ok, title: ok ? 'Carte de membre valide' : 'Carte de membre non valide', rows: [['Titulaire', name(ms.userId)], ['Numéro', ms.number], ['Catégorie', cat ? L(cat.name) : '—'], ['Validité', fmtD(ms.end)], ['Statut', ok ? 'Validée' : ((ms.end || '') < today() ? 'Expirée' : ms.status)]] }; }
  if (ce) { const ev = D.events.find(e => e.id === ce.eventId); return { ok: !ce.revoked, title: ce.revoked ? 'Certificat révoqué' : 'Certificat authentique', rows: [['Titulaire', name(ce.userId)], ['Événement', ev ? L(ev.title) : '—'], ['Date', ev ? fmtD(ev.date) : ''], ['Délivré le', fmtD(ce.issuedAt)], ['Code', ce.code]] }; }
  if (bd) { const ev = D.events.find(e => e.id === bd.eventId); return { ok: bd.status === 'confirmee', title: bd.status === 'confirmee' ? 'Badge valide' : 'Badge non valide', rows: [['Participant', name(bd.userId)], ['Événement', ev ? L(ev.title) : ''], ['Code', bd.badge]] }; }
  return { ok: false, title: 'Code inconnu', rows: [['Code saisi', code]] };
}

/* Fichiers volumineux (images, PDF) : découpés en morceaux de 700 Ko */
async function blobPut(s, id, idx, total, part) {
  if (!s) fail('Connexion requise pour déposer un fichier.');
  if (!/^[a-f0-9]{32,64}$/.test(String(id)) || !(total >= 1 && total <= 40) || !(idx >= 0 && idx < total) || typeof part !== 'string' || part.length > 800000) fail('Morceau de fichier invalide.');
  await db().set(`${kb(id)}:${idx}`, part); if (idx === total - 1) await db().set(`${kb(id)}:n`, String(total));
  return true;
}
async function blobStore(dataUrl) { dataUrl = String(dataUrl || ''); if (!/^data:(image\/(png|jpe?g|webp)|application\/pdf);base64,/.test(dataUrl)) fail('Justificatif : image (JPG, PNG) ou PDF uniquement.');
  if (dataUrl.length > 4200000) fail('Justificatif trop volumineux (3 Mo maximum).'); const id = crypto.createHash('sha256').update(dataUrl).digest('hex'), size = 700000, total = Math.ceil(dataUrl.length / size);
  for (let i = 0; i < total; i++) await db().set(`${kb(id)}:${i}`, dataUrl.slice(i * size, (i + 1) * size)); await db().set(`${kb(id)}:n`, String(total)); return '/api/asco?blob=' + id; }
async function blobGet(id) {
  if (!/^[a-f0-9]{32,64}$/.test(String(id))) return null; const n = +(await db().get(`${kb(id)}:n`)); if (!n) return null;
  const p = db().pipeline(); for (let i = 0; i < n; i++) p.get(`${kb(id)}:${i}`); const parts = await p.exec(); if (parts.some(x => x == null)) return null;
  const s = parts.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(''); const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(s); if (!m) return null;
  return { type: m[1] || 'application/octet-stream', buf: m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])) };
}

/* Congrès : tableau de bord et connexion unique */
async function congress(s) {
  if (!isStaff(s) || !['super_admin', 'admin', 'events', 'training'].includes(s.role)) fail('Accès réservé à l\'équipe du congrès.');
  const P = require('./index.js'), R = require('./resumes.js');
  const [ps, rs] = await Promise.all([P.stats().catch(e => ({ error: e.message })), R.stats().catch(e => ({ error: e.message }))]);
  const who = s.email && s.email !== 'admin' ? s.email : 'Administrateur';
  return { stats: { ...ps, abstracts: rs }, sso: ['super_admin', 'admin'].includes(s.role) || s.role === 'events' ? { prog: P.mintAdminToken(who), abs: R.mintAdminToken(), name: who } : null };
}


/* =====================================================================
   MESSAGERIE E-MAIL DU PORTAIL : modèles, envois groupés, envois automatiques, invitations et mots de passe
   Variables Vercel : SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM (ou RESEND_API_KEY + MAIL_FROM), MAIL_REPLY_TO (facultatif)
   ===================================================================== */
const nodemailer = require('nodemailer');
const KMUSER = `${NS}:mailuser`, KTPL = `${NS}:mailtpl`, KMLOG = `${NS}:maillog`, KAUTO = `${NS}:mailauto`, kinv = t => `${NS}:inv:${t}`;
let _smtp;
const mailReady = () => !!((process.env.RESEND_API_KEY && process.env.MAIL_FROM) || (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS));
const MAIL_ROLES = ['super_admin', 'admin'];
const mailStaff = s => !!s && (s.role === 'super_admin' || (s.role === 'admin' && !(ROLE_OVR && Array.isArray(ROLE_OVR.admin))) || roleMods(s.role).includes('mailing'));
const SIGN = 'Le Bureau de la Société Algérienne de Cosmétologie (ASCo)';
const DEFAULT_TPL = [
  { id: 'welcome', name: 'Bienvenue — création de compte', audience: 'comptes', auto: 'signup', autoOn: true, subject: 'Bienvenue sur la plateforme de l’ASCo, {{prenom}}',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nVotre compte sur la plateforme de la Société Algérienne de Cosmétologie a bien été créé avec l’adresse {{email}}.\n\nPour devenir membre de l’ASCo et bénéficier des tarifs préférentiels (formations, congrès, ressources), complétez votre demande d’adhésion :\n{{lien_adhesion}}\n\nCotisations annuelles :\n{{tarifs_adhesion}}\n\nVotre espace personnel : {{lien_espace}}\n\nAu plaisir de vous compter parmi nos membres,' },
  { id: 'adh_envoyee', name: 'Adhésion — demande reçue et modalités de paiement', audience: 'demandeurs', auto: 'adh_envoyee', autoOn: true, subject: 'Votre demande d’adhésion à l’ASCo — modalités de paiement',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nNous avons bien reçu votre demande d’adhésion ({{categorie}}).\n\nPour la finaliser, veuillez régler votre cotisation :\n\n{{instructions_paiement}}\n\nDès réception et vérification de votre paiement, votre adhésion sera activée et vous recevrez votre numéro de membre.\n\nSuivi de votre demande : {{lien_espace}}\n\nBien cordialement,' },
  { id: 'adh_attente_paiement', name: 'Adhésion — dossier accepté, en attente de paiement', audience: 'demandeurs', auto: 'adh_attente_paiement', autoOn: true, subject: 'ASCo — finalisez votre adhésion',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nVotre dossier d’adhésion ({{categorie}}) a été examiné. Pour l’activer, il ne reste plus qu’à régler votre cotisation :\n\n{{instructions_paiement}}\n\nDéclarez votre paiement et joignez le justificatif depuis votre espace : {{lien_espace}}\n\nBien cordialement,' },
  { id: 'adh_paiement_verif', name: 'Adhésion — paiement en cours de vérification', audience: 'demandeurs', auto: 'adh_paiement_verif', autoOn: true, subject: 'ASCo — paiement de votre adhésion bien reçu',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nNous avons bien pris en compte votre paiement. Il est en cours de vérification par notre trésorerie ; votre adhésion sera activée très prochainement.\n\nBien cordialement,' },
  { id: 'adh_validee', name: 'Adhésion — validée (numéro de membre)', audience: 'membres', auto: 'adh_validee', autoOn: true, subject: 'Bienvenue parmi les membres de l’ASCo — n° {{numero_membre}}',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nNous avons le plaisir de vous confirmer votre adhésion à la Société Algérienne de Cosmétologie.\n\nNuméro de membre : {{numero_membre}}\nCatégorie : {{categorie}}\nValable jusqu’au : {{fin_adhesion}}\n\nVotre carte de membre et vos avantages sont disponibles dans votre espace : {{lien_espace}}\n\nBienvenue dans notre communauté,' },
  { id: 'adh_refusee', name: 'Adhésion — demande non retenue', audience: 'demandeurs', auto: 'adh_refusee', autoOn: false, subject: 'Votre demande d’adhésion à l’ASCo',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nAprès examen, votre demande d’adhésion n’a pas pu être retenue pour le motif suivant :\n{{motif}}\n\nN’hésitez pas à nous contacter pour toute précision : {{email_asso}}.\n\nBien cordialement,' },
  { id: 'adh_relance', name: 'Relance — paiement de l’adhésion', audience: 'demandeurs', auto: '', autoOn: false, subject: 'Rappel : finalisez votre adhésion à l’ASCo',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nVotre demande d’adhésion est toujours en attente de paiement. Pour l’activer :\n\n{{instructions_paiement}}\n\nVotre espace : {{lien_espace}}\n\nBien cordialement,' },
  { id: 'adh_renouvellement', name: 'Renouvellement de la cotisation', audience: 'membres', auto: '', autoOn: false, subject: 'ASCo — renouvelez votre adhésion',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nVotre adhésion à l’ASCo (n° {{numero_membre}}) arrive à échéance le {{fin_adhesion}}. Pour continuer à bénéficier de vos avantages, renouvelez-la dès maintenant depuis votre espace :\n{{lien_espace}}\n\nMerci de votre fidélité,' },
  { id: 'adh_invitation', name: 'Invitation à adhérer (comptes sans adhésion)', audience: 'sans_adhesion', auto: '', autoOn: false, subject: 'Rejoignez la Société Algérienne de Cosmétologie',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nVous disposez d’un compte sur notre plateforme mais n’êtes pas encore membre de l’ASCo. L’adhésion vous donne accès aux tarifs préférentiels des formations et du congrès, aux ressources réservées et au réseau des professionnels de la cosmétologie.\n\nCotisations annuelles :\n{{tarifs_adhesion}}\n\nAdhérer en ligne : {{lien_adhesion}}\n\nBien cordialement,' },
  { id: 'invite_account', name: 'Compte créé par l’ASCo — créer son mot de passe', audience: 'invites', auto: 'invite', autoOn: true, subject: 'Activez votre compte sur la plateforme de l’ASCo',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nUn compte a été créé pour vous sur la plateforme de la Société Algérienne de Cosmétologie.\n\nPour l’activer, choisissez votre mot de passe (et vérifiez votre adresse e-mail) en cliquant sur ce lien, valable 14 jours :\n{{lien_activation}}\n\nVous pourrez ensuite suivre votre adhésion, vos inscriptions et vos attestations dans votre espace.\n\nBien cordialement,' },
  { id: 'reset_pwd', name: 'Mot de passe oublié', audience: 'comptes', auto: 'reset', autoOn: true, subject: 'ASCo — réinitialisation de votre mot de passe',
    body: 'Bonjour {{prenom}},\n\nVous avez demandé à réinitialiser votre mot de passe. Choisissez-en un nouveau avec ce lien (valable 2 heures, ou 48 heures s’il vous a été envoyé par l’équipe de l’ASCo) :\n{{lien_activation}}\n\nSi vous n’êtes pas à l’origine de cette demande, ignorez ce message.\n\nBien cordialement,' },
  { id: 'reg_created', name: 'Formation — inscription et modalités de paiement', audience: 'inscrits', auto: 'reg_created', autoOn: true, subject: 'Inscription : {{formation}}',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nVotre inscription à « {{formation}} » ({{date_formation}}, {{lieu_formation}}) est enregistrée.\n\n{{paiement_formation}}\n\nVos inscriptions : {{lien_inscriptions}}\n\nBien cordialement,' },
  { id: 'reg_paid', name: 'Formation — paiement reçu, inscription validée', audience: 'inscrits', auto: 'reg_paid', autoOn: true, subject: 'Paiement reçu — {{formation}}',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nNous avons bien reçu votre paiement de {{montant_formation}} : votre inscription à « {{formation}} » ({{date_formation}}, {{lieu_formation}}) est validée.\n\nÀ très bientôt,' },
  { id: 'reg_rappel', name: 'Formation — rappel aux inscrits', audience: 'inscrits', auto: '', autoOn: false, subject: 'Rappel : {{formation}} le {{date_formation}}',
    body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\nNous vous rappelons votre participation à « {{formation}} » le {{date_formation}} ({{lieu_formation}}).\n\n{{paiement_formation}}\n\nÀ très bientôt,' },
  { id: 'libre', name: 'Message libre', audience: 'tous', auto: '', autoOn: false, subject: '', body: 'Bonjour {{titre}} {{prenom}} {{nom}},\n\n\n\nBien cordialement,' }
];
async function mailTpls() { const saved = hObj(await db().hgetall(KTPL)); const out = DEFAULT_TPL.map(t => ({ ...t, ...(parse(saved[t.id]) || {}), id: t.id, builtin: true }));
  Object.entries(saved).forEach(([id, v]) => { if (!DEFAULT_TPL.some(t => t.id === id)) { const o = parse(v); if (o && !o.deleted) out.push({ ...o, id }); } }); return out; }
const mFmtD = d => { if (!d) return ''; const x = new Date(String(d).slice(0, 10) + 'T12:00:00Z'); return isNaN(x) ? String(d) : x.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); };
const fmtDA = n => (Math.round(+n || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' DA';
const Ls = v => v && typeof v === 'object' ? (v.fr || v.en || '') : String(v || '');
const nameCaseS = v => String(v || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr').replace(/(^|[\s\-'’])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('fr'));
const ADH_PAY_DEF = 'Montant à régler : {montant} ({type}).\n\nVirement ou versement au profit de :\n  Algerian Society of Cosmetology\n  RIB : 000 00000 0000000000 00\n  Objet : ADHESION {prenom} {nom}\n\nOu règlement en espèces auprès du secrétariat de l’ASCo.';
const REG_PAY_DEF = 'Montant à régler : {montant} pour « {formation} ».\n\nVirement ou versement au profit de :\n  Algerian Society of Cosmetology\n  RIB : 000 00000 0000000000 00\n  Objet : FORMATION {prenom} {nom}\n\nOu règlement en espèces ou par chèque auprès du secrétariat de l’ASCo.\nDéclarez ensuite votre paiement dans « Mes inscriptions » en joignant le justificatif.';
function mailVars(D, uid, ctx, extra = {}) {
  const S = D.settings || {}, u = D.users.find(x => x.id === uid) || {}, m = D.members.find(x => x.userId === uid) || {};
  const ms = D.memberships.filter(x => x.userId === uid).sort((a, b) => String(b.submittedAt || b.start || '').localeCompare(String(a.submittedAt || a.start || '')))[0] || {};
  const cat = D.categories.find(c => c.id === (extra.categoryId || ms.categoryId)) || {}, site = ctx.site || '';
  const prenom = nameCaseS(m.firstName || (ms.data || {}).firstName), nom = nameCaseS(m.lastName || (ms.data || {}).lastName), c = S.contact || {};
  const fillPay = (tpl, o) => String(tpl).replace(/\{montant\}/g, o.montant).replace(/\{type\}|\{formation\}/g, o.type).replace(/\{prenom\}/g, prenom).replace(/\{nom\}/g, nom);
  const v = { prenom, nom, titre: m.title || '', nom_complet: [m.title, prenom, nom].filter(Boolean).join(' '), email: u.email || '', telephone: m.phone || '',
    numero_membre: ms.number || '', categorie: Ls(cat.name), montant_adhesion: fmtDA(cat.price), statut_adhesion: ms.status || '', fin_adhesion: mFmtD(ms.end), motif: ms.reason || '',
    instructions_paiement: fillPay((S.payment || {}).instructions || ADH_PAY_DEF, { montant: fmtDA(cat.price), type: Ls(cat.name) }),
    tarifs_adhesion: D.categories.filter(x => x.active !== false).map(x => '• ' + Ls(x.name) + ' : ' + fmtDA(x.price)).join('\n'),
    lien_espace: site + '/#/espace', lien_adhesion: site + '/#/adhesion', lien_connexion: site + '/#/connexion', lien_inscriptions: site + '/#/espace/inscriptions', site,
    association: 'Société Algérienne de Cosmétologie (ASCo)', email_asso: c.email || '', telephone_asso: c.phone || '', lien_activation: extra.link || '' };
  const ev = extra.eventId && D.events.find(e => e.id === extra.eventId), reg = (extra.regId && D.registrations.find(r => r.id === extra.regId)) || (ev && D.registrations.find(r => r.eventId === ev.id && r.userId === uid && r.status !== 'annulee'));
  const E = ev || (reg && D.events.find(e => e.id === reg.eventId));
  if (E) { const amt = reg ? +reg.amount || 0 : +(E.price || 0), st = reg ? (reg.payStatus || (amt ? 'non_paye' : 'gratuit')) : '';
    Object.assign(v, { formation: Ls(E.title), date_formation: mFmtD(E.date) + (E.endDate && E.endDate !== E.date ? ' – ' + mFmtD(E.endDate) : ''), lieu_formation: E.online ? 'en ligne' : (E.place || 'Alger'), montant_formation: fmtDA(amt),
      paiement_formation: !amt || ['gratuit', 'exonere'].includes(st) ? 'Cette inscription ne nécessite aucun paiement.' : st === 'paye' ? 'Votre paiement a bien été reçu.' : st === 'en_cours' ? 'Votre paiement est en cours de vérification.' : fillPay((S.payment || {}).trainingInstructions || REG_PAY_DEF, { montant: fmtDA(amt), type: Ls(E.title) }) }); }
  else Object.assign(v, { formation: '', date_formation: '', lieu_formation: '', montant_formation: '', paiement_formation: '' });
  return v; }
const fillT = (t, v) => String(t || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (k in v ? String(v[k] == null ? '' : v[k]) : m));
const escH = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function mailFrame(body, ctx, S) { const c = (S && S.contact) || {}, site = ctx.site || '';
  const paras = String(body).replace(/\n{3,}/g, '\n\n').split(/\n\s*\n/).filter(p => p.trim()).map(p => '<p style="margin:0 0 12px">' + escH(p).replace(/https?:\/\/[^\s<]+/g, u => { const t = u.replace(/[.,;:!?)»]+$/, ''); return '<a href="' + t + '" style="color:#4B2A6F;font-weight:bold;word-break:break-all">' + t + '</a>' + u.slice(t.length); }).replace(/\n/g, '<br>') + '</p>').join('');
  return '<div style="background:#F6F2F8;padding:18px 8px"><div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:auto;background:#fff;border:1px solid #E2D3E2;border-radius:10px;overflow:hidden">' +
    '<div style="background:#2B0F3F;padding:18px 24px;border-bottom:4px solid #D9A65B"><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>' + (site ? '<td width="140"><img src="' + escH(site) + '/assets/asco-logo-email.png" width="120" alt="ASCo" style="display:block"></td>' : '') +
    '<td style="color:#fff;font-size:12px;line-height:1.5"><b style="font-size:15px">Société Algérienne de Cosmétologie</b><br><i style="color:#D9A65B">« Former, informer pour transformer »</i></td></tr></table></div>' +
    '<div style="padding:24px;color:#241B33;font-size:15px;line-height:1.6">' + paras + '<p style="margin:0">' + escH(SIGN) + '</p></div>' +
    '<div style="background:#F6F2F8;padding:12px 24px;color:#645D7C;font-size:12px;line-height:1.5">' + [c.email, c.phone, site ? '<a href="' + escH(site) + '" style="color:#645D7C">' + escH(site.replace(/^https?:\/\//, '')) + '</a>' : ''].filter(Boolean).join(' · ') + '</div></div></div>'; }
async function mailSend(ctx, to, subject, body, S) {
  if (!mailReady()) fail('Envoi d’e-mails non configuré : ajoutez SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS et MAIL_FROM (ou RESEND_API_KEY + MAIL_FROM) dans Vercel, puis redéployez.');
  const from = process.env.MAIL_FROM || `"ASCo – Société Algérienne de Cosmétologie" <${process.env.SMTP_USER}>`, replyTo = process.env.MAIL_REPLY_TO || undefined;
  const html = mailFrame(body, ctx, S), text = body + '\n\n' + SIGN;
  if (process.env.RESEND_API_KEY) { const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, html, text, reply_to: replyTo }) });
    if (!r.ok) throw new Error('Resend ' + r.status + ' : ' + (await r.text()).slice(0, 200)); return; }
  if (!_smtp) { const port = Number(process.env.SMTP_PORT || 465); _smtp = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: String(process.env.SMTP_USER).trim(), pass: String(process.env.SMTP_PASS).trim() }, pool: true, maxConnections: 1, maxMessages: 100, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 }); }
  await _smtp.sendMail({ from, to, subject, text, html, replyTo }); }
function mailErr(e) { const m = String((e && (e.response || e.message)) || e);
  if (/Too many login attempts|454.?4\.7\.0/i.test(m)) return 'Gmail bloque temporairement les connexions : réessayez dans 30 à 60 minutes.';
  if (/Daily user sending limit|550.?5\.4\.5/i.test(m)) return 'Quota quotidien d’envoi atteint : reprenez demain ou utilisez un service d’envoi (Brevo, Resend).';
  if (/EAUTH|535|Invalid login|5\.7\.8/i.test(m)) return 'Identifiant ou mot de passe SMTP refusé : vérifiez SMTP_USER et SMTP_PASS.';
  if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|ESOCKET/i.test(m)) return 'Serveur SMTP injoignable : vérifiez SMTP_HOST et SMTP_PORT.';
  return m.slice(0, 200); }
async function mailLog(o) { await db().lpush(KMLOG, JSON.stringify({ at: new Date().toISOString(), ...o })); await db().ltrim(KMLOG, 0, 499); }
async function sendTplTo(ctx, D, tpl, uid, extra, by) { const u = D.users.find(x => x.id === uid); if (!u || !u.email || /@(local|exemple|example)\./.test(u.email)) throw new Error('adresse e-mail absente');
  const v = mailVars(D, uid, ctx, extra), subject = fillT(extra.subject != null ? extra.subject : tpl.subject, v), body = fillT(extra.body != null ? extra.body : tpl.body, v);
  await mailSend(ctx, u.email, subject, body, D.settings); await mailRecUser(uid, { at: new Date().toISOString(), tpl: tpl.id || 'libre', name: tpl.name || '', subject, kind: extra.kind || 'manuel', by: by || '', to: u.email, body: body.slice(0, 4000) }); return u.email; }
/* Historique par personne (30 derniers e-mails) */
async function mailRecUser(uid, o) { try { const cur = parse(await db().hget(KMUSER, uid)) || []; cur.unshift(o); await db().hset(KMUSER, { [uid]: JSON.stringify(cur.slice(0, 30)) }); } catch (e) { console.error('mailRecUser', e.message); } }
async function autoMail(ctx, D, key, tplId, uid, extra = {}) { if (!mailReady()) return { sent: false, reason: 'non configuré' };
  const tpl = (await mailTpls()).find(t => t.id === tplId); if (!tpl || tpl.autoOn === false) return { sent: false, reason: 'désactivé' };
  if (key && !(await db().hsetnx(KAUTO, key, new Date().toISOString()))) return { sent: false, reason: 'déjà envoyé' };
  try { const to = await sendTplTo(ctx, D, tpl, uid, { ...extra, kind: 'auto' }); await mailLog({ kind: 'auto', tpl: tpl.id, name: tpl.name, subject: fillT(tpl.subject, mailVars(D, uid, ctx, extra)), nb: 1, to: [to], fails: [] }); return { sent: true }; }
  catch (e) { if (key) await db().hdel(KAUTO, key); await mailLog({ kind: 'auto', tpl: tpl.id, name: tpl.name, nb: 0, fails: [uid + ' : ' + mailErr(e)] }); return { sent: false, reason: mailErr(e) }; } }
async function makeLinkToken(uid, kind, sec) { const t = crypto.randomBytes(24).toString('base64url'); await db().set(kinv(t), JSON.stringify({ uid, kind, at: Date.now() }), { ex: sec }); return t; }
const MAIL_API = {
  ascoMailStatus: async (ctx, s) => { if (!mailStaff(s)) fail('Accès réservé.'); return { ready: mailReady(), via: process.env.RESEND_API_KEY ? 'Resend' : process.env.SMTP_HOST ? 'SMTP ' + process.env.SMTP_HOST : '', from: process.env.MAIL_FROM || process.env.SMTP_USER || '' }; },
  ascoMailTpls: async (ctx, s) => { if (!mailStaff(s)) fail('Accès réservé.'); return mailTpls(); },
  ascoMailTplSave: async (ctx, s, t) => { if (!mailStaff(s)) fail('Accès réservé.'); t = t || {}; const id = String(t.id || ('tpl-' + crypto.randomBytes(5).toString('hex'))).replace(/[^\w-]/g, '').slice(0, 40);
    const o = { name: String(t.name || 'Modèle').slice(0, 120), audience: String(t.audience || 'tous').slice(0, 30), subject: String(t.subject || '').slice(0, 250), body: String(t.body || '').slice(0, 20000), autoOn: t.autoOn !== false, updatedAt: new Date().toISOString(), by: s.email };
    const def = DEFAULT_TPL.find(x => x.id === id); if (def) o.auto = def.auto; else o.auto = '';
    if (t.deleted && !def) o.deleted = true; await db().hset(KTPL, { [id]: JSON.stringify(o) }); return { id }; },
  ascoMailTplReset: async (ctx, s, id) => { if (!mailStaff(s)) fail('Accès réservé.'); await db().hdel(KTPL, String(id)); return true; },
  ascoMailByUser: async (ctx, s) => { if (!isStaff(s)) fail('Accès réservé.'); const h = hObj(await db().hgetall(KMUSER)), out = {};
    Object.entries(h).forEach(([uid, v]) => { const a = parse(v) || []; if (a.length) out[uid] = { n: a.length, last: { at: a[0].at, subject: a[0].subject, tpl: a[0].tpl }, tpls: [...new Set(a.map(x => x.tpl))] }; }); return out; },
  ascoMailUserLog: async (ctx, s, uid) => { if (!isStaff(s)) fail('Accès réservé.'); return parse(await db().hget(KMUSER, String(uid))) || []; },
  ascoMailLog: async (ctx, s) => { if (!mailStaff(s)) fail('Accès réservé.'); return (await db().lrange(KMLOG, 0, 199)).map(x => typeof x === 'string' ? parse(x) : x).filter(Boolean); },
  ascoMailPreview: async (ctx, s, o) => { if (!mailStaff(s)) fail('Accès réservé.'); o = o || {}; const D = await readAll(); const tpl = (await mailTpls()).find(t => t.id === o.tpl) || { subject: '', body: '' };
    const v = mailVars(D, o.uid, ctx, { eventId: o.eventId, link: o.uid ? (ctx.site || '') + '/#/activer/exemple' : '' }); const subject = fillT(o.subject != null ? o.subject : tpl.subject, v), body = fillT(o.body != null ? o.body : tpl.body, v);
    return { subject, body, html: mailFrame(body, ctx, D.settings) }; },
  ascoMailSend: async (ctx, s, o) => { if (!mailStaff(s)) fail('Accès réservé.'); o = o || {}; const uids = (Array.isArray(o.uids) ? o.uids : []).map(String).slice(0, 40); if (!uids.length) fail('Aucun destinataire.');
    await rateLimit('mail:' + s.uid, 'mailsend', 60, 3600); const D = await readAll(), tpl = (await mailTpls()).find(t => t.id === o.tpl) || { id: 'libre', name: 'Message libre', subject: '', body: '' };
    if (!String(o.subject != null ? o.subject : tpl.subject).trim() || !String(o.body != null ? o.body : tpl.body).trim()) fail('Objet et message obligatoires.');
    const sent = [], fails = [];
    for (const uid of uids) { try { sent.push(await sendTplTo(ctx, D, tpl, uid, { eventId: o.eventId, subject: o.subject, body: o.body, kind: o.batch === 'individuel' ? 'individuel' : 'groupé' }, s.email)); } catch (e) { const u = D.users.find(x => x.id === uid); fails.push({ uid, email: u && u.email, error: mailErr(e) }); } }
    await mailLog({ kind: 'manuel', tpl: tpl.id, name: tpl.name, subject: o.subject != null ? o.subject : tpl.subject, nb: sent.length, to: sent.slice(0, 60), fails: fails.map(f => (f.email || f.uid) + ' : ' + f.error), by: s.email, batch: o.batch || '' });
    return { sent: sent.length, fails }; },
  /* Envois automatiques déclenchés par le portail (dédoublonnés) */
  ascoMailEvent: async (ctx, s, ev, refId) => { if (!s) fail('Connexion requise.'); ev = String(ev || ''); refId = String(refId || ''); await rateLimit(ctx.ip, 'mailev', 60, 3600); const D = await readAll(), staff = isStaff(s);
    if (ev === 'signup') { const u = D.users.find(x => x.id === refId); if (!u || (u.id !== s.uid && !staff)) fail('Refusé.'); return autoMail(ctx, D, 'signup:' + refId, 'welcome', refId); }
    if (ev === 'adh') { const m = D.memberships.find(x => x.id === refId); if (!m || (m.userId !== s.uid && !staff)) fail('Refusé.');
      if (!staff && !['envoyee', 'paiement_verif'].includes(m.status)) return { sent: false }; const id = 'adh_' + m.status; if (!DEFAULT_TPL.some(t => t.id === id)) return { sent: false };
      return autoMail(ctx, D, 'adh:' + refId + ':' + m.status, id, m.userId, { categoryId: m.categoryId }); }
    if (ev === 'reg_created' || ev === 'reg_paid') { const r = D.registrations.find(x => x.id === refId); if (!r || (r.userId !== s.uid && !staff)) fail('Refusé.'); if (ev === 'reg_paid' && (!staff || r.payStatus !== 'paye')) return { sent: false };
      return autoMail(ctx, D, ev + ':' + refId, ev, r.userId, { regId: r.id }); }
    fail('Événement inconnu.'); },
  /* Invitation (compte créé par l’équipe) : lien pour choisir son mot de passe et confirmer son e-mail */
  ascoInvite: async (ctx, s, uid, kind) => { if (!isStaff(s)) fail('Accès réservé.'); const D = await readAll(), u = D.users.find(x => x.id === uid); if (!u || u.role !== 'member') fail('Compte introuvable.'); const reset = kind === 'reset';
    const t = await makeLinkToken(u.id, reset ? 'reset' : 'invite', reset ? 48 * 3600 : 14 * 86400), link = (ctx.site || '') + '/#/activer/' + t; let sent = false, error = '';
    if (mailReady()) { const tpl = (await mailTpls()).find(x => x.id === (reset ? 'reset_pwd' : 'invite_account')); try { await sendTplTo(ctx, D, tpl, u.id, { link, kind: 'invitation' }, s.email); sent = true; await mailLog({ kind: 'invitation', tpl: 'invite_account', name: tpl.name, subject: tpl.subject, nb: 1, to: [u.email], fails: [], by: s.email }); } catch (e) { error = mailErr(e); } }
    else error = 'envoi d’e-mails non configuré';
    if (!reset) { u.invitedAt = new Date().toISOString(); await db().hset(kc('users'), { [u.id]: JSON.stringify(u) }); } return { sent, error, link, email: u.email, reset }; },
  ascoMailTest: async (ctx, s, to) => { if (!mailStaff(s)) fail('Accès réservé.'); to = String(to || s.email || '').trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) fail('Adresse e-mail invalide.');
    try { await mailSend(ctx, to, 'Test d’envoi — plateforme ASCo', 'Bonjour,\n\nCet e-mail de test confirme que la plateforme de l’ASCo peut envoyer des messages (mot de passe oublié, invitations, adhésions, formations).\n\nEnvoyé depuis : ' + (ctx.site || '') + '\nService : ' + (process.env.RESEND_API_KEY ? 'Resend' : 'SMTP ' + (process.env.SMTP_HOST || '')), (await readAll()).settings); return { ok: true, to }; }
    catch (e) { return { ok: false, to, error: mailErr(e), raw: String(e && (e.response || e.message) || e).slice(0, 300) }; } },
  ascoForgot: async (ctx, s, email) => { await rateLimit(ctx.ip, 'forgot', 6, 3600); email = String(email || '').trim().toLowerCase(); const id = email && await db().hget(KEMAIL, email);
    if (id && mailReady()) { const D = await readAll(), u = D.users.find(x => x.id === id); if (u && u.active !== false) { const t = await makeLinkToken(u.id, 'reset', 2 * 3600); const tpl = (await mailTpls()).find(x => x.id === 'reset_pwd');
      try { await sendTplTo(ctx, D, tpl, u.id, { link: (ctx.site || '') + '/#/activer/' + t, kind: 'auto' }); } catch (e) { console.error('forgot', e.message); } } }
    return { ok: true, mail: mailReady() }; },
  ascoLinkInfo: async (ctx, s, t) => { await rateLimit(ctx.ip, 'link', 30, 3600); const o = parse(await db().get(kinv(String(t || '').slice(0, 80)))); if (!o) fail('Lien invalide ou expiré : demandez un nouveau lien.');
    const u = parse(await db().hget(kc('users'), o.uid)), m = (await readAll()).members.find(x => x.userId === o.uid) || {}; if (!u) fail('Compte introuvable.');
    return { kind: o.kind, email: u.email, name: [m.title, nameCaseS(m.firstName), nameCaseS(m.lastName)].filter(Boolean).join(' ') }; },
  ascoActivate: async (ctx, s, t, pwd, email) => { await rateLimit(ctx.ip, 'activate', 10, 3600); t = String(t || '').slice(0, 80); const o = parse(await db().get(kinv(t))); if (!o) fail('Lien invalide ou expiré : demandez un nouveau lien.');
    if (!pwOk(pwd)) fail('Mot de passe trop faible : 8 caractères au moins, avec des lettres et des chiffres.');
    const u = parse(await db().hget(kc('users'), o.uid)); if (!u) fail('Compte introuvable.');
    email = String(email || u.email).trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('Adresse e-mail invalide.');
    if (email !== u.email) { const other = await db().hget(KEMAIL, email); if (other && other !== u.id) fail('Cette adresse e-mail est déjà utilisée par un autre compte.'); await db().hdel(KEMAIL, u.email); await db().hset(KEMAIL, { [email]: u.id }); u.email = email; }
    u.ph = hashPw(pwd); delete u.hash; delete u.salt; delete u._pwd; u.mustChange = false; u.active = true; u.activatedAt = new Date().toISOString(); u.lastLogin = u.activatedAt;
    await db().hset(kc('users'), { [u.id]: JSON.stringify(u) }); await db().del(kinv(t));
    return { token: makeToken({ uid: u.id, role: u.role, email: u.email }), user: cleanUser(u) }; }
};

const PROOF_API = {
  /* Adhésion individuelle : le membre déclare son paiement et dépose son justificatif */
  ascoMsProof: async (ctx, s, id, o) => { if (!s) fail('Connexion requise.'); await rateLimit(ctx.ip, 'proof', 20, 3600); o = o || {}; const D = await readAll(), m = D.memberships.find(x => x.id === String(id));
    if (!m || m.userId !== s.uid) fail('Demande introuvable.'); if (!['envoyee', 'verification', 'attente_paiement', 'paiement_verif'].includes(m.status) && !(m.status === 'validee' && !m.paid)) fail('Cette adhésion n’attend pas de paiement.');
    const url = o.proof ? await blobStore(o.proof) : m.payProof; if (!url) fail('Joignez le justificatif de paiement (photo ou PDF).');
    Object.assign(m, { payProof: url, payProofName: String(o.name || 'justificatif').slice(0, 120), payMethod: String(o.method || '').slice(0, 60), payRef: String(o.ref || '').slice(0, 80), payDate: String(o.date || '').slice(0, 10), payDeclaredAt: new Date().toISOString() });
    if (m.status !== 'validee') { m.status = 'paiement_verif'; m.history = (m.history || []).concat({ status: 'paiement_verif', at: m.payDeclaredAt, by: s.email, note: 'Justificatif de paiement déposé par le membre' }); }
    await db().hset(kc('memberships'), { [m.id]: JSON.stringify(m) });
    try { await autoMail(ctx, D, 'adh:' + m.id + ':paiement_verif', 'adh_paiement_verif', m.userId, { categoryId: m.categoryId }); } catch (e) { }
    return { ok: true, membership: m }; },
  /* Adhésion entreprise : suivi par lien personnel (clé secrète choisie à l’envoi du dossier) */
  ascoCoInfo: async (ctx, s, id, key) => { await rateLimit(ctx.ip, 'coinfo', 40, 3600); const D = await readAll(), c = D.companies.find(x => x.id === String(id));
    if (!c || !c.keyHash || c.keyHash !== crypto.createHash('sha256').update(String(key || '')).digest('hex')) fail('Lien de suivi invalide.');
    const S = D.settings || {}, pay = String((S.payment || {}).instructions || ADH_PAY_DEF).replace(/\{montant\}/g, fmtDA(c.amount)).replace(/\{type\}/g, c.packName || 'Pack entreprise').replace(/\{prenom\}\s*\{nom\}|\{prenom\}|\{nom\}/g, c.name || '');
    return { name: c.name, packName: c.packName, seats: c.seats, n: (c.collaborators || []).length, amount: c.amount, status: c.status, payProof: !!c.payProof, payDeclaredAt: c.payDeclaredAt || '', exempt: !!c.exempt, end: c.end || '', instructions: pay }; },
  ascoCoProof: async (ctx, s, id, key, o) => { await rateLimit(ctx.ip, 'coproof', 10, 3600); o = o || {}; const c = parse(await db().hget(kc('companies'), String(id)));
    if (!c || !c.keyHash || c.keyHash !== crypto.createHash('sha256').update(String(key || '')).digest('hex')) fail('Lien de suivi invalide.');
    if (!['recue', 'attente', 'paiement_verif'].includes(c.status)) fail('Ce dossier n’attend pas de paiement.');
    Object.assign(c, { payProof: await blobStore(o.proof), payProofName: String(o.name || 'justificatif').slice(0, 120), payMethod: String(o.method || '').slice(0, 60), payRef: String(o.ref || '').slice(0, 80), payDate: String(o.date || '').slice(0, 10), payDeclaredAt: new Date().toISOString(), status: 'paiement_verif' });
    c.history = (c.history || []).concat({ status: 'paiement_verif', at: c.payDeclaredAt, by: c.email, note: 'Justificatif de paiement déposé' });
    await db().hset(kc('companies'), { [c.id]: JSON.stringify(c) }); return { ok: true }; },
  ascoCoLink: async (ctx, s, id) => { if (!isStaff(s) || !staffCan(s.role, 'companies')) fail('Accès réservé.'); const c = parse(await db().hget(kc('companies'), String(id))); if (!c) fail('Dossier introuvable.');
    const key = crypto.randomBytes(18).toString('base64url'); c.keyHash = crypto.createHash('sha256').update(key).digest('hex'); await db().hset(kc('companies'), { [c.id]: JSON.stringify(c) });
    return { link: (ctx.site || '') + '/#/entreprise/suivi/' + c.id + '/' + key, email: c.email }; },
  /* Compteur d’installations de l’application (PWA) */
  ascoAppEvent: async (ctx, s, kind, plat) => { await rateLimit(ctx.ip, 'appev', 10, 3600); plat = ['android', 'ios', 'windows', 'mac', 'linux', 'autre'].includes(plat) ? plat : 'autre';
    if (kind === 'install') { await db().incr(`${NS}:app:installs`); await db().hincrby(`${NS}:app:plat`, plat, 1); } else if (kind === 'launch') await db().incr(`${NS}:app:launches`); return true; }
};
const PUBLIC = {
  ...MAIL_API, ...PROOF_API,
  ascoLoad: async (ctx, s) => ({ data: viewFor(await readAll(), s), me: s ? (s.uid === 'u-root' ? ROOT : cleanUser((await readAll()).users.find(u => u.id === s.uid)) || null) : null }),
  ascoLogin: async (ctx, s, email, pwd) => {
    await rateLimit(ctx.ip, 'login', 12, 900); email = String(email || '').trim().toLowerCase();
    const real = process.env.ADMIN_PASSWORD, rootMail = String(process.env.ADMIN_EMAIL || 'admin').toLowerCase();
    if (real && (email === rootMail || email === 'admin') && crypto.timingSafeEqual(crypto.createHash('sha256').update(String(pwd)).digest(), crypto.createHash('sha256').update(real).digest()))
      return { token: makeToken({ uid: 'u-root', role: 'super_admin', email: 'admin' }), user: ROOT };
    const id = await db().hget(KEMAIL, email); const u = id && parse(await db().hget(kc('users'), id));
    if (!u || u.active === false || !checkPw(pwd, u.ph)) fail('Adresse e-mail ou mot de passe incorrect.');
    u.lastLogin = new Date().toISOString(); await db().hset(kc('users'), { [u.id]: JSON.stringify(u) });
    return { token: makeToken({ uid: u.id, role: u.role, email: u.email }), user: cleanUser(u) };
  },
  ascoSync: async (ctx, s, ops) => { if (!s) await rateLimit(ctx.ip, 'anonw', 30, 3600); return applyOps(s, ops, ctx); },
  ascoPwd: async (ctx, s, oldPw, newPw) => {
    if (!s || s.uid === 'u-root') fail('Changement impossible pour ce compte (mot de passe défini dans Vercel : ADMIN_PASSWORD).');
    const u = parse(await db().hget(kc('users'), s.uid)); if (!u || !checkPw(oldPw, u.ph)) fail('Mot de passe actuel incorrect.');
    if (!pwOk(newPw)) fail('8 caractères minimum, avec au moins une lettre et un chiffre.');
    u.ph = hashPw(newPw); u.mustChange = false; await db().hset(kc('users'), { [u.id]: JSON.stringify(u) }); return true;
  },
  ascoVerify: async (ctx, s, code) => { await rateLimit(ctx.ip, 'verify', 60, 600); return verify(code); },
  ascoBlobPut: async (ctx, s, id, idx, total, part) => blobPut(s, id, idx, total, part),
  ascoCongress: async (ctx, s) => congress(s),
  ascoHit: async (ctx, s, c, id) => {
    await rateLimit(ctx.ip, 'hit', 120, 3600); const f = { videos: 'views', documents: 'downloads' }[c]; if (!f || !/^[\w.-]{1,80}$/.test(String(id))) return false;
    const x = parse(await db().hget(kc(c), String(id))); if (!x) return false; x[f] = (+x[f] || 0) + 1; await db().hset(kc(c), { [x.id]: JSON.stringify(x) }); return true;
  },
  ascoPushKey: async () => ({ key: (await vapid()).publicKey }),
  ascoPushSub: async (ctx, s, sub) => {
    await rateLimit(ctx.ip, 'psub', 20, 3600);
    if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || sub.endpoint.length > 800 || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) fail('Abonnement invalide.');
    const id = crypto.createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 40);
    await db().hset(KPUSH, { [id]: JSON.stringify({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh).slice(0, 200), auth: String(sub.keys.auth).slice(0, 100) }, at: new Date().toISOString(), uid: s ? s.uid : null }) });
    return true;
  },
  ascoPushUnsub: async (ctx, s, endpoint) => { const id = crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 40); await db().hdel(KPUSH, id); return true; },
  /* Traduction automatique FR -> EN/AR pour l’équipe : DeepL (DEEPL_API_KEY) ou Google (GOOGLE_TRANSLATE_KEY) si configurés, sinon MyMemory (gratuit ; TRANSLATE_EMAIL augmente le quota). Résultats mis en cache. */
  ascoTranslate: async (ctx, s, text, lang) => { if (!isStaff(s)) fail('Accès réservé.'); text = String(text || '').slice(0, 5000); lang = lang === 'ar' ? 'ar' : 'en'; if (!text.trim()) return { text: '' };
    await rateLimit(ctx.ip, 'tr', 400, 3600); const KT = `${NS}:tr`, h = crypto.createHash('sha1').update(lang + '|' + text).digest('hex'), hit = await db().hget(KT, h); if (hit) return { text: String(hit), cached: true };
    let out = '', via = '';
    try {
      if (process.env.DEEPL_API_KEY) { const k = process.env.DEEPL_API_KEY, url = (k.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com') + '/v2/translate';
        const r = await fetch(url, { method: 'POST', headers: { Authorization: 'DeepL-Auth-Key ' + k, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: [text], source_lang: 'FR', target_lang: lang === 'en' ? 'EN-GB' : 'AR' }) });
        if (r.ok) { out = (((await r.json()).translations || [])[0] || {}).text || ''; via = 'deepl'; } }
      if (!out && process.env.GOOGLE_TRANSLATE_KEY) { const r = await fetch('https://translation.googleapis.com/language/translate/v2?key=' + encodeURIComponent(process.env.GOOGLE_TRANSLATE_KEY), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: text, source: 'fr', target: lang, format: 'text' }) });
        if (r.ok) { const j = await r.json(); out = (((j.data || {}).translations || [])[0] || {}).translatedText || ''; via = 'google'; } }
    } catch (e) { out = ''; }
    if (!out) { const parts = [];
      for (const p of text.split(/(\n+)/)) { if (!p.trim()) { parts.push(p); continue; } const chunks = []; let cur = '';
        for (const sent of p.match(/[^.!?;:]+[.!?;:]*\s*/g) || [p]) { if ((cur + sent).length > 450 && cur) { chunks.push(cur); cur = ''; } cur += sent; } if (cur) chunks.push(cur);
        const tr = [];
        for (const c of chunks) { const u = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(c.trim()) + '&langpair=fr|' + lang + (process.env.TRANSLATE_EMAIL ? '&de=' + encodeURIComponent(process.env.TRANSLATE_EMAIL) : '');
          let j = null; try { const r = await fetch(u); j = r.ok ? await r.json() : null; } catch (e) { j = null; }
          if (!j || String(j.responseStatus) !== '200') fail('service de traduction indisponible (quota atteint ?). Réessayez plus tard ou ajoutez DEEPL_API_KEY dans Vercel.');
          tr.push(j.responseData.translatedText); }
        parts.push(tr.join(' ')); }
      out = parts.join(''); via = 'mymemory'; }
    if (out) await db().hset(KT, { [h]: out }); return { text: out, via }; },
  ascoPushStats: async (ctx, s) => { if (!pushStaff(s)) fail('Accès réservé.'); const h = hObj(await db().hgetall(KPUSH)); return { total: Object.keys(h).length }; },
  ascoPushSend: async (ctx, s, title, body, url) => {
    if (!pushStaff(s)) fail('Accès réservé.'); title = String(title || '').trim().slice(0, 80); body = String(body || '').trim().slice(0, 240); url = String(url || '/').trim().slice(0, 300);
    if (!title) fail('Indiquez un titre.'); if (!/^\/|^#/.test(url)) url = '/'; if (url.startsWith('#')) url = '/' + url;
    return pushSend({ title, body, url, tag: 'manual-' + Date.now() });
  },
  ascoFinCongress: async (ctx, s) => { if (!s || !finRole(s.role)) fail('Accès réservé au trésorier.'); return require('./index.js').finList(); },
  ascoVisit: async (ctx) => { await rateLimit(ctx.ip, 'visit', 20, 3600); await db().incr(`${NS}:visits`); return true; }
};

module.exports = async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  try {
    if (req.method === 'GET') {
      const q = req.query || {};
      if (q.blob) { const b = await blobGet(q.blob); if (!b) { res.status(404).end('Fichier introuvable'); return; } res.setHeader('Content-Type', b.type); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); res.status(200).send(b.buf); return; }
      if (q.public) { const D = await readAll(); res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vercel-CDN-Cache-Control', 'max-age=15, stale-while-revalidate=60'); res.status(200).json({ ok: true, data: { data: viewFor(D, null), me: null } }); return; }
      let dbok = false; try { await db().ping(); dbok = true; } catch (e) {}
      res.status(200).json({ ok: true, service: 'API portail ASCo', db: dbok, admin: !!process.env.ADMIN_PASSWORD, mail: mailReady() }); return;
    }
    const body = typeof req.body === 'string' ? parse(req.body) || {} : (req.body || {});
    const fn = PUBLIC[body.fn]; if (!fn) fail('Action inconnue.');
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim(), proto = String(req.headers['x-forwarded-proto'] || (/^localhost|^127\./.test(host) ? 'http' : 'https')).split(',')[0].trim();
    const ctx = { ip: String(req.headers['x-forwarded-for'] || 'inconnu').split(',')[0].trim(), site: process.env.SITE_URL ? String(process.env.SITE_URL).replace(/\/+$/, '') : host ? proto + '://' + host : '' };
    const data = await fn(ctx, session(body.token), ...(Array.isArray(body.args) ? body.args : []));
    res.setHeader('Cache-Control', 'no-store'); res.status(200).json({ ok: true, data });
  } catch (e) {
    const known = e instanceof UserError || /Trop de tentatives/.test(e.message);
    if (!known) console.error(e);
    res.status(200).json({ ok: false, error: known ? e.message : 'Erreur serveur.' });
  }
};
