# Conectar otro frontend

El frontend **no** habla directo con Google. Envía los datos al servidor de este repositorio, y el servidor los guarda en el Google Sheet.

```
Frontend → servidor (backend/) → Apps Script → Google Sheet
```

## 1. Ejecutar

```bash
git clone https://github.com/rodriguinpinpin/PORTAL-LA-CATOLICA.git
cd PORTAL-LA-CATOLICA
npm install
cp .env.example .env
```

Completar `.env` (pedir los valores al dueño del Sheet, por un canal privado; **nunca** subirlos a Git):

- `GOOGLE_SCRIPT_URL`: URL `/exec` del Apps Script.
- `GOOGLE_SCRIPT_SECRET`: la clave `BACKEND_SECRET` del script.
- `APISPERU_TOKEN`: opcional, solo para autocompletar nombres por DNI.

Luego `npm start` y abrir http://localhost:3000. El script de Google ya está publicado.

## 2. Poner el frontend nuevo

Colocar sus archivos en `public/` (reemplaza al actual). El servidor rechaza peticiones desde otro origen, así que si se abre con Live Server o el servidor de desarrollo de otro puerto, responderá `403`. En desarrollo con Vite u otro, usar un proxy de `/api` que quite la cabecera `Origin`.

Las pruebas de `tests/frontend.test.js` son del frontend actual; al reemplazarlo habrá que adaptarlas.

## 3. Enviar una matrícula

`POST /api/matriculas` con cabeceras `Content-Type: application/json` e `Idempotency-Key: <UUID>`. Usar `crypto.randomUUID()` y repetir el mismo valor al reintentar el mismo envío.

```js
await fetch('/api/matriculas', {
  method: 'POST',
  headers: {'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID()},
  body: JSON.stringify({
    tipo: 'nuevo',                 // 'nuevo' o 'promovido'
    estudiantes: [{                // de 1 a 50
      nombre: 'APELLIDOS Y NOMBRES',
      dni: '00000000',
      nivel: 'Kinder',             // 'Kinder', 'Primaria' o 'Secundaria'
      grado: 'I',                  // Kinder: I, II, III · Primaria: 1.º a 6.º · Secundaria: 1.º a 5.º
      procedencia: ''              // opcional
    }],
    contactos: [                   // madre y padre, con DNI distintos
      {parentesco: 'Madre', nombre: 'NOMBRE', dni: '00000001', celular: '900000000'},
      {parentesco: 'Padre', nombre: 'NOMBRE', dni: '00000002', celular: '900000000'}
    ],
    correo: 'correo@ejemplo.com',
    direccion: 'Dirección actual',
    ocupacion: ''                  // opcional
  })
});
```

- Respuesta: `{ok: true, id, alumnos}`. El servidor ya no genera PDF: tras recibir `ok: true`, el frontend actual abre WhatsApp (`https://wa.me/51944795791?text=…`) con el mensaje de confirmación escrito.
- Error: `{error: 'mensaje'}` con estado 400 (datos), 409 (DNI ya registrado), 502 o 503 (Google).
- DNI: `POST /api/dni` con `{dni}`.

El frontend debe pedir la autorización de datos personales (Ley 29733), como hace el actual.
