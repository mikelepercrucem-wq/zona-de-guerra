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

**Servidor permanente:** https://zona-de-guerra.onrender.com está publicado en Render, en el plan gratuito. Se duerme tras 15 minutos sin uso y tarda cerca de un minuto en despertar. Para actualizarlo: sube los cambios a GitHub y, en Render, toca **Manual Deploy > Deploy latest commit**. Eso reinicia las partidas en curso.

## App Android

El proyecto está en `app/`. La app se conecta sola al servidor permanente. Para entrar a la sala de un amigo se escribe su código de 4 letras, o se pega su enlace en **Servidor o enlace de invitación**. La dirección está en `public/servidor.js`.
Instalar: envía `ZonaDeGuerra.apk` al celular (Android 8 o superior), ábrelo y permite instalar aplicaciones de orígenes desconocidos.

Volver a crearla después de un cambio: doble clic en `CREAR-APP.bat`. Créala siempre en esta misma computadora; si no, Android pedirá desinstalar la versión anterior.

## Ludo con Trampas

Segundo juego, en 3D, dentro del mismo servidor: agrega `/ludo/` a la dirección (por ejemplo http://localhost:3000/ludo/). De 1 a 4 personas; los bots completan la mesa. En línea: https://zona-de-guerra.onrender.com/ludo/. Su app está en `app-ludo/` y se crea con `CREAR-APP-LUDO.bat`. Reglas en `game/ludo.js`, tablero en `public/ludo/reglas.js` personas animadas en `public/ludo/personas.js` y escena en `public/ludo/escena.js`. Usa three.js (licencia MIT, en `public/ludo/vendor`).

## Frente de Acero

Tercer juego, de estrategia en tiempo real y en 3D: agrega `/acero/` a la dirección (por ejemplo http://localhost:3000/acero/). De 1 a 4 personas, en duelo, equipos o todos contra todos; los bots completan la partida. Mapa, precios, daño y velocidades en `public/acero/reglas.js`; reglas en `game/acero.js`; bots en `game/acero-bot.js`; modelos en `public/acero/modelos.js`. Su app está en `app-acero/` y se crea con `CREAR-APP-ACERO.bat`.

## Para modificarlo

- `public/shared.js`: mapa, armas, vida, velocidad y puntos.
- `game/room.js`: reglas de la partida. `game/bots.js`: los bots.
- `public/`: lo que se ve en el celular. `server.js`: servidor y salas.
- `npm test` ejecuta las pruebas.
