// Prueba completa del contador y el panel, con Cal.com simulado. Base vacía:
// npx wrangler dev --port 8799 --persist-to /tmp/visitas --var CLAVE_PANEL:una-clave-de-prueba   y en otra ventana: node worker/prueba.js
const{chromium,devices}=require('playwright'),A=require('assert');const U='http://localhost:8799';
(async()=>{const b=await chromium.launch(),err=[];
const abre=async(o,ruta='/',ref)=>{const c=await b.newContext({...o,userAgent:(o.userAgent||'Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537.36')}),p=await c.newPage();
 p.on('pageerror',e=>err.push(e.message));p.sent=[];p.on('request',r=>r.url().endsWith('/api/visita')&&p.sent.push(JSON.parse(r.postData())));
 await p.route(/unsplash/,r=>r.abort());
 await p.route(/api\.cal\.com/,r=>{const u=r.request().url();const h={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:h});
  const d=new Date(Date.now()+3*864e5).toISOString().slice(0,10);
  const data=u.includes('slots')?{[d]:[{start:d+'T10:00:00.000+01:00'}]}:u.includes('event-types')?[{id:1,bookingFields:[]}]:{uid:'x'};
  r.fulfill({status:200,headers:h,json:{status:'success',data}})});
 await p.goto(U+ruta,{referer:ref});return p};
// 1: móvil desde Google, reserva entera
let p=await abre(devices['iPhone 13'],'/','https://www.google.com/');await p.waitForTimeout(1300);
await p.click('.first .btn');await p.waitForTimeout(1600);
await p.fill('#modelo','Seat León');await p.check('[name=trat][value=No]',{force:true});await p.click('#sig');
await p.fill('#dir','Calle Mayor 1, Coslada');await p.check('[name=gar][value=si]',{force:true});await p.click('#sig');
await p.waitForSelector('[name=dia]');await p.waitForTimeout(1000);await p.check('[name=dia]',{force:true});await p.check('[name=hora]',{force:true});await p.click('#sig');
await p.fill('#nombre','Ana Prueba');await p.fill('#tel','600111222');await p.fill('#email','ana@example.com');await p.check('#acepto',{force:true});await p.click('#sig');
await p.waitForSelector('#done:not([hidden])');await p.waitForTimeout(400);
const u=p.sent.at(-1);console.log(u);A.equal(u.paso,5);A.ok(!/Ana|Mayor|600|León|@/.test(JSON.stringify(p.sent)));
A.equal((await p.context().cookies()).length,0);A.equal(await p.evaluate(()=>localStorage.length+sessionStorage.length),0);
// 2: QR, se va  3: escritorio directo, pulsa duda
p=await abre(devices['iPhone 13'],'/#presupuesto');await p.waitForTimeout(1600);await p.close();
p=await abre({viewport:{width:1280,height:800}});await p.locator('#dudas .chip').nth(2).click();await p.waitForTimeout(1500);await p.goto(U+'/privacidad');await p.waitForTimeout(300);
// 4: entra desde Google por la página de Integral y pasa a reservar: una sola visita, con su origen y el paquete ya elegido
p=await abre(devices['iPhone 13'],'/limpieza-integral-tapiceria-coche-torrejon','https://www.google.com/');await p.waitForTimeout(1300);
await p.click('main .btn');await p.waitForURL(/#presupuesto/);await p.waitForTimeout(1600);
A.equal(await p.evaluate(()=>document.getElementById('f').elements.pk.value),'i');A.equal(p.url(),U+'/?servicio=integral#presupuesto');await p.close();
// panel
p=await abre({viewport:{width:1280,height:800}},'/panel');await p.waitForSelector('#in:not([hidden])');
await p.fill('#clave','mala');await p.click('#in button');await p.waitForFunction(()=>document.getElementById('mal').textContent.includes('no es correcta'));
await p.fill('#clave','una-clave-de-prueba');await p.click('#in button');await p.waitForSelector('#pan:not([hidden])');
const l=await p.evaluate(()=>fetch('/api/panel').then(r=>r.json()));console.log(l);A.equal(l.length,4);
A.deepEqual(l.map(x=>x.f).sort(),['Directo','Google','Google','QR del flyer']);const r=l.find(x=>x.p===5);A.equal(r.u,'Coslada');A.equal(r.k,'Mantenimiento');A.equal(r.m,1);
const g=l.find(x=>x.c.includes('Página Integral'));A.equal(g.f,'Google');A.ok(g.p>=1&&g.c.length>1);
await p.goto(U+'/');await p.waitForTimeout(1500);A.equal(await p.evaluate(()=>fetch('/api/panel').then(r=>r.json()).then(x=>x.length)),4,'la suya no cuenta');
console.log('errores',err,'OK');await b.close()})().catch(e=>{console.error(e);process.exit(1)})
