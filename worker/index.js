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
      CREATE INDEX IF NOT EXISTS por_dia ON visitas(dia)`);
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
  lista() {
    return this.sql.exec(`SELECT CAST(julianday(?1)-julianday(dia) AS INT) d, fuente f, movil m, vistas s, clics c, paso p, servicio k, municipio u
      FROM visitas WHERE dia > date(?1, '-182 days')`, hoy()).toArray().map(v => ({ ...v, c: JSON.parse(v.c) }));
  }
}

const enc = new TextEncoder();
async function llave(clave) {
  const k = await crypto.subtle.importKey('raw', enc.encode(clave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode('panel'))).toHex();
}
const iguales = (a, b) => a.length === b.length && crypto.subtle.timingSafeEqual(enc.encode(a), enc.encode(b));
const di = (status, headers) => new Response(null, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

export default {
  async fetch(req, env) {
    const url = new URL(req.url), post = req.method === 'POST';
    // Verificación de Search Console: va aquí y no en web/ porque Cloudflare redirige los .html y Google necesita respuesta directa
    if (url.pathname === '/google0d7835f2cc8d0539.html') return new Response('google-site-verification: google0d7835f2cc8d0539.html', { headers: { 'Content-Type': 'text/html' } });
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (post && req.headers.get('Origin') !== url.origin) return di(403);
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
