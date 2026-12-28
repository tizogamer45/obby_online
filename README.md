# 🎮 OBBY ONLINE

Juego de **parkour 3D multijugador** estilo los obby de Roblox: saltás plataformas, esquivás obstáculos y competís con tus amigos por llegar primero a la meta. Cada uno juega desde su celular o compu, entrando a una **sala con código de 4 letras**.


<p align="center">
  <img src="screenshots/2-juego.png" width="49%" alt="Dos jugadores en el obby">
  <img src="screenshots/3-voz.png" width="49%" alt="Chat de voz con 3 jugadores">
</p>
<p align="center">
  <img src="screenshots/1-menu.png" width="62%" alt="Menú principal">
  <img src="screenshots/4-movil.png" width="26%" alt="Vista en celular">
</p>

---

## ▶️ Cómo jugar

1. Abrí el juego en el link publicado (o en `http://localhost:3000` si lo corrés vos).
2. Escribí tu nombre → **CREAR SALA**.
3. Aparece un código tipo `T9BM` arriba a la izquierda.
4. Mandale el link con **COPIAR LINK** a tus amigos (o pasales el código para que entren con **ENTRAR**).
5. Cuando estén todos, ¡a correr!

**Controles**

| Acción | Compu | Celular |
|---|---|---|
| Mover | `WASD` o flechas | joystick izquierdo |
| Saltar | `Espacio` | botón **SALTAR** |
| Mirar | mouse (click para bloquear) | arrastrar en la mitad derecha |
| Zoom | rueda del mouse | — |
| Hablar (push-to-talk) | mantener `V` | — |
| Mutear micrófono | `M` | botón 🎤 |

El tiempo arranca cuando te movés por primera vez. Si te caés o te agarra un obstáculo, volvés al último **checkpoint** (las plataformas verdes/turquesas).

---

## 🎧 Chat de voz

Cada sala tiene su propio chat de voz. Se entra con el botón **🎧 UNIRSE A VOZ** (el navegador va a pedir permiso de micrófono) y desde ahí:

- **🎤 / 🔇** o la tecla `M` → mute on/off.
- **Mantener `V`** → push-to-talk: hablás solo mientras la apretás (sirve aunque estés muteado).
- **✕** → salir del chat de voz.
- En la lista de jugadores, el puntito al lado de cada nombre dice quién está en voz (**celeste**) y **parpadea en verde cuando esa persona está hablando**.

> 🎧 **Usá auriculares.** Con micrófono abierto y parlantes, el audio de los demás vuelve por el micrófono y se genera eco. Con auris se escucha limpio.

**Cómo está hecho**: es WebRTC *mesh* peer-to-peer — el audio va directo entre las computadoras de los jugadores, no pasa por el servidor. El servidor solo hace de "señal" (intercambia las ofertas/answers de conexión), por WebSocket o por el respaldo HTTP. Para que dos personas siempre acuerden quién inicia la conexión, la regla es que **arranca el que tiene el id más chico**, así nunca chocan las ofertas.

**Límites prácticos**:
- Pensado para **4 a 6 personas**; hasta 8 funciona. Cada uno se conecta con todos los demás, así que con mucha gente crece el consumo de subida.
- Usa servidores **STUN** públicos (Google/Cloudflare) para atravesar routers. En redes muy cerradas (algunas oficinas, algunos 4G con CGNAT simétrico) la conexión puede no establecerse; si eso pasa, el juego te avisa con un mensaje ("no se pudo conectar la voz con X"). Para blindarlo al 100% haría falta un servidor **TURN** propio (ej. coturn) — se agrega en `ICE.iceServers` dentro de `public/game.js`.
- Requiere **HTTPS** (o `localhost`): los navegadores no dan micrófono en HTTP. La versión publicada en Render ya es HTTPS.

---

## 🗺️ El nivel (~283 m, 53 bloques)

| Zona | Qué hay |
|---|---|
| **Calentamiento** | saltos simples para tomar confianza |
| **Zigzag** | plataformas alternadas a los costados |
| **Escalera** | subidas y bajadas |
| **Puente móvil** | plataforma naranja que va y viene |
| **Camas elásticas** | te lanzan 8 metros para arriba |
| **Sala de obstáculos** | paredes rojas deslizantes + bolas giratorias |
| **Viga** | paso angosto con paredes que tapan el camino |
| **Plataformas frágiles** | desaparecen 0,5 s después de pisarlas |
| **Sprint final** | últimos saltos y la meta dorada |

Hay 5 checkpoints repartidos. Todo el juego es determinístico (misma semilla = mismo nivel para todos).

---

## 🔒 Control de acceso

Hay dos candados, y se pueden usar juntos:

**1. Clave de la sala (la principal, se define adentro del juego)**
Cuando creás una sala, podés escribir una **clave** en el campo "Clave de la sala". Si la ponés:

- Solo entra quien la sepa (si alguien pone otra, el servidor lo rechaza).
- Es **solo tuya**: la definís vos al crear la sala, no está escrita en ningún archivo del juego.
- Cada sala puede tener su propia clave, y podés cambiarla creando una sala nueva.
- En la barra de arriba te aparece el código con un candado 🔒 para que te acuerdes.

Si dejás el campo vacío, la sala queda sin clave (igual protegida por la aprobación del anfitrión).

**1a. Dos links: uno tuyo y uno para los pibes (HOST_KEY)**

Seteando `HOST_KEY` en el servidor se separan dos direcciones:

| Link | Quién | Qué puede hacer |
|---|---|---|
| `https://tu-app.onrender.com/?h=TU_CLAVE` | **Vos** (anfitrión) | Crear salas, aceptar jugadores |
| `https://tu-app.onrender.com` | **Los pibes** | Solo entrar a una sala con el link o el código |

- Sin el `?h=TU_CLAVE` **nadie puede crear salas** (el servidor lo rechaza, no es solo que el botón esté oculto).
- **Contraseña de administrador** (`ADMIN_PASS`): aunque alguien reciba el link del anfitrión por error, le aparece una pantalla que pide la contraseña y no puede hacer nada sin ella. Se escribe una vez y el navegador la recuerda.
- La clave queda guardada en el navegador: al anfitrión le alcanza con abrir el link una vez.
- Si `HOST_KEY` está vacía, todos pueden crear salas (modo abierto).

```bash
HOST_KEY=tuclave ADMIN_PASS=jefe123 node server.js
```

| Variable | Para qué | Dónde aparece |
|---|---|---|
| `HOST_KEY` | marca el link del anfitrión | en la URL: `?h=...` |
| `ADMIN_PASS` | contraseña que se tipea | nunca en la URL |

**1b. Clave de acceso global (opcional, para todo el juego)**
Capa extra para cerrar el juego entero. Se activa con la variable de entorno `ACCESS_CODE`:

```bash
ACCESS_CODE=tuclave node server.js
```

Si está puesta, la pantalla de inicio pide la clave y **nadie entra sin ella** (tampoco puede crear salas). Si no está puesta, el juego queda abierto y el servidor lo avisa en el log con un ⚠️.

En Render: **Environment ▸ Add Environment Variable** → `ACCESS_CODE` = tu clave → redeploy.

**2. Aprobación del anfitrión (siempre activa)**
El primero que entra a una sala es el **anfitrión**. Cada jugador nuevo queda en una pantalla de *"Esperando permiso"* y al anfitrión le aparece un panel con **ACEPTAR / ✕**. Recién ahí entra a jugar. Si el anfitrión rechaza, el jugador ve *"No te aceptaron"* y no se puede reconectar solo.

Si el anfitrión se va, el mando pasa automáticamente al jugador más antiguo de la sala (le avisa con 👑).

> La clave se guarda en el navegador para no tener que escribirla cada vez. Es una clave compartida del grupo: no es autenticación de verdad, es para que no entre cualquiera.

---

## 🌐 Cómo compartirlo con amigos (importante)

Hay dos formas de conectarse, y el juego **elige automáticamente**:

- **WebSocket** (rápido, ~15 actualizaciones/seg) si el servidor lo permite.
- **HTTP polling** (respaldo) si un proxy bloquea los WebSocket — el juego lo detecta solo y sigue andando.

### Opción A · Preview de Arena (rápido, para probar entre 2)
El preview de este workspace sirve para probar, pero el proxy de preview puede pedir un token de acceso, así que **puede que no abra en el celular de un amigo**. Para eso está la opción B.

### Opción B · Netlify (requiere "Netlify Server") — *archivos opcionales, no incluidos*

> Los archivos `netlify.toml` y `netlify/server/index.ts` los sacamos del repo porque vamos con Render. Si algún día querés Netlify, hay que volver a agregarlos (pedímelos).

Un sitio estático normal en Netlify **no sirve**: el juego necesita un proceso que mantenga el WebSocket abierto y guarde las salas en memoria, y las Netlify Functions atienden una request y terminan.

Desde noviembre de 2026 existe **Netlify Server**, un backend Node de larga duración con WebSockets que corre Express tal cual. La adaptación ya está hecha en el repo:

- `netlify/server/index.ts` → arranca el mismo `server.js`.
- `netlify.toml` → publica `public/` como sitio y deja el resto al servidor.

Pasos: subí el repo a GitHub → Netlify → **Add new site ▸ Import an existing project** → elegí el repo → Deploy. No hace falta configurar nada más.

Cosas a saber (plan Free, Early Access):
- Corre **1 sola instancia** y **se apaga a los 5 minutos sin requests** (el primero que entra espera unos segundos).
- Se cobra contra créditos: **3 créditos por GB-hora** de instancia encendida. Como se apaga sola, jugar 2 horas son ~6 créditos. Revisá el saldo en tu dashboard.
- Que quede en **una sola instancia es importante**: las salas viven en la memoria del proceso. Si algún día escala a varias instancias, dos amigos podrían caer en procesos distintos y no verse; en ese caso habría que mover el estado a Netlify Database.

### Opción C · Render (el camino más probado)
El proyecto ya trae `render.yaml`:

1. Subí la carpeta `obby/` a un repo de GitHub.
2. En [render.com](https://render.com) → **New ▸ Blueprint** → elegí el repo.
3. Listo: te da una URL `https://tu-juego.onrender.com` que funciona en cualquier celular, con WebSocket y todo.

> También sirve Railway, Fly.io, Koyeb o cualquier VPS: `npm install && npm start`.
> El puerto lo toma de `process.env.PORT`.

### Opción D · Tu compu + túnel
```bash
npm install && npm start          # queda en http://localhost:3000
# en otra terminal:
npx cloudflared tunnel --url http://localhost:3000
```
El túnel te da un link `https://algo.trycloudflare.com` para pasarle a tus amigos.

---

## 🛠️ Estructura

```
obby/
├── server.js          # Express + WebSocket + API HTTP de respaldo + señalización de voz
├── public/
│   ├── index.html     # menú, HUD, controles táctiles y panel de voz
│   ├── game.js        # física, cámara, avatares, red y chat de voz (WebRTC)
│   ├── level.js       # generador del nivel (todo el recorrido)
│   └── vendor/        # Three.js incluido (no depende de node_modules)
├── render.yaml        # deploy en 1 click
└── package.json
```

**Para cambiar el nivel**: editá `public/level.js`. Hay un cursor `z`, `x`, `y` y helpers:
`add(x, alturaSuperficie, z, ancho, profundidad, alto, color, opciones)`.
Los tipos son `solid`, `checkpoint`, `finish`, `bouncy`, `fall` y `deadly` (con `move` para que se muevan).

**Para cambiar el feel del salto**: en `public/game.js`, arriba de todo:

```js
const G = 42;       // gravedad (más = caída más pesada)
const JUMP = 14.2;  // impulso de salto (altura máx ≈ 2,4 m)
const SPEED = 11;   // velocidad de carrera
```

Con la física actual el salto llega a **~7,4 m horizontales** y **2,4 m de altura**: si alargás los huecos del nivel más que eso, se vuelve imposible.

---

## 📡 Cómo funciona la sincronización

Cada cliente simula su propio jugador (física local, colisiones AABB) y manda su posición al servidor; el servidor la retransmite y los demás interpolan. No hay anticheat — es un juego para jugar con amigos, no para competir contra desconocidos.

El servidor mantiene las salas en memoria: si lo reiniciás, se pierden (los códigos se reciclan). Las salas vacías se borran solas, y los jugadores HTTP inactivos se limpian a los 8 segundos.

El audio de voz **no pasa por el servidor**: va directo entre navegadores (P2P). El servidor solo reenvía los mensajes de señalización (`/api/sig` y el mensaje `sig` del WebSocket).
