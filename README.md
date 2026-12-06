# Mi Argentina (replica local)

App web 100% estatica y offline: replica la pantalla de inicio y la pantalla de
DNI de "Mi Argentina". Sin login, sin backend, sin llamadas a internet. La imagen
del DNI esta embebida en base64 dentro de `index.html`.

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
