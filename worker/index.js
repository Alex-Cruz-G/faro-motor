// Contador de visitas sin cookies ni datos personales. Una fila por visita; el id nace en la página y muere al cerrarla.
// La contraseña del panel es el secreto CLAVE_PANEL de Cloudflare (12 caracteres o más).
import { DurableObject } from 'cloudflare:workers';

const texto = (x, max) => typeof x === 'string' && x.length <= max ? x.replace(/[\u0000-\u001f]/g, ' ').trim() : '';
const entero = (x, max) => Number.isInteger(x) && x >= 0 && x <= max ? x : 0;
const hoy = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });

export function fuente({ ref, utm, calc }, ua) {
  const h = texto(ref, 100).toLowerCase(), u = texto(utm, 40).toLowerCase();
  if (/maps|ficha/.test(u)) return 'Google Maps';
  if (/instagram/.test(u + h + ua.toLowerCase())) return 'Instagram';
  if (/tiktok/.test(u + h) || /musical_ly|bytedance|tiktok/i.test(ua)) return 'TikTok';
  if (/(^|\.)google\./.test(h) || h.includes('googlequicksearchbox')) return 'Google';
  if (/facebook/.test(h) || /FBAN|FBAV/.test(ua)) return 'Facebook';
  if (/bing\.|duckduckgo|ecosia|yahoo/.test(h)) return 'Otros buscadores';
  if (h && !/faromotor\.es$/.test(h)) return 'Otras webs';
  return calc === true && !h ? 'QR del flyer' : 'Directo';
}

export class Visitas extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS visitas(id TEXT PRIMARY KEY, dia TEXT NOT NULL, fuente TEXT, movil INT, vistas INT, clics TEXT, paso INT, servicio TEXT, municipio TEXT);
      CREATE INDEX IF NOT EXISTS por_dia ON visitas(dia);
      CREATE TABLE IF NOT EXISTS claves(quien TEXT PRIMARY KEY, clave TEXT NOT NULL, desde INT NOT NULL);
      CREATE TABLE IF NOT EXISTS fichas(quien TEXT PRIMARY KEY, datos TEXT NOT NULL, desde INT NOT NULL)`);
  }
  guarda(v) {
    const dia = hoy(), [ya] = this.sql.exec('SELECT clics FROM visitas WHERE id=?', v.id).toArray(), nueva = !ya;
    if (nueva) {
      // shortcut: 3.000 visitas al día para que nadie agote el plan gratis, subir si algún día se llega
      if (this.sql.exec('SELECT count(*) n FROM visitas WHERE dia=?', dia).one().n >= 3000) return;
      this.sql.exec("DELETE FROM visitas WHERE dia < date(?, '-25 months')", dia);
    } else v.clics = JSON.stringify([...new Set([...JSON.parse(ya.clics), ...JSON.parse(v.clics)])].slice(0, 30));
    this.sql.exec(`INSERT INTO visitas VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET vistas=vistas|excluded.vistas, clics=excluded.clics,
      paso=max(paso,excluded.paso), servicio=coalesce(excluded.servicio,servicio), municipio=coalesce(excluded.municipio,municipio)`,
      v.id, dia, v.fuente, v.movil, v.vistas, v.clics, v.paso, v.servicio, v.municipio);
  }
  // Frena a quien prueba correos o códigos sin parar. Solo en memoria: no se guarda ninguna IP.
  frena(ip) { // ip, o el correo con el que se intenta entrar
    const ahora = Date.now(), f = this.intentos ??= new Map();
    if (f.size > 5000) f.clear();
    const l = (f.get(ip) || []).filter(t => ahora - t < 6e5);
    f.set(ip, [...l, ahora]);
    return l.length >= 20;
  }
  // Contraseñas de «Mi perfil» (instancia «perfiles»): ni el correo ni la contraseña se guardan, solo sus huellas.
  clave(quien) { return this.sql.exec('SELECT clave, desde FROM claves WHERE quien=?', quien).toArray()[0] || null; }
  ponClave(quien, clave) { this.sql.exec('INSERT OR REPLACE INTO claves VALUES(?,?,?)', quien, clave, Date.now()); }
  // Copia cifrada de las citas y sellos de cada cliente, para enseñarlos al momento mientras se pregunta al script (tarda segundos).
  ficha(quien) { return { clave: this.clave(quien), datos: this.sql.exec("SELECT datos FROM fichas WHERE quien=? AND desde > ?", quien, Date.now() - 30 * 864e5).toArray()[0]?.datos || '' }; }
  // «desde» es cuándo se preguntó: una respuesta vieja que llega tarde no pisa a una nueva ni a un cambio hecho después
  ponFicha(quien, datos, desde) {
    this.sql.exec('DELETE FROM fichas WHERE desde < ?', Date.now() - 30 * 864e5);
    this.sql.exec('INSERT INTO fichas VALUES(?,?,?) ON CONFLICT(quien) DO UPDATE SET datos=excluded.datos, desde=excluded.desde WHERE excluded.desde >= desde', quien, datos, desde);
    this.ctx.storage.setAlarm(Date.now() + 31 * 864e5);
  }
  alarm() { this.sql.exec('DELETE FROM fichas WHERE desde < ?', Date.now() - 30 * 864e5); }
  lista() {
    return this.sql.exec(`SELECT CAST(julianday(?1)-julianday(dia) AS INT) d, fuente f, movil m, vistas s, clics c, paso p, servicio k, municipio u
      FROM visitas WHERE dia > date(?1, '-182 days')`, hoy()).toArray().map(v => ({ ...v, c: JSON.parse(v.c) }));
  }
}

const enc = new TextEncoder();
async function llave(clave, para = 'panel') {
  const k = await crypto.subtle.importKey('raw', enc.encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(para))).toHex();
}
const iguales = (a, b) => a.length === b.length && crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b));
const di = (status, headers) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// «Mi perfil»: aquí se comprueba quién es el cliente; las citas y los sellos los da el script de Google (Codigo.gs).
// La contraseña no llega nunca: el navegador manda su huella (PBKDF2, 600.000 vueltas) y aquí se guarda otra huella hecha con CLAVE_PERFIL.
// Si se cambia CLAVE_PERFIL, cada cliente tiene que crear su contraseña otra vez.
// Necesita dos secretos en Cloudflare: CLAVE_PERFIL (20 letras o más, igual que en el script) y SCRIPT_URL (la URL /exec).
const DIAS_SESION = 30;
async function script(env, cuerpo) {
  const r = await fetch(env.SCRIPT_URL + '?perfil=1', { method: 'POST', body: JSON.stringify({ ...cuerpo, clave: env.CLAVE_PERFIL }), signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error('script ' + r.status);
  const d = await r.json();
  if (d.error === 'clave') throw new Error('CLAVE_PERFIL no coincide con la del script');
  return d;
}
// La ficha se guarda cifrada con una llave que sale de CLAVE_PERFIL y del correo
const aes = async (env, email) => crypto.subtle.importKey('raw', Uint8Array.fromHex(await llave(env.CLAVE_PERFIL, 'ficha ' + email)), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function cifra(env, email, x) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return iv.toHex() + new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(env, email), enc.encode(JSON.stringify(x)))).toHex();
}
async function descifra(env, email, t) {
  try {
    const b = Uint8Array.fromHex(t);
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, await aes(env, email), b.slice(12))));
  } catch { return null; } // sin copia o con otra CLAVE_PERFIL: se pregunta al script
}
/** Pregunta al script y guarda la copia. */
async function verScript(env, perfiles, quien, email, soloConCitas) {
  const desde = Date.now(), x = await script(env, { accion: 'ver', email });
  if (!x.error && (x.citas.length || !soloConCitas)) await perfiles.ponFicha(quien, await cifra(env, email, x), desde);
  return x;
}
async function perfil(req, env, ctx, accion) {
  if ((env.CLAVE_PERFIL || '').length < 20 || !env.SCRIPT_URL) return di(503);
  const galleta = (v, dura) => ({ 'Set-Cookie': `perfil=${v}; Path=/api/perfil; Max-Age=${dura}; HttpOnly; Secure; SameSite=Strict` });
  if (accion === 'salir') return di(204, galleta('', 0));
  let d = {};
  if (req.method === 'POST') {
    const t = await req.text();
    if (t.length > 1000) return di(413);
    try { d = JSON.parse(t) || {}; } catch { return di(400); }
  }
  try {
    // weur: que estén cerca de los clientes y no de quien los estrene
    const cerca = n => env.VISITAS.getByName(n, { locationHint: 'weur' }), perfiles = cerca('perfiles'), firma = x => llave(env.CLAVE_PERFIL, x);
    if (accion === 'codigo' || accion === 'entrar' || accion === 'crear') {
      const email = texto(d.email, 120).toLowerCase();
      if (!/^[^\s@|]+@[^\s@|]+\.[^\s@|]+$/.test(email)) return di(400);
      const freno = cerca('freno-eu'), quien = await firma('correo ' + email);
      if ((await Promise.all([freno.frena(req.headers.get('CF-Connecting-IP') || ''), accion === 'entrar' && freno.frena('correo ' + email)])).some(Boolean)) return di(429);
      if (accion === 'codigo') {
        // Se contesta igual y al momento, exista o no: así nadie averigua quién es cliente
        // Y mientras lee el correo se prepara su ficha, para que la primera vez también salga al momento
        ctx.waitUntil(script(env, { accion, email }).then(() => verScript(env, perfiles, quien, email, true)).catch(e => console.error('perfil codigo', e.message)));
        return di(204);
      }
      if (!/^[0-9a-f]{64}$/.test(d.clave)) return di(400);
      const huella = await firma(`clave ${email} ${d.clave}`);
      if (accion === 'crear') {
        if (!/^\d{6}$/.test(d.codigo) || !(await script(env, { accion: 'entrar', email, codigo: d.codigo })).ok) return di(401);
        await perfiles.ponClave(quien, huella);
      } else if (!iguales((await perfiles.clave(quien))?.clave || '', huella)) return di(401);
      const datos = `${btoa(String.fromCharCode(...enc.encode(email))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')}.${Date.now() + DIAS_SESION * 864e5}`;
      return di(204, galleta(`${datos}.${await firma('sesion ' + datos)}`, DIAS_SESION * 86400));
    }
    const [, datos, quien, hasta, sello] = /(?:^|; )perfil=(([\w-]+)\.(\d+))\.([0-9a-f]{64})/.exec(req.headers.get('Cookie') || '') || [];
    if (!datos || +hasta < Date.now() || !iguales(sello, await firma('sesion ' + datos))) return di(401);
    const email = new TextDecoder().decode(Uint8Array.from(atob(quien.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
    // Al cambiar la contraseña se cierran las sesiones que hubiera abiertas
    const suyo = await firma('correo ' + email), { clave: suya, datos: copia } = await perfiles.ficha(suyo);
    if (!suya || +hasta - DIAS_SESION * 864e5 < suya.desde) return di(401);
    const json = (x, status = 200) => Response.json(x, { status, headers: { 'Cache-Control': 'no-store' } });
    if (accion === 'ver') {
      // «copia» avisa a la página de que tiene que volver a pedirlo con ?ya para ponerlo al día
      const x = !new URL(req.url).searchParams.has('ya') && await descifra(env, email, copia);
      if (x) return json({ ...x, copia: true });
      const nueva = verScript(env, perfiles, suyo, email);
      ctx.waitUntil(nueva.catch(() => {})); // aunque cierre la página, la copia queda al día
      return json(await nueva);
    }
    const x = await script(env, { accion, email, uid: texto(d.uid, 100), inicio: texto(d.inicio, 40) });
    if (!x.error) await perfiles.ponFicha(suyo, '', Date.now()); // la copia ya no vale
    return json(x, x.error ? 409 : 200);
  } catch (e) { console.error('perfil', accion, e.message); return di(502); }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), post = req.method === 'POST';
    // Verificación de Search Console: va aquí y no en web/ porque Cloudflare redirige los .html y Google necesita respuesta directa
    if (url.pathname === '/google0d7835f2cc8d0539.html') return new Response('google-site-verification: google0d7835f2cc8d0539.html', { headers: { 'Content-Type': 'text/html' } });
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (post && req.headers.get('Origin') !== url.origin) return di(403);
    const accion = /^\/api\/perfil\/(codigo|entrar|crear|ver|cancelar|cambiar|salir)$/.exec(url.pathname)?.[1];
    if (accion && post !== (accion === 'ver')) return perfil(req, env, ctx, accion);
    const buena = (env.CLAVE_PANEL || '').length >= 12 ? await llave(env.CLAVE_PANEL) : null;
    const cookie = /(?:^|; )panel=([0-9a-f]{64})/.exec(req.headers.get('Cookie') || '')?.[1] || '';
    const dentro = !!buena && iguales(cookie, buena);
    const base = () => env.VISITAS.getByName('web');

    if (url.pathname === '/api/visita' && post) {
      const ua = req.headers.get('User-Agent') || '';
      // Las visitas de quien ha entrado en el panel (Alejandro) no cuentan
      if (dentro || !env.VISITAS || /bot|crawl|spider|headless|lighthouse|preview/i.test(ua)) return di(204);
      const t = await req.text();
      if (t.length > 3000) return di(413);
      let v; try { v = JSON.parse(t); } catch { return di(400); }
      if (!/^[0-9a-f-]{36}$/.test(v?.id)) return di(400);
      const paso = entero(v.paso, 5);
      await base().guarda({
        id: v.id, fuente: fuente(v, ua), movil: /Mobi|Android|iPhone/i.test(ua) ? 1 : 0, vistas: entero(v.vistas, 511), paso,
        clics: JSON.stringify((Array.isArray(v.clics) ? v.clics : []).slice(0, 30).map(c => texto(c, 80)).filter(Boolean)),
        servicio: paso > 2 && ['Mantenimiento', 'Integral'].includes(v.servicio) ? v.servicio : null,
        municipio: paso > 2 && texto(v.municipio, 40) || null,
      });
      return di(204);
    }
    if (url.pathname === '/api/entrar' && post) {
      if (!buena) return di(503);
      const t = await req.text();
      if (t.length > 200 || !iguales(await llave(t || ' '), buena)) return di(401);
      return di(204, { 'Set-Cookie': `panel=${buena}; Path=/; Max-Age=34560000; HttpOnly; Secure; SameSite=Strict` });
    }
    if (url.pathname === '/api/panel' && req.method === 'GET') {
      if (!buena) return di(503);
      if (!dentro) return di(401);
      return Response.json(await base().lista(), { headers: { 'Cache-Control': 'no-store' } });
    }
    return di(404);
  },
};
