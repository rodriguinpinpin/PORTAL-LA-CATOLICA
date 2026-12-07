'use strict';

const $ = selector => document.querySelector(selector);
const quantity = $('#quantity');
const count = $('#count');
const students = $('#students');
const drafts = { nuevo: [], promovido: [] };
const grades = {
  Kinder: ['I', 'II', 'III'],
  Primaria: ['1.º', '2.º', '3.º', '4.º', '5.º', '6.º'],
  Secundaria: ['1.º', '2.º', '3.º', '4.º', '5.º']
};

function fields(template, prefix) {
  const fragment = $(template).content.cloneNode(true);
  for (const input of fragment.querySelectorAll('[data-key]')) {
    input.name = prefix + '[' + input.dataset.key + ']';
  }
  return fragment.firstElementChild;
}

function createStudent(index) {
  const group = fields('#student-template', 'estudiantes[' + index + ']');
  group.querySelector('legend').textContent = 'Datos del estudiante ' + (index + 1);
  const level = group.querySelector('[data-key=nivel]');
  const grade = group.querySelector('[data-key=grado]');
  level.addEventListener('change', () => {
    const options = grades[level.value] || [];
    grade.replaceChildren(new Option(options.length ? 'Selecciona el grado' : 'Primero elige el nivel', ''));
    options.forEach(value => grade.add(new Option(value, value)));
    grade.disabled = !options.length;
  });
  return group;
}

function showRegistration(route, total) {
  const records = drafts[route];
  while (records.length < total) records.push(createStudent(records.length));
  students.replaceChildren(...records.slice(0, total));
  const isNew = route === 'nuevo';
  $('#payment').textContent = isNew ? 'Alumno nuevo · Inscripción y matrícula' : 'Alumno promovido · Solo matrícula';
  $('#form-title').textContent = isNew ? 'Ficha de inscripción' : 'Ficha de matrícula';
  $('#enrollment').dataset.tipo = route;
  resetDelivery();
  $('#home').hidden = true;
  $('#registration').hidden = false;
  window.scrollTo(0, 0);
  $('#form-title').focus({ preventScroll: true });
}

function updateStepper() {
  $('#less').disabled = count.valueAsNumber <= 1;
  $('#more').disabled = count.valueAsNumber >= Number(count.max);
}

const quantities = { nuevo: 1, promovido: 1 };
let selectedRoute;

function chooseQuantity(route) {
  selectedRoute = route;
  count.value = quantities[route];
  $('.route').textContent = 'Alumno ' + route;
  $('.dialog-icon use').setAttribute('href', route === 'nuevo' ? '#person' : '#cap');
  updateStepper();
  quantity.showModal();
}

$('#new').onclick = () => chooseQuantity('nuevo');
$('#returning').onclick = () => chooseQuantity('promovido');
$('.close').onclick = () => quantity.close();
count.oninput = updateStepper;
$('#less').onclick = () => { count.stepDown(); updateStepper(); };
$('#more').onclick = () => { count.stepUp(); updateStepper(); };
updateStepper();

$('#quantity-form').onsubmit = event => {
  event.preventDefault();
  quantity.close();
  quantities[selectedRoute] = count.valueAsNumber;
  showRegistration(selectedRoute, count.valueAsNumber);
};
$('#back').onclick = () => {
  const isNew = $('#enrollment').dataset.tipo === 'nuevo';
  $('#registration').hidden = true;
  $('#home').hidden = false;
  $(isNew ? '#new' : '#returning').focus();
  window.scrollTo(0, 0);
};

// Los datos de la madre y del padre son obligatorios: siempre se muestran los dos.
$('#primary').append(fields('#contact-template', 'contactos[0]'));
$('#secondary').append(fields('#contact-template', 'contactos[1]'));

// Términos y condiciones: se muestran al terminar la pantalla de carga y no se cierran sin aceptar.
const terms = $('#terms');
const termsAccept = $('#terms-accept');
function termsAccepted() {
  try { return sessionStorage.getItem('terminos-aceptados') === '1'; } catch { return false; }
}
function showTerms() {
  if (!termsAccepted() && !terms.open) terms.showModal();
}
termsAccept.onchange = () => { $('#terms-continue').disabled = !termsAccept.checked; };
terms.addEventListener('cancel', event => { if (!termsAccepted()) event.preventDefault(); });
$('#terms-form').onsubmit = () => {
  try { sessionStorage.setItem('terminos-aceptados', '1'); } catch { /* sin almacenamiento: se acepta solo en esta vista */ }
};
document.addEventListener('portal:listo', showTerms);
if (!$('#loader')) showTerms();
document.querySelectorAll('[data-open]').forEach(button => {
  button.onclick = () => {
    const dialog = document.getElementById(button.dataset.open);
    if (dialog === terms) { termsAccept.checked = true; $('#terms-continue').disabled = false; }
    if (!dialog.open) dialog.showModal();
  };
});

// Consultas desde el servidor: el token del servicio de DNI nunca llega al navegador.
const dniCache = new Map();
const lookupTasks = new Map();
function showAddress() {
  $('#address-field').hidden=false;
  $('#enrollment').elements.direccion.disabled=false;
  $('#enrollment').elements.direccion.required=true;
}
function setupContact(group, role, title) {
  const dni=group.querySelector('[data-key=dni]');
  const name=group.querySelector('[data-key=nombre]');
  const output=group.querySelector('.lookup-name');
  const status=group.querySelector('.lookup-status');
  const manual=group.querySelector('.manual-contact');
  group.querySelector('legend').textContent=title;
  group.querySelector('[data-key=parentesco]').value=role;
  group.dataset.persona=role==='Madre'?'de la madre':'del padre';
  let timer, sequence=0;
  async function lookup(value, version) {
    status.textContent='Consultando DNI…';
    const task=(async()=>{
      try {
        const person=dniCache.get(value)||await (await request('/api/dni',{dni:value})).json();
        dniCache.set(value,person);
        if(sequence!==version || dni.value!==value)return;
        name.value=person.nombre;
        output.textContent=person.nombre;output.hidden=false;
        manual.hidden=true;manual.open=false;name.required=false;
        status.textContent='Nombres completados.';
        if(person.direccion && !$('#enrollment').elements.direccion.value)$('#enrollment').elements.direccion.value=person.direccion;
        showAddress();
      }catch(error){
        if(sequence!==version || dni.value!==value)return;
        status.textContent=error.message;
        manual.hidden=false;manual.open=true;name.required=true;
        showAddress();
      }
    })();
    lookupTasks.set(group,task);
    await task;
    if(lookupTasks.get(group)===task)lookupTasks.delete(group);
  }
  dni.addEventListener('input',()=>{
    clearTimeout(timer);sequence++;
    name.value='';name.required=false;output.hidden=true;manual.hidden=true;manual.open=false;
    status.textContent='Los nombres se completarán al ingresar los 8 dígitos del DNI.';
    if(/^\d{8}$/.test(dni.value)) {
      const value=dni.value,version=sequence;
      timer=setTimeout(()=>lookup(value,version),450);
    }
  });
  group.lookupNow=()=>{
    clearTimeout(timer);
    if(!name.value && /^\d{8}$/.test(dni.value) && !lookupTasks.has(group))return lookup(dni.value,sequence);
    return lookupTasks.get(group);
  };
}
setupContact($('#primary'),'Madre','Datos de la madre');
setupContact($('#secondary'),'Padre','Datos del padre');
async function ensureFamily() {
  const groups=[$('#primary'),$('#secondary')];
  const [motherDni,fatherDni]=groups.map(group=>group.querySelector('[data-key=dni]'));
  if(motherDni.value && motherDni.value===fatherDni.value) {
    $('#status').textContent='La madre y el padre no pueden tener el mismo DNI. Revisa los datos del padre.';
    fatherDni.focus();
    return false;
  }
  await Promise.all(groups.map(group=>group.lookupNow()));
  for(const group of groups) {
    if(!group.querySelector('[data-key=nombre]').value.trim()) {
      $('#status').textContent=`Consulta el DNI ${group.dataset.persona} o completa sus nombres manualmente.`;
      const manual = group.querySelector('.manual-contact');
      if (!manual.hidden) {
        manual.open = true;
        group.querySelector('[data-key=nombre]').focus();
      } else {
        group.querySelector('[data-key=dni]').focus();
      }
      return false;
    }
  }
  showAddress();
  return validateForm();
}

function validateForm() {
  const form = $('#enrollment');
  if (form.reportValidity()) return true;
  const field = [...form.elements].find(el => el.matches('input,select') && el.willValidate && !el.validity.valid);
  const label = field?.labels?.[0]?.firstChild?.textContent.trim();
  // Indica de quién es el campo (estudiante, madre o padre) cuando hay varios iguales.
  const owner = field?.closest('fieldset')?.querySelector('legend')?.textContent;
  $('#status').textContent = field?.name === 'consentimiento'
    ? 'Marca la autorización de tratamiento de datos personales (Ley N.° 29733) para enviar la matrícula.'
    : label
    ? `Revisa el campo «${label}»${owner ? ` (${owner})` : ''}. ${field.validationMessage}`
    : 'Revisa los campos obligatorios del formulario.';
  return false;
}

function readEnrollment() {
  const readGroup = group => Object.fromEntries([...group.querySelectorAll('[data-key]')].map(field => [field.dataset.key, field.value.trim()]));
  return {
    tipo: $('#enrollment').dataset.tipo,
    estudiantes: [...students.children].map(readGroup),
    contactos: [readGroup($('#primary')), readGroup($('#secondary'))],
    correo: $('#enrollment').elements.correo.value.trim(),
    direccion: $('#enrollment').elements.direccion.value.trim(),
    ocupacion: $('#enrollment').elements.ocupacion.value.trim()
  };
}
function setBusy(value) {
  $('#enrollment').setAttribute('aria-busy', String(value));
  $('#enrollment').querySelectorAll('input,select,button').forEach(el => {
    if(value) {el.dataset.wasDisabled=String(el.disabled); el.disabled=true;}
    else {el.disabled=el.dataset.wasDisabled==='true'; delete el.dataset.wasDisabled;}
  });
  $('#back').disabled=value;
}
async function request(path, data, headers = {}) {
  let response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', ...headers},
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(path === '/api/dni' ? 18000 : 65000)
    });
  } catch (error) {
    const message = error.name === 'TimeoutError'
      ? 'El servidor tardó demasiado en responder. Puedes volver a intentar con los datos del formulario.'
      : 'No se pudo contactar al servidor de matrículas. Revisa tu conexión a internet y vuelve a intentar.';
    throw new Error(message);
  }
  if(!response.ok) {
    const result=await response.json().catch(()=>({}));
    throw new Error(result.error || 'No se pudo completar la operación. Intenta nuevamente.');
  }
  return response;
}
// ---- Confirmación por WhatsApp ----
// El portal no genera archivos: los datos quedan en Google Sheets y, cuando Google confirma el registro,
// se abre WhatsApp con un mensaje ya escrito para el chat del colegio. Todo ocurre en el navegador de la
// familia, así funciona igual en localhost y en Vercel. WhatsApp nunca envía nada solo: la familia
// confirma pulsando «Enviar» en su aplicación.
const SCHOOL_PHONE = '51994384050';
const SCHOOL_PHONE_LABEL = '+51 994 384 050';
const LABEL_SUBMIT = 'Enviar matrícula';
const LABEL_CONFIRM = 'Confirmar por WhatsApp';
const MAX_LISTED_STUDENTS = 5; // mantiene corto el enlace de WhatsApp aunque se inscriba a muchos hermanos
const whatsappDialog = $('#whatsapp');

// Datos en memoria: nunca guardar DNI o contactos en localStorage.
let submission = null;   // {fingerprint, id, saved}
let confirmation = null; // {message, url}
let busy = false;

function gradeLabel(student) {
  return student.nivel === 'Kinder' ? `Kinder ${student.grado}` : `${student.grado} ${student.nivel}`;
}
function whatsappMessage(data, id) {
  const listed = data.estudiantes.slice(0, MAX_LISTED_STUDENTS)
    .map((student, index) => `${index + 1}. ${student.nombre} · ${gradeLabel(student)} · DNI ${student.dni}`);
  const hidden = data.estudiantes.length - listed.length;
  if (hidden > 0) listed.push(`y ${hidden} alumno${hidden > 1 ? 's' : ''} más`);
  return [
    'Hola, colegio La Católica. Confirmo la matrícula 2027 que acabo de registrar en el portal.',
    data.tipo === 'nuevo' ? 'Trámite: inscripción y matrícula (alumno nuevo).' : 'Trámite: matrícula (alumno promovido).',
    `Estudiante${data.estudiantes.length > 1 ? 's' : ''}:`,
    ...listed,
    ...data.contactos.map(contact => `${contact.parentesco}: ${contact.nombre} · cel. ${contact.celular}`),
    `Código de registro: ${id.slice(0, 8).toUpperCase()}`
  ].join('\n');
}
function showConfirmation(message) {
  $('#submit-label').textContent = LABEL_CONFIRM;
  $('#status').textContent = message;
}
function resetDelivery() {
  confirmation = null;
  if (whatsappDialog.open) whatsappDialog.close();
  $('#delivery').hidden = true;
  $('#submit-label').textContent = LABEL_SUBMIT;
  $('#status').textContent = '';
}
$('#enrollment').addEventListener('input', resetDelivery);
$('#enrollment').addEventListener('change', resetDelivery);

function prepareConfirmation(data, id) {
  const message = whatsappMessage(data, id);
  const url = `https://wa.me/${SCHOOL_PHONE}?text=${encodeURIComponent(message)}`;
  confirmation = {message, url};
  $('#whatsapp-chat').href = url;
  $('#whatsapp-open').href = url;
  $('#whatsapp-message').textContent = message;
  $('#delivery').hidden = false;
}
function openConfirmDialog() {
  if (!whatsappDialog.open) whatsappDialog.showModal();
}

// Son enlaces normales: el navegador abre WhatsApp en otra pestaña sin bloquearlo.
const OPENED = `Se abrió WhatsApp con tu mensaje para el colegio (${SCHOOL_PHONE_LABEL}). Pulsa Enviar para terminar.`;
$('#whatsapp-open').addEventListener('click', () => {
  whatsappDialog.close();
  showConfirmation(OPENED);
});
$('#whatsapp-chat').addEventListener('click', () => showConfirmation(OPENED));

$('#enrollment').onsubmit = async event => {
  event.preventDefault();
  if (busy) return;
  if (confirmation) {
    openConfirmDialog();
    return;
  }
  $('#status').textContent = '';
  if (!validateForm()) return;
  busy = true;
  let controlsLocked = false;
  try {
    $('#status').textContent = 'Verificando los datos de contacto…';
    $('#back').disabled = true;
    if (!await ensureFamily()) return;
    setBusy(true);
    controlsLocked = true;
    const data = readEnrollment();
    const fingerprint = JSON.stringify(data);
    // La misma clave en cada reintento evita registros duplicados si Google tardó en responder.
    if (submission?.fingerprint !== fingerprint) submission = {fingerprint, id: crypto.randomUUID(), saved: false};
    if (!submission.saved) {
      $('#status').textContent = 'Guardando matrícula…';
      await request('/api/matriculas', data, {'Idempotency-Key': submission.id});
      submission.saved = true;
    }
    // Un solo clic: en cuanto Google Sheets confirma el registro se ofrece la confirmación por WhatsApp.
    prepareConfirmation(data, submission.id);
    showConfirmation('Matrícula registrada. Confirma por WhatsApp para terminar.');
    openConfirmDialog();
  } catch (error) {
    $('#status').textContent = error.message;
  } finally {
    if (controlsLocked) setBusy(false);
    else $('#back').disabled = false;
    busy = false;
  }
};
