// Prueba de «Mi perfil» con el script de Google y Cal.com simulados. En una ventana:
// npx wrangler dev --port 8798 --persist-to /tmp/perfil --var CLAVE_PERFIL:clave-de-prueba-larga-1 --var SCRIPT_URL:http://localhost:8797/exec   y en otra: node worker/prueba-perfil.js [carpeta para capturas]
const{chromium,devices}=require('playwright'),A=require('assert'),http=require('http');const U='http://localhost:8798',fotos=process.argv[2];
const en=(d,h=9)=>{const x=new Date(Date.now()+d*864e5);x.setUTCHours(h,0,0,0);return x.toISOString()};let pedidos=[],citas,lento=0;
const nuevo=()=>citas=[{uid:'c1',servicio:'Mantenimiento',coche:'Skoda Octavia',inicio:en(6),estado:'reservada',total:76,premio:'olores',gratis:null,extra:0,abierta:true},{uid:'c2',servicio:'Integral',coche:'Skoda Octavia',inicio:en(-30),estado:'hecha',total:142,premio:null,gratis:null,extra:0,abierta:false},{uid:'c3',servicio:'Mantenimiento',coche:'<img src=x onerror=alert(1)>',inicio:en(-60),estado:'cancelada',total:76,premio:null,gratis:null,extra:0,abierta:false}];nuevo();
http.createServer((q,r)=>{let b='';q.on('data',x=>b+=x).on('end',()=>{const d=JSON.parse(b);pedidos.push(d);const di=x=>{const t=JSON.stringify(x);setTimeout(()=>r.end(t),lento)};
 if(d.clave!=='clave-de-prueba-larga-1')return di({error:'clave'});if(d.accion==='codigo')return di({ok:true});if(d.accion==='entrar')return di(d.codigo==='123456'?{ok:true}:{error:'codigo'});
 if(d.email!=='ana@x.es')return di({nombre:'',sellos:2,reservados:0,citas:[]});
 if(d.accion==='ver')return di({nombre:'Ana',sellos:5,reservados:citas[0].estado==='reservada'?1:0,citas:[...citas].sort((a,b)=>b.inicio<a.inicio?-1:1)});
 const viva=citas.find(c=>c.uid===d.uid&&c.abierta);
 if(!viva)return di({error:'cita'});if(d.accion==='cancelar'){viva.estado='cancelada';viva.abierta=false}else viva.inicio=new Date(d.inicio).toISOString();di({ok:true})})}).listen(8797);
(async()=>{const b=await chromium.launch(),err=[];
const abre=async(o)=>{const c=await b.newContext(o),p=await c.newPage();p.setDefaultTimeout(10000);p.on('pageerror',e=>err.push(e.message));p.on('dialog',()=>err.push('alerta'));
 await p.route(/api\.cal\.com/,r=>r.fulfill({headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},json:{data:Object.fromEntries([7,8,14].map(d=>[en(d).slice(0,10),[9,10,15].map(h=>({start:en(d,h)}))]))}}));
 await p.goto(U+'/perfil');return p};
const foto=async(p,n)=>{if(fotos){await p.waitForTimeout(250);await p.screenshot({path:`${fotos}/${n}.png`,fullPage:true})}};
const p=await abre({viewport:{width:1280,height:900}});await p.waitForSelector('#f1:visible');await foto(p,'1-entrar');
const entra=async p=>{await p.fill('#email','Ana@x.es');await p.fill('#clave','limpio-2027');await p.click('#f1 .btn');await p.waitForSelector('#dentro:not([hidden])')};
// sin sesión, con una sesión inventada o desde otra web: fuera
const api=(a,o={})=>fetch(U+'/api/perfil/'+a,{...o,headers:{Origin:U,...o.headers}}).then(r=>r.status);
A.equal(await api('ver'),401);A.equal(await api('ver',{headers:{Cookie:`perfil=YW5hQHguZXM.${Date.now()+1e9}.${'a'.repeat(64)}`}}),401);
A.equal(await api('cancelar',{method:'POST',body:'{"uid":"c1"}'}),401);A.equal(await api('codigo',{method:'POST',body:'{"email":"ana@x.es"}',headers:{Origin:'https://malo.es'}}),403);A.equal(await api('codigo',{method:'POST',body:'{"email":"x"}'}),400);
// sin contraseña creada no entra; se crea con el código; el código malo no vale
const aviso=re=>p.waitForFunction(r=>new RegExp(r).test(document.getElementById('aviso').textContent),re);
await p.fill('#email','ana@x.es');await p.fill('#clave','limpio-2027');await p.click('#f1 .btn');await aviso('no son correctos');
await p.click('#crear');await p.fill('#codigo','000000');await p.fill('#nueva','limpio-2027');await p.click('#f2 .btn');await aviso('no es correcto');await foto(p,'2-codigo');
A.equal(pedidos[1].accion,'ver'); // la ficha se prepara al pedir el código
await p.fill('#codigo','123456');await p.click('#f2 .btn');await p.waitForSelector('#dentro:not([hidden])');
A.equal(await p.textContent('#hola'),'Hola, Ana');A.equal(await p.locator('.sl .si').count(),5);A.equal(await p.locator('.sl .res').count(),1);A.equal(await p.locator('#ant li').count(),2);await foto(p,'3-perfil');
const k=(await p.context().cookies()).find(c=>c.name==='perfil');A(k.httpOnly&&k.secure&&k.sameSite==='Strict');A(!JSON.stringify(pedidos).includes('limpio'));
await p.click('text=Cambiar día u hora');await p.locator('[name=dia]').nth(1).check({force:true});await p.locator('[name=hora]').nth(2).check({force:true});await foto(p,'4-cambiar');
await p.click('text=Guardar el cambio');await p.waitForFunction(()=>/Cita cambiada/.test(document.getElementById('aviso').textContent));A.equal(citas[0].inicio,en(8,15));A(pedidos.every(x=>x.email==='ana@x.es'));
await p.click('text=Cancelar cita');await p.click('text=Sí, cancelar');await p.waitForFunction(()=>/Cita cancelada/.test(document.getElementById('aviso').textContent));A.equal(await p.locator('.sl .res').count(),0);
// con el script lento (3 s) la ficha sale al momento de la copia, y si la hoja ha cambiado se repinta sola; tras cancelar no vuelve la vieja
const quieto=()=>p.waitForFunction(()=>!document.getElementById('alDia').textContent);await quieto();
lento=3000;citas[1].coche='Seat León';let t=Date.now();await p.reload();await p.waitForSelector('#dentro:not([hidden])');t=Date.now()-t;console.log('con copia:',t,'ms, con el script a 3000 ms');A(t<1500);
A.match(await p.textContent('#ant'),/Integral, Skoda/);A.equal(await p.locator('text=Cancelar cita').count(),0);await quieto();A.match(await p.textContent('#ant'),/Seat León/);
const crudo=await p.evaluate(()=>fetch('/api/perfil/ver?ya').then(r=>r.json()));A(!('copia'in crudo));lento=0;
await p.reload();await p.waitForSelector('#dentro:not([hidden])');await p.click('#salir');await p.waitForSelector('#entra:not([hidden])');await p.reload();await p.waitForSelector('#f1:visible');
nuevo();const m=await abre(devices['iPhone 13']);await entra(m);A(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await foto(m,'5-movil');
const o=await abre({viewport:{width:1280,height:900},colorScheme:'dark'});await entra(o);await foto(o,'6-oscuro');
// contraseña mala, fuera; al cambiarla se cierran las otras sesiones y la vieja ya no vale
const n=await abre({});await n.fill('#email','ana@x.es');await n.fill('#clave','otra-cosa-1');await n.click('#f1 .btn');await n.waitForSelector('#aviso:not([hidden])');A(await n.isHidden('#dentro'));
await n.click('#crear');await n.fill('#codigo','123456');await n.fill('#nueva','nueva-clave-9');await n.click('#f2 .btn');await n.waitForSelector('#dentro:not([hidden])');await o.reload();await o.waitForSelector('#f1:visible');
await o.fill('#email','ana@x.es');await o.fill('#clave','limpio-2027');await o.click('#f1 .btn');await o.waitForSelector('#aviso:not([hidden])');A(await o.isHidden('#dentro'));
// el correo no lo decide el navegador, y a los 20 intentos se frena
await n.evaluate(()=>fetch('/api/perfil/cancelar',{method:'POST',body:JSON.stringify({uid:'c1',email:'otro@x.es'})}));A(pedidos.some(x=>x.accion==='cancelar'&&x.uid==='c1'));A(!pedidos.some(x=>x.email==='otro@x.es'));
let s;for(let i=0;i<25;i++)s=await api('entrar',{method:'POST',body:JSON.stringify({email:'ana@x.es',clave:'0'.repeat(64)})});A.equal(s,429);
A.deepEqual(err,[]);console.log('Todo bien');await b.close();process.exit()})().catch(e=>{console.error(e);process.exit(1)});
