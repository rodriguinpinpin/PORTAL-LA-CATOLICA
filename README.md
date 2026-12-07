# Inscripciones y matrículas 2027

Portal de matrículas 2027 del colegio **La Católica**: frontend, servidor Node.js, consulta de DNI con ApisPerú (RENIEC), registro en el Google Sheet existente y confirmación de la matrícula por WhatsApp. El portal **no genera PDF**: los datos se guardan solo en Google Sheets y la familia confirma por WhatsApp. Estilos: `public/css/estilos.css` (base y paleta), `integraciones.css` (formulario y diálogos) e `inicio.css` (portada).

## Estructura del proyecto

```
.
├── public/                    Frontend estático (lo único que publica el servidor)
│   ├── index.html
│   ├── css/
│   │   ├── estilos.css        Base y paleta (azul marino, granate y dorado del logo)
│   │   ├── integraciones.css  Formulario, contactos, textos legales y confirmación por WhatsApp
│   │   └── inicio.css         Portada, pantalla de carga y animaciones
│   ├── js/
│   │   ├── inscripcion.js     Formulario, consulta DNI, envío y entrega por WhatsApp
│   │   └── inicio.js          Pantalla de carga e inclinación 3D de la portada
│   └── assets/img/            Logo, fondo, título y alumnos (WebP optimizados desde Elementos/)
├── api/index.js               Entrada de Vercel (expone la app Express como función)
├── backend/                   Servidor Express: API, validación y consulta de DNI
├── google-apps-script/        Script que escribe en el Google Sheet
├── scripts/iniciar.ps1        Arranque en Windows
├── docs/                      Guías de despliegue (Vercel y subdominio)
├── tests/                     Pruebas con node:test
├── vercel.json                Configuración de Vercel (rutas, función y encabezados)
├── .vscode/launch.json        Perfil F5 de Visual Studio Code
└── .env.example               Variables de entorno necesarias
```

## Portada

La portada sigue el diseño entregado "Matrículas 2027": foto del colegio teñida de azul marino, los tres alumnos a la izquierda, el logo LC arriba, el título 3D «Matrículas 2027» a la derecha y los botones granate **Alumno nuevo** y **Alumno promovido**. Al entrar se muestra una pantalla de carga con el progreso real de imágenes y fuente; luego los elementos aparecen escalonados. Con mouse o trackpad, los alumnos y el título se inclinan en 3D hacia el puntero. En pantallas táctiles o con “reducir movimiento” activado no hay inclinación, y con “reducir movimiento” tampoco hay animaciones. En celulares la portada se apila en vertical.

Las imágenes salieron de los SVG de la carpeta `Elementos/` (que eran fotos de 4–10 MB incrustadas): se extrajeron, se les aplicó su máscara de transparencia y se exportaron a WebP (en total unos 600 KB). El título se recortó sin la cinta «Inicial • Primaria • Secundaria» que el diseño deja fuera. La tipografía Poppins se carga desde Google Fonts.

## Ejecutar

Requiere Node.js 22 o superior. Instalar dependencias con `pnpm install --frozen-lockfile` (o `npm install`). Copiar `.env.example` a `.env` y ejecutar `npm start`. Abrir http://localhost:3000. No abrir `public/index.html` directamente ni usar Live Server: las rutas `/api` requieren el servidor.

En Visual Studio Code, abre la carpeta raíz del proyecto y pulsa **F5** con el perfil **Matrículas: servidor y API de DNI**. Cuando la terminal muestre `Matrículas: http://localhost:3000`, abre o recarga esa dirección. En Windows, el perfil usa `scripts/iniciar.ps1`, que también puede encontrar el Node.js de Codex si no hay una instalación en el PATH. Para que ApisPerú responda, el archivo local `.env` debe contener `APISPERU_TOKEN`.

`npm test` ejecuta la validación, la consulta DNI simulada, el flujo del formulario y de la confirmación por WhatsApp, el puente de Google Sheets simulado y las pruebas de la API, sin escribir en Google ni consumir consultas de ApisPerú.

En esta PC también se puede ejecutar `.\scripts\iniciar.ps1` desde PowerShell: usa Node instalado o el runtime local de Codex. Mantener la terminal abierta mientras se usa el sitio. La conexión de Google ya fue configurada localmente en `.env`; ese archivo no se comparte por Git.

## Conectar el Google Sheet

1. En el archivo https://docs.google.com/spreadsheets/d/1oOGKUDzX903fU2YVHHEI5ObxZYpP-Xeo7wuXhT2aZM8/edit abrir **Extensiones → Apps Script**.
2. Copiar `google-apps-script/Code.gs` al editor. Configurar el manifiesto según `appsscript.json` para usar únicamente el permiso de hojas de cálculo.
3. Generar una clave aleatoria larga (32 bytes o más). Guardarla en **Configuración del proyecto → Propiedades del script**, nombre `BACKEND_SECRET`. Guardar la misma clave en `.env` como `GOOGLE_SCRIPT_SECRET`. Nunca incluirla en el frontend ni en Git.
4. **Implementar → Nueva implementación → Aplicación web**. Ejecutar como propietario, acceso **Cualquier usuario**. Autorizar el acceso a Google Sheets. El script verifica la clave del servidor antes de acceder al documento y no ofrece lectura pública.
5. Pegar la URL terminada en `/exec` en `GOOGLE_SCRIPT_URL` de `.env` y reiniciar el servidor. Al cambiar el script, actualizar la implementación a una versión nueva.

### Datos y plantilla

- Cada alumno se ubica según grado y nivel: `Kinder I` a `Kinder III`, `1ro PRIM` a `6to PRIM`, `1ro SEC` a `5to SEC`.
- Se llena la primera fila libre desde la 6, columnas B:L: número, nombre, grado, DNI, colegio de procedencia, madre/apoderado y celular, padre/apoderado y celular, dirección, correo.
- Nunca se escriben las columnas de pagos M en adelante. El portal no muestra montos ni emite comprobantes.
- La pestaña `REGISTROS WEB` conserva la solicitud completa en JSON (todos los alumnos, parentescos, DNI, teléfonos, correo, dirección, ocupación), fecha, tipo e identificador. Las notas de los nombres guardan el identificador para recuperar envíos interrumpidos.
- Se usa un bloqueo para escrituras simultáneas y un identificador para reintentos. Un DNI ya registrado en el mismo grado no se sobrescribe. Los errores o filas agotadas aparecen en el formulario; no se anuncia éxito sin confirmación de Google.
- Si se agotan las filas preparadas, ampliar la plantilla con su formato antes de volver a enviar.

## Consulta DNI y formulario

Activar el plan de Consultas DNI/RUC en ApisPerú y configurar `APISPERU_TOKEN` en `.env`. La cuenta de esta PC ya quedó activada en el plan gratuito y el token está configurado. No incluir `.env` en Git.

El servidor consulta `https://dniruc.apisperu.com/api/v1/dni/{dni}` con `Authorization: Bearer` y devuelve únicamente nombres y dirección, si existe. El frontend consulta al completar 8 dígitos, reutiliza resultados en memoria y descarta respuestas anteriores si el DNI cambió. El DNI se envía en el cuerpo del POST, no en la URL de la web. El endpoint tiene un límite adicional de 10 consultas por minuto por IP.

La [documentación oficial de DNI](https://dniruc.apisperu.com/doc#tag/dni) incluye nombres y apellidos, **no dirección**. Por eso la dirección se solicita aparte después de la consulta; nunca se inventa ni se considera la dirección de una empresa obtenida por RUC como domicilio personal. Si falla la consulta o se agota el cupo gratuito, se ofrece completar los nombres manualmente. El formulario pide siempre **los datos de la madre y los del padre** (bloques «Datos de la madre» y «Datos del padre»): DNI y celular de cada uno son obligatorios y los nombres se completan con la consulta de DNI o manualmente. No se puede enviar la matrícula sin ambos, y la madre y el padre no pueden tener el mismo DNI; el servidor vuelve a comprobarlo. El correo, la dirección y la ocupación (opcional) son de la familia. En Sheets, cada uno ocupa su columna y su fila.

## Confirmación por WhatsApp (sin PDF)

**Enviar matrícula** funciona con un solo clic: guarda los datos en Google Sheets y, en cuanto Google confirma el registro, abre un cuadro con el mensaje de confirmación ya escrito y el botón **Confirmar por WhatsApp**, que abre el chat del colegio **+51 944 795 791** (`https://wa.me/51944795791?text=…`). Si Google no confirma el registro, no se ofrece WhatsApp. No se genera ni se descarga ningún archivo, y todo ocurre en el navegador de la familia: funciona igual en `localhost` y en Vercel, y el servidor no abre sesiones de WhatsApp.

El mensaje incluye el trámite (inscripción y matrícula, o solo matrícula), hasta cinco estudiantes con grado y DNI (si hay más, «y N alumnos más»), el nombre y el celular de la madre y del padre, y un **código de registro**: los primeros 8 caracteres del identificador guardado en la columna ID de la pestaña `REGISTROS WEB`, para que el colegio lo ubique rápido en Sheets. Ejemplo:

```
Hola, colegio La Católica. Confirmo la matrícula 2027 que acabo de registrar en el portal.
Trámite: inscripción y matrícula (alumno nuevo).
Estudiantes:
1. APELLIDOS NOMBRES · 3.º Primaria · DNI 00000001
Madre: APELLIDOS NOMBRES · cel. 900000001
Padre: APELLIDOS NOMBRES · cel. 900000002
Código de registro: 1A2B3C4D
```

- **Un solo botón:** tras guardar, el botón principal pasa a **Confirmar por WhatsApp** y vuelve a abrir el cuadro sin repetir la matrícula. Bajo el formulario queda además el enlace **Confirmar por WhatsApp**.
- **El mensaje solo sale cuando la familia pulsa Enviar** en WhatsApp: el portal nunca envía nada solo. Por eso, la fila en Sheets es la prueba del registro y el mensaje es el aviso al colegio.
- **Si se edita el formulario** después de enviar, el botón vuelve a **Enviar matrícula** y el siguiente envío es una solicitud nueva.
- Para cambiar el número del colegio hay que editar `SCHOOL_PHONE` y `SCHOOL_PHONE_LABEL` en `public/js/inscripcion.js` y los textos legales de `public/index.html` (términos y protección de datos). Las pruebas fallan si queda el número anterior.

## Publicar

El portal se publica en **Vercel** y se enlaza desde la landing de WordPress con un subdominio (por ejemplo `matricula.<dominio-del-colegio>`). La guía completa, con los registros DNS que debe crear el equipo de WordPress, está en [docs/DESPLIEGUE-VERCEL.md](docs/DESPLIEGUE-VERCEL.md).

- `public/` lo sirve la CDN de Vercel y `/api/*` lo atiende la función `api/index.js`, que usa la misma app Express que `npm start`.
- `vercel.json` repite en las páginas estáticas los encabezados de seguridad que `helmet` aplica a la API.
- En Vercel, la app confía en el proxy de Vercel (`trust proxy`) para que la comprobación de origen y los límites por IP vean al visitante real. En otro alojamiento detrás de un proxy, ajusta `trust proxy` según la topología antes de abrir el tráfico.
- Las variables `GOOGLE_SCRIPT_URL`, `GOOGLE_SCRIPT_SECRET` y `APISPERU_TOKEN` se cargan en **Vercel → Settings → Environment Variables**, nunca en el repositorio.

Antes de recibir datos reales, revisar los permisos del Sheet: contiene DNI y datos de menores y sus contactos. Mantener acceso solo para las personas autorizadas del colegio. No registrar cuerpos de solicitudes ni claves en los logs. El servidor limita solicitudes y solo publica la carpeta `public/`; el código del servidor, los scripts y `.env` no son accesibles como archivos estáticos.

No se necesita WhatsApp Business Platform: la familia envía el mensaje desde su propio WhatsApp. Un envío automático desde el colegio hacia la familia requeriría esa plataforma de Meta (cuenta verificada, plantilla aprobada y costo por mensaje).
