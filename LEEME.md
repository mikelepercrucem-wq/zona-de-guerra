# Zona de Guerra

Juego de guerra multijugador por equipos para celular. Se juega desde el navegador, sin instalar nada.

## Cómo jugar

1. En la computadora, haz doble clic en `INICIAR.bat`.
2. Si Windows pregunta por el firewall, permite el acceso para el tipo de red de tu Wi-Fi. Si es el Wi-Fi de tu casa, lo mejor es marcarlo antes como **red privada** (Configuración > Red e Internet > Wi-Fi > tu red) y permitir solo **redes privadas**.
3. Conecta los celulares al mismo Wi-Fi y escanea el código QR.
4. Toca **Jugar ahora**, o **Crear sala para amigos** y comparte el código de 4 letras.

La computadora debe quedar encendida mientras juegan.

## Reglas

- Dos equipos (azul y naranja), hasta 10 personas por sala. Los bots completan 4 contra 4.
- Cada bandera da 1 punto cada 3 segundos. Cada baja da 2 puntos.
- Gana quien llega a 200 puntos, o quien va adelante a los 6 minutos.
- Los matorrales te ocultan hasta que disparas o alguien se acerca.

## Controles

| Acción | Celular | Computadora |
|---|---|---|
| Moverse | Lado izquierdo | WASD o flechas |
| Apuntar y disparar | Arrastrar en el lado derecho | Ratón y clic |
| Disparar al más cercano | Tocar el lado derecho | – |
| Granada | Botón de granada | G o espacio |
| Recargar | Botón de recarga | R |

El francotirador dispara al **soltar** el dedo.

## Jugar por internet

**Enlace temporal:** haz doble clic en `JUGAR-EN-LINEA.bat`. En unos segundos muestra un enlace `https://...trycloudflare.com` y su QR. Compártelo: funciona desde cualquier lugar mientras la ventana siga abierta. El enlace cambia cada vez. Quien tenga el enlace puede entrar al juego.

**Servidor permanente:** `render.yaml` deja el proyecto listo para Render (render.com). Se sube la carpeta a un repositorio de GitHub, sin `node_modules`, y se conecta desde Render. En el plan gratuito el servidor se duerme tras 15 minutos sin uso y tarda cerca de un minuto en despertar.

## App Android

El proyecto está en `app/`. La app tiene un campo **Servidor o enlace de invitación**: pega ahí el enlace que te compartan. Si tienes un servidor permanente, escribe su dirección en `public/servidor.js` antes de crear la app y nadie tendrá que pegar nada.

Instalar: envía `ZonaDeGuerra.apk` al celular (Android 8 o superior), ábrelo y permite instalar aplicaciones de orígenes desconocidos.

Volver a crearla después de un cambio: doble clic en `CREAR-APP.bat`. Créala siempre en esta misma computadora; si no, Android pedirá desinstalar la versión anterior.

## Para modificarlo

- `public/shared.js`: mapa, armas, vida, velocidad y puntos.
- `game/room.js`: reglas de la partida. `game/bots.js`: los bots.
- `public/`: lo que se ve en el celular. `server.js`: servidor y salas.
- `npm test` ejecuta las pruebas.
