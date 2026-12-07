import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../backend/server.js';
import {validate} from '../backend/validation.js';
import {lookupDni,normalizePerson} from '../backend/dni.js';
import {existsSync,readFileSync} from 'node:fs';

export const sample={tipo:'nuevo',estudiantes:[{nombre:'ESTUDIANTE DE PRUEBA',dni:'00123456',grado:'1.º',nivel:'Primaria',procedencia:'Colegio de prueba'}],contactos:[{parentesco:'Madre',nombre:'MADRE DE PRUEBA',dni:'00012345',celular:'900000000'},{parentesco:'Padre',nombre:'PADRE DE PRUEBA',dni:'00054321',celular:'911111111'}],correo:'prueba@example.com',direccion:'Dirección de prueba',ocupacion:'Docente'};
test('validación conserva ceros y rechaza grados, DNI duplicados y parentescos inválidos',()=>{
  assert.equal(validate(sample).estudiantes[0].dni,'00123456');
  assert.throws(()=>validate({...sample,estudiantes:[{...sample.estudiantes[0],nivel:'Secundaria',grado:'6.º'}]}));
  assert.throws(()=>validate({...sample,estudiantes:[...sample.estudiantes,...sample.estudiantes]}));
  assert.throws(()=>validate({...sample,contactos:[{...sample.contactos[0],parentesco:'otro'},sample.contactos[1]]}));
});
test('validación: los datos de la madre y del padre son obligatorios',()=>{
  const [madre,padre]=sample.contactos;
  assert.deepEqual(validate(sample).contactos.map(c=>c.parentesco),['Madre','Padre']);
  assert.throws(()=>validate({...sample,contactos:[madre]}),/madre y del padre/);
  assert.throws(()=>validate({...sample,contactos:[padre]}),/madre y del padre/);
  assert.throws(()=>validate({...sample,contactos:[madre,{...padre,parentesco:'Madre'}]}),/madre y del padre/);
  assert.throws(()=>validate({...sample,contactos:[madre,{...padre,parentesco:'Apoderado/a'}]}),/madre y del padre/);
  assert.throws(()=>validate({...sample,contactos:[madre,{...padre,dni:madre.dni}]}),/mismo DNI/);
  assert.throws(()=>validate({...sample,contactos:[madre,{...padre,celular:''}]}),/celular/);
  assert.throws(()=>validate({...sample,contactos:[madre,padre,{...padre,dni:'00099999'}]}),/madre y del padre/);
});
test('ya no se genera PDF: no existe el generador ni la dependencia',()=>{
  assert.equal(existsSync(new URL('../backend/pdf.js',import.meta.url)),false);
  const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  assert.equal(Object.hasOwn(pkg.dependencies,'pdfkit'),false);
});
test('consulta DNI: nombres, dirección ausente, fallos y token solo en Authorization',async()=>{
  const result=normalizePerson({dni:'00012345',nombres:'NOMBRE PRUEBA',apellidoPaterno:'APELLIDO',apellidoMaterno:'SEGUNDO'},'00012345');
  assert.equal(result.nombre,'APELLIDO SEGUNDO NOMBRE PRUEBA');assert.equal(result.direccion,'');
  assert.throws(()=>normalizePerson({success:false},'00012345'));
  await assert.rejects(()=>lookupDni('123',{token:'secreto'}));
  await assert.rejects(()=>lookupDni('00012345',{token:''}));
  let inspected=false;
  await lookupDni('00012345',{token:'secreto',fetcher:async(url,opts)=>{
    assert.ok(!url.includes('secreto'));assert.equal(opts.headers.Authorization,'Bearer secreto');inspected=true;
    return {ok:true,json:async()=>({dni:'00012345',nombres:'PRUEBA',apellidoPaterno:'APELLIDO'})};
  }});assert.equal(inspected,true);
});
test('API: registro confirmado, error real de Google, validación y rutas privadas',async t=>{
  const received=[];
  const server=createApp({lookup:async dni=>({dni,nombre:'CONTACTO PRUEBA',direccion:''}),save:async(data,id)=>{received.push({data,id});if(data.correo==='error@example.com'){const e=new Error('Google no confirmó');e.status=502;throw e;}}}).listen(0,'127.0.0.1');
  await new Promise(r=>server.once('listening',r));
  t.after(()=>server.close());
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=(path,data,headers={})=>fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':'10000000-0000-4000-8000-000000000001',...headers},body:JSON.stringify(data)});
  assert.equal((await post('/api/matriculas',sample)).status,200);
  assert.equal(received[0].data.estudiantes[0].dni,'00123456');
  assert.equal((await post('/api/matriculas',{...sample,correo:'error@example.com'})).status,502);
  assert.equal((await post('/api/matriculas',{})).status,400);
  assert.equal((await post('/api/dni',{dni:'123'})).status,400);
  assert.equal((await (await post('/api/dni',{dni:'00012345'})).json()).nombre,'CONTACTO PRUEBA');
  assert.equal((await fetch(base+'/.env')).status,404);
  assert.equal((await fetch(base+'/google-apps-script/Code.gs')).status,404);
  // Sin PDF: guardar responde JSON aunque el navegador pida un PDF, y la ruta /api/pdf ya no existe.
  const saved=await post('/api/matriculas',sample,{Accept:'application/pdf'});
  assert.equal(saved.status,200);
  assert.match(saved.headers.get('content-type'),/application\/json/);
  const body=await saved.json();
  assert.equal(body.ok,true);assert.equal(body.alumnos,1);
  assert.equal((await post('/api/pdf',sample)).status,404);
  assert.equal((await fetch(base+'/api/whatsapp/adjuntar',{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:'{}'})).status,404);
  // Sin clave de idempotencia no se guarda.
  assert.equal((await post('/api/matriculas',sample,{'Idempotency-Key':'x'})).status,400);
  const failed=await post('/api/matriculas',{...sample,correo:'error@example.com'});
  assert.equal(failed.status,502);
  assert.match(failed.headers.get('content-type'),/application\/json/);
});
test('Vercel: api/index.js publica la app y acepta el origen HTTPS detrás del proxy',async t=>{
  // Vercel termina HTTPS en su proxy y la función recibe HTTP con X-Forwarded-Proto: https.
  const start=async app=>{const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));t.after(()=>server.close());return `127.0.0.1:${server.address().port}`;};
  const call=(host,extra={})=>fetch(`http://${host}/api/dni`,{method:'POST',headers:{'Content-Type':'application/json',Origin:`https://${host}`,'X-Forwarded-Proto':'https',...extra},body:JSON.stringify({dni:'123'})});
  process.env.VERCEL='1';
  let vercelApp;
  try { vercelApp=(await import('../api/index.js')).default; } finally { delete process.env.VERCEL; }
  assert.equal((await call(await start(vercelApp),{'X-Forwarded-For':'203.0.113.7'})).status,400,'llega a la validación: el origen HTTPS se reconoce');
  assert.equal((await call(await start(createApp()))).status,403,'fuera de Vercel no se confía en X-Forwarded-Proto');
});
test('validación acepta Kinder I, II y III y rechaza grados cruzados',()=>{
  const con=(nivel,grado)=>({...sample,estudiantes:[{...sample.estudiantes[0],nivel,grado}]});
  for(const grado of ['I','II','III']) assert.equal(validate(con('Kinder',grado)).estudiantes[0].grado,grado);
  assert.throws(()=>validate(con('Kinder','1.º')));
  assert.throws(()=>validate(con('Primaria','I')));
});
