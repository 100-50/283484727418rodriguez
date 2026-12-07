# Mi Argentina (replica local)

App web estatica y offline: replica la pantalla de inicio y la pantalla de
DNI de "Mi Argentina". Incluye registro e inicio de sesion con cuentas locales
(email + contrasena, guardadas en `localStorage`), formulario de datos del DNI,
firma dibujada en canvas y foto del DNI con eliminacion automatica de fondo.
CUIL, numero de tramite y oficina de identificacion se generan automaticamente
desde el DNI/email y no se piden en el formulario. La imagen base del DNI esta embebida
en base64 dentro de `index.html`.

## Archivos

- `index.html` — app completa, autocontenida (abrir directo desde el disco).
- `manifest.json` — manifiesto PWA.
- `sw.js` — service worker (cache offline, solo funciona bajo http/https).
- `icon.svg` — icono de la app.

## Uso local

Abrir `index.html` con cualquier navegador (Chrome Android, Safari iOS, etc.).
Desde `file://` funciona todo; el service worker solo se registra cuando se sirve
por http/https.

## Publicar en GitHub Pages e instalar en el celular

1. Subir esta carpeta a un repositorio de GitHub (Settings > Pages > Deploy from
   branch > `main` / raiz `/`). O arrastrar los archivos a un repo nuevo.
2. Esperar 1-2 minutos y abrir `https://<usuario>.github.io/<repo>/` en el celular.
3. Android (Chrome): menu ⋮ > "Agregar a pantalla principal" / "Instalar app".
   iOS (Safari): boton Compartir > "Agregar a inicio".

La primera visita descarga todo y el service worker lo deja disponible sin
conexion.

## Pagos con Mercado Pago ($7.500 pago unico)

El DNI queda bloqueado detras de un paywall hasta que el backend confirme el
pago. El backend es un Cloudflare Worker (`backend/worker.js`) que crea la
preferencia de pago en MP, recibe el webhook cuando se acredita y guarda el
estado en un KV namespace.

### 1. Mercado Pago

1. Crear una aplicacion en https://www.mercadopago.com.ar/developers (credenciales
   de produccion).
2. Copiar el **Access Token de produccion** (empieza con `APP_USR-`).

### 2. Cloudflare Worker

```bash
cd backend
npx wrangler login
npx wrangler kv namespace create PAID      # copiar el id que devuelve
# pegar el id en wrangler.toml -> [[kv_namespaces]] id
# editar wrangler.toml -> [vars] APP_URL = "https://<usuario>.github.io/<repo>/"
npx wrangler secret put MP_TOKEN           # pegar el access token de MP
npx wrangler deploy
```

El deploy devuelve una URL tipo `https://miargentina-pay.<cuenta>.workers.dev`.

### 3. App

En `index.html`, linea ~734, reemplazar:

```js
const PAY_API = 'https://TU-WORKER.TU-ACCOUNT.workers.dev';
```

por la URL real del worker. Subir el cambio y listo: el boton "Pagar con
Mercado Pago" crea la preferencia, MP redirige de vuelta a `/?mp=back`, la app
verifica el pago contra el worker y desbloquea el DNI para siempre.

### Flujo

- `POST /create {email}` -> `{init_point}` (URL de checkout de MP).
- MP paga -> webhook `POST /webhook` -> el worker consulta
  `api.mercadopago.com/v1/payments/{id}` -> si `approved`, marca
  `paid:<email>` en KV.
- La app consulta `GET /status?email=` al iniciar sesion y al abrir el paywall.
- Si el usuario vuelve de MP sin webhook aun, `GET /verify?payment_id=` hace la
  misma consulta bajo demanda.
