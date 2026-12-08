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

## Pagos ($7.500 transferencia, pago unico)

El DNI queda bloqueado detras de un paywall hasta que el pago se apruebe.
Flujo: el usuario ve el CVU/alias en el paywall, transfiere, carga el numero
de operacion y el backend guarda el comprobante como pendiente. El admin
recibe un aviso (Telegram o ntfy.sh) y aprueba manualmente; la app desbloquea
el DNI sola en ~20 segundos.

El backend es un Cloudflare Worker (`backend/worker.js`) con KV para el estado.

### 1. Cloudflare Worker

```bash
cd backend
npx wrangler login
npx wrangler kv namespace create PAID      # copiar el id que devuelve
# pegar el id en wrangler.toml -> [[kv_namespaces]] id
npx wrangler secret put ADMIN_KEY          # tu clave secreta (guardala)
npx wrangler deploy
```

El deploy devuelve una URL tipo `https://miargentina-pay.<cuenta>.workers.dev`.

### 2. Avisos por Telegram (recomendado) o ntfy.sh

Telegram:
1. En Telegram, hablar con @BotFather -> `/newbot` -> te da un token.
2. Crear un grupo, agregar el bot, y obtener el chat id del grupo:
   `https://api.telegram.org/bot<TOKEN>/getUpdates` (buscar `chat.id`,
   grupos empiezan con `-100`).
3. Configurar secrets:

```bash
npx wrangler secret put TG_BOT_TOKEN   # token del bot
npx wrangler secret put TG_CHAT_ID     # id del grupo
```

ntfy.sh (alternativa, push al celu sin grupo): elegir un topic secreto y
`npx wrangler secret put NTFY_TOPIC`.

### 3. App

En `index.html` completar dos constantes (~linea 736):

```js
const PAY_API = 'https://miargentina-pay.<cuenta>.workers.dev'; // URL del worker
const PAY_CVU = 'tu.cvu.o.alias';                               // CVU/alias real
```

Subir a GitHub y listo.

### Endpoints del worker

- `POST /submit {email, alias, operation, note}` — la app envia el comprobante.
- `GET /pending?key=ADMIN_KEY` — vos ves la cola de pendientes.
- `POST /approve {key, id}` — aprobás un pendiente (marcar `paid:<email>`).
- `GET /status?email=` — la app consulta si esta pago o pendiente.

Para aprobar un pago: `GET /pending?key=TU_ADMIN_KEY` te da los `id`, y
`POST /approve {"key":"TU_ADMIN_KEY","id":"<id>"}` lo desbloquea.
