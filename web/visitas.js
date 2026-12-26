// Cuenta la visita sin cookies y sin guardar nada en el navegador. Nunca envía nombre, dirección, coche, teléfono ni correo.
{
const url=new URL(location),de=url.searchParams.get('v'),pagina=document.body.dataset.pagina,reserva=document.getElementById('presupuesto');
const v={id:/^[0-9a-f-]{36}$/.test(de)?de:crypto.randomUUID(),ref:document.referrer?new URL(document.referrer).hostname:'',utm:new URLSearchParams(location.search).get('utm_source')||'',calc:location.hash==='#presupuesto',vistas:pagina?0:1,clics:pagina?['Página '+pagina]:[],paso:0};
// Entre la portada y las páginas de servicio el número de visita viaja en el enlace (?v=): así es una sola visita y no se pierde de dónde vino
if(de){url.searchParams.delete('v');history.replaceState(history.state,'',url)}
const manda=()=>navigator.sendBeacon('/api/visita',JSON.stringify(v));
const PARTES=['.first','#servicios','#servicios+section','#proceso','#empresas','#nosotros','#zona','#dudas','#presupuesto'].map(s=>document.querySelector(s));
// Una parte cuenta como vista si está un segundo en el centro de la pantalla
const reloj=new Map(),ojo=new IntersectionObserver(l=>l.forEach(({target:t,isIntersecting:si})=>{clearTimeout(reloj.get(t));
 if(si)reloj.set(t,setTimeout(()=>{const i=PARTES.indexOf(t);v.vistas|=1<<i;if(i===8)v.paso=Math.max(v.paso,1)},1000))}),{rootMargin:'-35% 0px'});
PARTES.forEach(p=>p&&ojo.observe(p));
document.addEventListener('click',e=>{const b=e.target.closest?.('a,button');if(!e.isTrusted||!b||b.closest('#f'))return;
 const otra=b.origin===location.origin&&/^\/($|lavado-|limpieza-)/.test(b.pathname)&&!b.getAttribute('href').startsWith('#');
 if(otra){const u=new URL(b.href);u.searchParams.set('v',v.id);b.href=u}
 const t=b.textContent.trim().replace(/\s+/g,' '),sitio=b.closest('article')?.querySelector('h3')?.textContent||(b.closest('header')?'menú':b.closest('.first')?'portada':'');
 const n=(b.matches('.chip')?'Duda: '+t:b.matches('.brand')?'Logo':t.includes('@')?'Escribir un correo':t==='Pedir cita'&&sitio?`${t} (${sitio})`:t).slice(0,80);
 if(n&&!v.clics.includes(n)&&v.clics.length<30)v.clics.push(n);if(otra)manda()},true);
// Pasos de la reserva: 2 = ha puesto su coche, 3 = ve su precio, 4 = ha elegido hora, 5 = reservado
const pasos=[...document.querySelectorAll('#f .paso')],hecho=document.getElementById('done');
if(reserva)new MutationObserver(()=>{const p=hecho&&!hecho.hidden?5:pasos.findIndex(x=>!x.hidden)+1;if(p<2||p<=v.paso)return;v.paso=p;
 if(p>2){const f=new FormData(document.getElementById('f'));v.servicio={m:'Mantenimiento',i:'Integral'}[f.get('pk')];const m=municipio(f.get('dir')||'');v.municipio=m==='otro'?'Otros municipios':m}manda()
}).observe(reserva,{subtree:true,attributeFilter:['hidden']});
setTimeout(manda,1000);
document.addEventListener('visibilitychange',()=>document.visibilityState==='hidden'&&manda());
}
