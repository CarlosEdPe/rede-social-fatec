const encoder = new TextEncoder();
export const now = () => Math.floor(Date.now() / 1000);
export const randomToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('');
export async function sha(value) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))), b => b.toString(16).padStart(2, '0')).join('');
}
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function fail(status, message, field = null) { throw Object.assign(new Error(message), { status, field }); }
export const requireThat = (condition, status = 404, message = 'Registro não encontrado.', field = null) => { if (!condition) fail(status, message, field); };
export const stmt = (c, sql, ...args) => c.env.DB.prepare(sql).bind(...args);
async function measureDb(c, action, statements = 1) {
  c.metrics ??= { start: performance.now(), dbTrips: 0, dbStatements: 0, dbMs: 0 };
  c.metrics.dbTrips++;c.metrics.dbStatements += statements;
  const start=performance.now();
  try { return await action(); } finally { c.metrics.dbMs += performance.now()-start; }
}
export const one = (c, sql, ...args) => measureDb(c,()=>stmt(c, sql, ...args).first());
export const rows = async (c, sql, ...args) => (await measureDb(c,()=>stmt(c, sql, ...args).all())).results;
export const run = (c, sql, ...args) => measureDb(c,()=>stmt(c, sql, ...args).run());
export const batch = (c, queries) => measureDb(c,()=>c.env.DB.batch(queries),queries.length);
export const readBatch = async (c, queries) => (await batch(c,queries.map(([sql,...args])=>stmt(c,sql,...args)))).map(r=>r.results||[]);
export function field(c, name, max = 255, required = true) {
  const raw = c.form?.get(name);
  requireThat(raw == null || typeof raw === 'string', 422, `Campo inválido: ${name}.`, name);
  const value = (raw ?? '').trim();
  requireThat(!required || value.length > 0, 422, `Preencha o campo ${name}.`, name);
  requireThat([...value].length <= max, 422, `O campo ${name} aceita até ${max} caracteres.`, name);
  return value;
}
export function integer(c, name, optional = false) {
  const value = field(c, name, 20, !optional);
  if (!value && optional) return null;
  requireThat(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) > 0, 422, `Número inválido: ${name}.`, name);
  return Number(value);
}
export function choice(c, name, allowed) {
  const value = field(c, name);
  requireThat(allowed.includes(value), 422, `Opção inválida: ${name}.`, name);
  return value;
}
export function institutional(c) {
  const email = field(c, 'email').toLowerCase();
  requireThat(/^[^\s@]+@(aluno\.cps\.sp\.gov\.br|fatec\.sp\.gov\.br)$/.test(email), 422, 'Use seu e-mail institucional da FATEC ou do CPS.', 'email');
  return email;
}
export function safeLink(value) {
  if (!value) return '';
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : ''; } catch { return ''; }
}
export function linkField(c, name) {
  const value = field(c, name, 255, false);
  requireThat(!value || safeLink(value), 422, 'Informe um link HTTP ou HTTPS válido.', name);
  return value || null;
}
export const slugify = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
export function page(c, size = 10) {
  const n = Math.max(1, Math.min(100000, Math.trunc(Number(c.url.searchParams.get('page')) || 1)));
  return { n, size, offset: (n - 1) * size };
}
export function returnPath(c, fallback = '/feed') {
  const raw = c.form?.get('_return');
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//') || /[\\\r\n]/.test(raw)) return fallback;
  const u = new URL(raw, c.url.origin);
  return u.origin === c.url.origin ? u.pathname + u.search + u.hash : fallback;
}
export async function redirect(c, location, message = '') {
  if(c.enhanced)return Response.json({redirect:location,message});
  if (message) await run(c, 'UPDATE web_sessions SET flash=? WHERE id=?', message, c.session.id);
  return new Response(null, { status: 303, headers: { Location: location } });
}
export function admin(c) { requireThat(c.user && ['moderador', 'coordenador'].includes(c.user.tipo), 403, 'Acesso permitido apenas à moderação e à coordenação.'); }
export function audit(c, action, target, id, details = {}) {
  // Audit metadata is an allowlist, not an arbitrary object from a request.
  const allowed={};
  for(const key of ['status','decision'])if(typeof details[key]==='string')allowed[key]=details[key].slice(0,80);
  if(c.requestId)allowed.request_id=c.requestId;
  return stmt(c, 'INSERT INTO logs_auditoria(user_id,acao,alvo_tipo,alvo_id,detalhes,ip) VALUES(?,?,?,?,?,?)',
    c.user.id, action, target, id, JSON.stringify(allowed), null);
}
export async function throttle(c, scope, limit, seconds = 60, identity = '') {
  const key = await sha(`${scope}|${identity || c.user?.id || ''}|${c.request.headers.get('CF-Connecting-IP') || 'local'}|${Math.floor(now() / seconds)}`);
  const counter = await one(c, 'INSERT INTO rate_limits(key,attempts,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 RETURNING attempts', key, now() + seconds);
  requireThat(counter.attempts <= limit, 429, 'Muitas tentativas. Aguarde um pouco e tente novamente.');
}
export async function passwordHash(password, salt = randomToken()) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${salt}$${Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('')}`;
}
export function equal(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
export async function passwordMatches(password, hash) {
  if (!/^pbkdf2\$100000\$[a-f0-9]{64}\$[a-f0-9]{64}$/.test(hash || '')) {
    // Accounts imported from PHP must recover their password before first login.
    await passwordHash(password, '0'.repeat(64));
    return false;
  }
  return equal(await passwordHash(password, hash.split('$')[2]), hash);
}
export function newPassword(c) {
  const value = c.form.get('password');
  requireThat(typeof value === 'string' && value.length >= 8 && value.length <= 200, 422, 'A senha precisa ter entre 8 e 200 caracteres.', 'password');
  requireThat(value === c.form.get('password_confirmation'), 422, 'A confirmação da senha não confere.', 'password_confirmation');
  return value;
}
export function passwordField(c,name='password') {
  const value=c.form.get(name);
  requireThat(typeof value==='string' && value.length>0 && value.length<=200,422,'Informe uma senha válida.',name);
  return value;
}
export function localDev(c) { return c.env.DEV_MODE === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(c.url.hostname); }
export async function session(c) {
  const cookie = c.request.headers.get('Cookie') || '';
  const raw = cookie.match(/(?:^|;\s*)campus_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  let s = raw ? await one(c, 'SELECT * FROM web_sessions WHERE id=? AND expires>?', await sha(raw), now()) : null;
  if (!s) {
    const token = randomToken();
    s = { id: await sha(token), user_id: null, csrf: randomToken(), expires: now() + 7200, flash: null };
    await run(c, 'INSERT INTO web_sessions(id,user_id,csrf,expires) VALUES(?,NULL,?,?)', s.id, s.csrf, s.expires);
    c.cookie = cookieValue(c, token, 7200);
  }
  c.session = s;
  c.user = s.user_id ? await one(c, `SELECT u.id,u.name,u.email,u.tipo,u.email_verified_at,p.curso_id,p.ra,p.semestre,p.turno,p.cidade,p.avatar,p.capa,p.biografia,p.perfil_publico,cu.nome curso_nome
    FROM users u LEFT JOIN perfis p ON p.user_id=u.id LEFT JOIN cursos cu ON cu.id=p.curso_id WHERE u.id=?`, s.user_id) : null;
}
function cookieValue(c, token, age) { return `campus_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${c.url.protocol === 'https:' ? '; Secure' : ''}`; }
export async function rotate(c, userId, remember = false) {
  const token = randomToken();
  const s = { id: await sha(token), csrf: randomToken(), user_id: userId, expires: now() + (remember ? 1209600 : 7200) };
  await batch(c, [stmt(c, 'DELETE FROM web_sessions WHERE id=?', c.session.id), stmt(c, 'INSERT INTO web_sessions(id,user_id,csrf,expires) VALUES(?,?,?,?)', s.id, userId, s.csrf, s.expires)]);
  c.session = s;
  c.cookie = cookieValue(c, token, remember ? 1209600 : 7200);
}
export async function upload(c, name, folder, max = 4194304) {
  const file = c.form.get(name);
  if (!file || (typeof file !== 'string' && !file.size)) return null;
  requireThat(typeof file !== 'string' && file.size <= max, 422, `Imagem inválida ou maior que ${max / 1048576} MB.`, name);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = imageMime(bytes);
  requireThat(mime, 422, 'Use uma imagem JPEG, PNG ou WebP válida.', name);
  requireThat(c.env.BUCKET, 503, 'O armazenamento de imagens ainda não foi configurado.');
  const key = `${folder}/${randomToken()}.${{ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' }[mime]}`;
  await c.env.BUCKET.put(key, bytes, { httpMetadata: { contentType: mime } });
  return key;
}
export function imageMime(b) {
  if (b.length < 12) return null;
  if ([137,80,78,71,13,10,26,10].every((v,i) => b[i] === v)) return 'image/png';
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
  if (String.fromCharCode(...b.slice(0,4)) === 'RIFF' && String.fromCharCode(...b.slice(8,12)) === 'WEBP') return 'image/webp';
  return null;
}
export function secure(response, c) {
  const r = new Response(response.body, response);
  if(c.requestId)r.headers.set('X-Request-ID',c.requestId);
  r.headers.set('X-Content-Type-Options', 'nosniff');
  r.headers.set('X-Frame-Options', 'DENY');
  r.headers.set('Referrer-Policy', 'same-origin');
  r.headers.set('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  r.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if(!r.headers.has('Cache-Control'))r.headers.set('Cache-Control', 'no-store');
  if(c.metrics)r.headers.set('Server-Timing',`app;dur=${(performance.now()-c.metrics.start).toFixed(1)}, db;dur=${c.metrics.dbMs.toFixed(1)};desc="${c.metrics.dbTrips} trips, ${c.metrics.dbStatements} statements"`);
  if (c.cookie) r.headers.append('Set-Cookie', c.cookie);
  return r;
}
