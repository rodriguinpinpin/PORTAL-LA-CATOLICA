import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';

const CHAT = /^https:\/\/wa\.me\/51994384050\?text=/;
const REGISTERED = /Matrícula registrada\. Confirma por WhatsApp para terminar/;
const html = readFileSync(new URL('../public/index.html',import.meta.url),'utf8');

function setup({saveSucceeds = true, url = 'http://localhost:3000', beforeSave, consent = true, fatherDni = '00054321', students = 2, tipo = 'nuevo'} = {}){
  const dom=new JSDOM(html,{url,runScripts:'outside-only'});
  const {window}=dom,doc=window.document;
  window.scrollTo=()=>{};
  window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const submissions = [];
  const chats = [];
  window.fetch=async(path,options)=>{
    const body=JSON.parse(options.body);
    if(path==='/api/dni')return new Response(JSON.stringify({dni:body.dni,nombre:'CONTACTO CONSULTADO',direccion:''}));
    if(path==='/api/matriculas') {
      submissions.push({body, headers: options.headers});
      await beforeSave?.();
      if (!saveSucceeds) return new Response(JSON.stringify({error: 'Google Sheets no confirmó el registro.'}), {status: 502});
      return new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json'}});
    }
    throw new Error('Ruta inesperada: ' + path);
  };
  // El script es 'use strict': se expone el generador del mensaje desde el mismo eval para probarlo.
  window.eval(readFileSync(new URL('../public/js/inscripcion.js',import.meta.url),'utf8')+'\nwindow.whatsappMessage=whatsappMessage;');
  // Los enlaces de WhatsApp se registran y no navegan (jsdom no abre pestañas).
  for (const id of ['#whatsapp-open', '#whatsapp-chat']) {
    doc.querySelector(id).addEventListener('click',e=>{e.preventDefault();chats.push({href:e.currentTarget.href,target:e.currentTarget.target});});
  }
  doc.querySelector(tipo === 'nuevo' ? '#new' : '#returning').click();
  doc.querySelector('#count').value=String(students);
  doc.querySelector('#quantity-form').dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  const fill=(selector,value,event='input')=>{const el=doc.querySelector(selector);el.value=value;el.dispatchEvent(new window.Event(event,{bubbles:true}));};
  for(let i=0;i<students;i++){
    const root=`#students fieldset:nth-child(${i+1})`;
    fill(root+' [data-key=nombre]',`ESTUDIANTE ${i+1}`);fill(root+' [data-key=dni]',String(12340+i).padStart(8,'0'));
    fill(root+' [data-key=nivel]','Primaria','change');fill(root+' [data-key=grado]','1.º');
  }
  fill('#primary [data-key=dni]','00012345');fill('#primary [data-key=celular]','900000000');
  if (fatherDni) {fill('#secondary [data-key=dni]',fatherDni);fill('#secondary [data-key=celular]','911111111');}
  fill('[name=correo]','prueba@example.com');fill('[name=direccion]','Dirección de demostración');
  doc.querySelector('[name=consentimiento]').checked = consent;
  return {dom,window,doc,fill,submissions,chats};
}
async function submit(doc, expectedStatus){
  const buttons = doc.querySelectorAll('.action-area button');
  assert.equal(buttons.length, 1);
  buttons[0].click();
  await waitFor(doc, expectedStatus);
}
async function waitFor(doc, expectedStatus){
  const status = doc.querySelector('#status');
  for (let i = 0; i < 100 && !expectedStatus.test(status.textContent); i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.match(status.textContent, expectedStatus);
}
const label = doc => doc.querySelector('#submit-label').textContent;
const dialog = doc => doc.querySelector('#whatsapp');
const messageOf = href => decodeURIComponent(href.replace(CHAT, ''));

for (const url of ['http://localhost:3000', 'https://matriculas.example']) {
  test(`(${url}) un clic guarda en Sheets y abre WhatsApp con la confirmación escrita, sin PDF`, async t => {
    const {dom, doc, submissions, chats} = setup({url});
    t.after(() => dom.window.close());
    await submit(doc, REGISTERED);
    assert.equal(submissions.length, 1);
    assert.equal(submissions[0].headers.Accept, undefined, 'ya no se pide un PDF');
    assert.match(submissions[0].headers['Idempotency-Key'], /^[0-9a-f-]{36}$/);
    assert.equal(submissions[0].body.estudiantes.length, 2);
    assert.equal(doc.querySelector('#primary [data-key=nombre]').value,'CONTACTO CONSULTADO');
    assert.deepEqual(submissions[0].body.contactos.map(c=>[c.parentesco,c.dni,c.celular]),[['Madre','00012345','900000000'],['Padre','00054321','911111111']]);
    assert.equal(doc.querySelector('#address-field').hidden,false);
    assert.equal(label(doc), 'Confirmar por WhatsApp');
    assert.equal(doc.querySelector('#delivery').hidden, false);
    assert.match(doc.querySelector('#whatsapp-chat').href, CHAT);
    // El cuadro flotante muestra el mensaje exacto que se enviará al colegio.
    assert.equal(dialog(doc).open, true);
    const href = doc.querySelector('#whatsapp-open').href;
    assert.match(href, CHAT);
    const message = messageOf(href);
    assert.equal(doc.querySelector('#whatsapp-message').textContent, message);
    assert.match(message, /^Hola, colegio La Católica\. Confirmo la matrícula 2027/);
    assert.match(message, /inscripción y matrícula \(alumno nuevo\)/);
    assert.match(message, /1\. ESTUDIANTE 1 · 1\.º Primaria · DNI 00012340/);
    assert.match(message, /2\. ESTUDIANTE 2 · 1\.º Primaria · DNI 00012341/);
    assert.match(message, /Madre: CONTACTO CONSULTADO · cel\. 900000000/);
    assert.match(message, /Padre: CONTACTO CONSULTADO · cel\. 911111111/);
    assert.ok(message.includes(`Código de registro: ${submissions[0].headers['Idempotency-Key'].slice(0, 8).toUpperCase()}`));
    assert.match(doc.querySelector('#whatsapp-help').textContent, /\+51 994 384 050/);
    doc.querySelector('#whatsapp-open').click();
    assert.equal(chats.length, 1);
    assert.match(chats[0].href, CHAT);
    assert.equal(chats[0].target, '_blank');
    assert.equal(dialog(doc).open, false);
    assert.match(doc.querySelector('#status').textContent, /Se abrió WhatsApp con tu mensaje para el colegio \(\+51 994 384 050\)/);
    // El botón principal vuelve a mostrar el cuadro sin repetir la matrícula.
    await submit(doc, /Se abrió WhatsApp/);
    assert.equal(dialog(doc).open, true);
    assert.equal(submissions.length, 1, 'no repite la matrícula');
    // El enlace bajo el formulario también abre el chat.
    doc.querySelector('#whatsapp-chat').click();
    assert.equal(chats.length, 2);
  });
}
test('alumno promovido: el mensaje indica solo matrícula', async t => {
  const {dom, doc, submissions} = setup({tipo: 'promovido', students: 1});
  t.after(() => dom.window.close());
  await submit(doc, REGISTERED);
  assert.equal(submissions[0].body.tipo, 'promovido');
  const message = messageOf(doc.querySelector('#whatsapp-open').href);
  assert.match(message, /matrícula \(alumno promovido\)/);
  assert.match(message, /^Estudiante:$/m);
});
test('Kinder se escribe como «Kinder II» en el mensaje', async t => {
  const {dom, window} = setup({students: 1});
  t.after(() => dom.window.close());
  const data = {tipo: 'nuevo', estudiantes: [{nombre: 'ALUMNO KINDER', dni: '00000001', nivel: 'Kinder', grado: 'II'}], contactos: [{parentesco: 'Madre', nombre: 'M', celular: '900000000'}, {parentesco: 'Padre', nombre: 'P', celular: '911111111'}]};
  assert.match(window.whatsappMessage(data, 'abcdef12-0000-4000-8000-000000000000'), /1\. ALUMNO KINDER · Kinder II · DNI 00000001/);
});
test('con muchos hermanos el mensaje lista cinco y el enlace sigue siendo corto', async t => {
  const {dom, window} = setup({students: 1});
  t.after(() => dom.window.close());
  const make = total => ({tipo: 'nuevo', estudiantes: Array.from({length: total}, (_, i) => ({nombre: 'ESTUDIANTE CON NOMBRE LARGO DE PRUEBA ' + (i + 1), dni: String(i).padStart(8, '0'), nivel: 'Secundaria', grado: '5.º'})), contactos: [{parentesco: 'Madre', nombre: 'MADRE CON NOMBRE MUY LARGO DE PRUEBA', celular: '900000000'}, {parentesco: 'Padre', nombre: 'PADRE CON NOMBRE MUY LARGO DE PRUEBA', celular: '911111111'}]});
  const id = 'abcdef12-0000-4000-8000-000000000000';
  const seven = window.whatsappMessage(make(7), id);
  assert.equal((seven.match(/^\d\. /gm) || []).length, 5);
  assert.match(seven, /^y 2 alumnos más$/m);
  assert.match(window.whatsappMessage(make(6), id), /^y 1 alumno más$/m);
  assert.doesNotMatch(window.whatsappMessage(make(5), id), /alumnos? más/);
  const fifty = `https://wa.me/51994384050?text=${encodeURIComponent(window.whatsappMessage(make(50), id))}`;
  assert.ok(fifty.length < 2000, `el enlace tiene ${fifty.length} caracteres`);
});
test('espera la confirmación de Google y bloquea envíos repetidos mientras guarda', async t => {
  const saved = Promise.withResolvers();
  const {dom, doc, submissions} = setup({beforeSave: () => saved.promise});
  t.after(() => { saved.resolve(); dom.window.close(); });
  await submit(doc, /Guardando matrícula/);
  const form = doc.querySelector('#enrollment');
  const button = doc.querySelector('.action-area button');
  const repeatSubmit = () => form.dispatchEvent(new dom.window.Event('submit', {bubbles:true, cancelable:true}));
  assert.equal(button.disabled, true);
  assert.equal(doc.querySelector('#back').disabled, true);
  repeatSubmit();
  assert.equal(submissions.length, 1);
  assert.equal(dialog(doc).open, false, 'no ofrece WhatsApp antes de que Google confirme');
  assert.equal(doc.querySelector('#delivery').hidden, true);
  saved.resolve();
  for (let i=0; i<100 && button.disabled; i++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(button.disabled, false);
  assert.equal(form.getAttribute('aria-busy'), 'false');
  assert.match(doc.querySelector('#status').textContent, REGISTERED);
  assert.equal(dialog(doc).open, true);
  assert.equal(submissions.length, 1);
});
test('editar el formulario después de enviar cierra el cuadro y vuelve a Enviar matrícula', async t => {
  const {dom, doc, fill, submissions} = setup();
  t.after(() => dom.window.close());
  await submit(doc, REGISTERED);
  fill('[name=correo]', 'otro@example.com');
  assert.equal(label(doc), 'Enviar matrícula');
  assert.equal(dialog(doc).open, false);
  assert.equal(doc.querySelector('#delivery').hidden, true);
  assert.equal(doc.querySelector('#status').textContent, '');
  // El siguiente envío es una solicitud nueva, con su propia clave.
  await submit(doc, REGISTERED);
  assert.equal(submissions.length, 2);
  assert.notEqual(submissions[0].headers['Idempotency-Key'], submissions[1].headers['Idempotency-Key']);
});
test('un campo obligatorio vacío muestra por qué el botón no envía', async t => {
  const {dom, doc, submissions} = setup();
  t.after(() => dom.window.close());
  doc.querySelector('[name=correo]').value = '';
  await submit(doc, /Revisa el campo «Correo electrónico»/);
  assert.equal(submissions.length, 0);
});
test('sin la autorización de la Ley 29733 no se envía la matrícula', async t => {
  const {dom, doc, submissions} = setup({consent: false});
  t.after(() => dom.window.close());
  await submit(doc, /autorización de tratamiento de datos personales \(Ley N\.° 29733\)/);
  assert.equal(submissions.length, 0);
  doc.querySelector('[name=consentimiento]').checked = true;
  await submit(doc, REGISTERED);
  assert.equal(submissions.length, 1);
});
test('los términos se muestran al cargar el portal y no se cierran sin aceptar', async t => {
  const {dom, doc} = setup();
  t.after(() => dom.window.close());
  const terms = doc.querySelector('#terms');
  assert.equal(terms.open, false);
  doc.dispatchEvent(new dom.window.Event('portal:listo'));
  assert.equal(terms.open, true);
  assert.equal(doc.querySelector('#terms-continue').disabled, true);
  const cancel = new dom.window.Event('cancel', {cancelable: true});
  terms.dispatchEvent(cancel);
  assert.equal(cancel.defaultPrevented, true);
  const accept = doc.querySelector('#terms-accept');
  accept.checked = true;
  accept.dispatchEvent(new dom.window.Event('change'));
  assert.equal(doc.querySelector('#terms-continue').disabled, false);
  doc.querySelector('#terms-form').dispatchEvent(new dom.window.Event('submit', {cancelable: true}));
  assert.equal(dom.window.sessionStorage.getItem('terminos-aceptados'), '1');
});
test('ningún texto visible menciona al proveedor de DNI', async t => {
  const {dom, doc} = setup();
  t.after(() => dom.window.close());
  await submit(doc, REGISTERED);
  assert.doesNotMatch(doc.body.textContent, /apis\s*per/i);
});
test('si falla el registro no se abre WhatsApp y el reintento usa la misma clave', async t => {
  const {dom, doc, submissions, chats} = setup({saveSucceeds: false});
  t.after(() => dom.window.close());
  await submit(doc, /Google Sheets no confirmó/);
  await submit(doc, /Google Sheets no confirmó/);
  assert.equal(submissions.length, 2);
  assert.equal(submissions[0].headers['Idempotency-Key'], submissions[1].headers['Idempotency-Key']);
  assert.equal(doc.querySelector('#delivery').hidden, true);
  assert.equal(label(doc), 'Enviar matrícula');
  assert.equal(chats.length, 0);
  assert.equal(doc.querySelector('#whatsapp').open, false);
});
test('el formulario muestra siempre los datos de la madre y del padre', async t => {
  const {dom, doc} = setup();
  t.after(() => dom.window.close());
  assert.deepEqual([...doc.querySelectorAll('.contact legend')].map(l => l.textContent), ['Datos de la madre', 'Datos del padre']);
  assert.equal(doc.querySelector('#additional'), null);
  assert.equal(doc.querySelector('#secondary').hidden, false);
  for (const field of doc.querySelectorAll('#secondary [data-key=dni], #secondary [data-key=celular]')) {
    assert.equal(field.required, true);
    assert.equal(field.disabled, false);
  }
});
test('sin los datos del padre no se envía la matrícula', async t => {
  const {dom, doc, submissions} = setup({fatherDni: ''});
  t.after(() => dom.window.close());
  await submit(doc, /Revisa el campo «DNI» \(Datos del padre\)/);
  assert.equal(submissions.length, 0);
});
test('la madre y el padre no pueden tener el mismo DNI', async t => {
  const {dom, doc, submissions} = setup({fatherDni: '00012345'});
  t.after(() => dom.window.close());
  await submit(doc, /no pueden tener el mismo DNI/);
  assert.equal(submissions.length, 0);
});
test('marca nueva: La Católica, WhatsApp 994 384 050 y ningún rastro de PDF ni del colegio anterior', () => {
  const page = new JSDOM(html).window.document;
  assert.match(html, /<title>Matrículas 2027 · La Católica<\/title>/);
  assert.doesNotMatch(html, /humboldt/i);
  assert.doesNotMatch(html, /901 ?648 ?212/);
  assert.match(page.body.textContent, /\+51 994 384 050/);
  assert.doesNotMatch(html, /pdf/i);
  assert.equal(page.querySelector('#pdf-download'), null);
  for (const img of page.querySelectorAll('img')) {
    assert.doesNotMatch(img.getAttribute('src'), /escudo|patio|inicio\//);
  }
});
