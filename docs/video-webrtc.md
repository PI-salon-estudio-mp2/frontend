# Video WebRTC · contrato con backend-realtime (Sprint 4)

Contrato entre el **frontend** y **backend-realtime** para TS-03, US-09 y US-12. El frontend ya lo
implementa (`src/features/video/`); el BE Lead lo implementa en el servidor con estos mismos nombres
y datos. Sigue la convención del Sprint 3: todo ack es `{ ok: true, data }` o
`{ ok: false, error: { code, message } }`, y `message` es un texto listo para mostrar al estudiante.

## 1. Cómo se conectan

Malla P2P con **simple-peer**: cada navegador abre una conexión con cada uno de los demás que están
en la llamada. El servidor **solo reenvía la señalización**; el audio y el video viajan directo entre
navegadores (o por el TURN si la red no deja la conexión directa).

```
A entra a la llamada ──rtc:join──▶ servidor ──rtc:peer-joined──▶ B y C (esperan la oferta de A)
A ◀── ack { peers: [B, C] } ──────┘
A crea una conexión INICIADORA por cada peer (B y C) y manda su oferta:
A ──rtc:signal{to:B}──▶ servidor ──rtc:signal{from:A}──▶ B   (oferta, respuesta y candidatos ICE)
B ──rtc:signal{to:A}──▶ servidor ──rtc:signal{from:B}──▶ A
A ⇄ B audio y video P2P (STUN / TURN)
Alguien sale, cierra la pestaña o se cae ──▶ servidor ──rtc:peer-left──▶ los demás cierran esa conexión
```

Reglas clave:

- **Quien entra es el iniciador** con cada peer que ya estaba; los que ya estaban solo responden.
  Así nunca se cruzan dos ofertas.
- Los peers se identifican por **`peerId` = `socket.id`**, no por `uid`: la misma cuenta puede estar
  en dos pestañas o dispositivos y cada uno es una conexión distinta.
- Quien entra «solo con el chat» también hace `rtc:join` (con cámara y micrófono apagados) para
  **ver y escuchar** a los demás aunque no transmita.

## 2. Eventos que envía el cliente

| Evento | Datos | Respuesta (ack) | Errores |
|---|---|---|---|
| `rtc:config` | `{}` | `{ iceServers: RTCIceServer[] }` (STUN y TURN leídos de las variables de entorno) | — |
| `rtc:join` | `{ roomId, camara: boolean, microfono: boolean }` | `{ peers: Peer[] }`: los **demás sockets** que ya están en la llamada de esa sala | `NOT_IN_ROOM` (primero `room:join`), `VALIDATION_ERROR` |
| `rtc:signal` | `{ roomId, to: peerId, signal }` | `{ to }` | `NOT_IN_ROOM`, `PEER_NOT_FOUND` (el destino ya no está en la llamada de esa sala) |
| `media:state` | `{ roomId, camara: boolean, microfono: boolean }` | `{ camara, microfono }` | `NOT_IN_ROOM` |
| `rtc:leave` | `{ roomId }` | `{ salaId }` | — (si no estaba en la llamada, responde ok igual) |

`signal` es **opaco**: el servidor no lo lee ni lo valida, solo lo reenvía tal cual (lo arma el
frontend con simple-peer; puede ser una oferta, una respuesta o un candidato ICE). Conviene limitar su
tamaño (por ejemplo 64 KB) para que nadie use el servidor de relevo.

## 3. Eventos que envía el servidor

| Evento | Datos | Quién lo recibe | Cuándo |
|---|---|---|---|
| `rtc:peer-joined` | `Peer` | Los **demás** sockets que están en la llamada de esa sala | Alguien hizo `rtc:join` |
| `rtc:signal` | `{ from: peerId, signal }` | Solo el socket `to` | Alguien le mandó señalización |
| `media:state` | `{ peerId, uid, camara, microfono }` | Los **demás** de la llamada de esa sala | Alguien apagó o prendió cámara o micrófono |
| `rtc:peer-left` | `{ peerId, uid }` | Los demás de la llamada de esa sala | `rtc:leave`, `room:leave`, desconexión del socket o sala eliminada |

```ts
Peer = { peerId: string; uid: string; username: string; avatar: string; camara: boolean; microfono: boolean }
```

## 4. Qué tiene que hacer el servidor (backend-realtime)

1. **`rtc:config`:** responder `iceServers` armado con las variables de entorno. Así las credenciales
   del TURN nunca quedan en el código del frontend.

   | Variable | Ejemplo | Uso |
   |---|---|---|
   | `STUN_URLS` | `stun:stun.l.google.com:19302,stun:relay1.expressturn.com:3478` | STUN separados por coma |
   | `TURN_URLS` | `turn:relay1.expressturn.com:3478,turns:relay1.expressturn.com:443` | TURN de expressturn.com |
   | `TURN_USERNAME` | (de expressturn.com) | Usuario del TURN |
   | `TURN_CREDENTIAL` | (de expressturn.com) | Contraseña del TURN |

   ```ts
   iceServers = [
     { urls: STUN_URLS.split(',') },
     ...(TURN_URLS ? [{ urls: TURN_URLS.split(','), username: TURN_USERNAME, credential: TURN_CREDENTIAL }] : []),
   ]
   ```
2. **`rtc:join`:** exigir que el socket esté en la sala (`socket.rooms.has(roomId)`, como `message:send`).
   Guardar en `socket.data.llamada = { roomId, camara, microfono }` y unirlo al canal
   `llamada:<roomId>`. Responder con los **otros** sockets de ese canal (`io.in('llamada:'+roomId).fetchSockets()`
   sin el propio) y emitir `rtc:peer-joined` a ese canal **antes** de responder el ack.
   Si el socket ya estaba en la llamada (por ejemplo, volvió a activar la cámara), emitir primero
   `rtc:peer-left` de su conexión anterior y luego tratarlo como nuevo.
3. **`rtc:signal`:** comprobar que **los dos** sockets están en la llamada de `roomId`
   (`socket.data.llamada?.roomId === roomId` y el destino también) y reenviar
   `io.to(to).emit('rtc:signal', { from: socket.id, signal })`. Nunca a otra sala.
4. **`media:state`:** actualizar `socket.data.llamada` y emitir a los demás del canal.
5. **Salidas:** en `rtc:leave`, `room:leave`, `disconnecting` y al cerrar una sala (`room:closed`),
   emitir `rtc:peer-left { peerId: socket.id, uid }` al canal y sacar el socket del canal.
6. **Reconexión:** al reconectarse, el socket es nuevo (otro `socket.id`): el frontend vuelve a hacer
   `room:join` y luego `rtc:join`. Si `connectionStateRecovery` recupera el socket, igual se trata como
   un `rtc:join` nuevo.
7. **Documentación:** agregar estos eventos a `docs/eventos-tiempo-real.md`, a Swagger y al documento
   «Señalización WebRTC: diagrama y eventos · Sprint 4».

## 5. Qué hace el frontend con cada caso

| Caso | Qué ve el estudiante |
|---|---|
| Permiso de cámara y micrófono negado | Pasos para habilitarlo, «Reintentar» y «Seguir solo con el chat» |
| Sin cámara (solo micrófono) | Entra con el micrófono; su recuadro muestra el avatar |
| Sin cámara ni micrófono | Mensaje y «Seguir solo con el chat» |
| Un peer no conecta en 30 s o su conexión falla | Recuadro «No pudimos conectar con @…» y «Reintentar» (crea una conexión nueva) |
| El servidor no responde `rtc:config` | Usa un STUN público (sin TURN, puede fallar entre redes distintas) |
| El servidor no responde `rtc:join` | «El video no está disponible ahora» con «Reintentar»; el chat sigue funcionando |
| Sale de la sala | Se cierran las conexiones y se **apagan la cámara y el micrófono** (se apaga la luz de la cámara) |


## 6. Sprint 5 · US-13 · Control de estados de audio y video

No hay eventos nuevos: el estado de cámara y micrófono sigue viajando con `rtc:join` (ack `peers`),
`rtc:peer-joined` y `media:state` (secciones 2 y 3). Lo que cambia es lo que el frontend hace con él.

| Caso | Qué pasa | Qué ven los demás |
|---|---|---|
| «Silenciar» | La pista de audio se pausa (`enabled = false`) y se envía `media:state` | Ícono de micrófono tachado y «micrófono apagado» en el recuadro y en Participantes |
| «Apagar cámara» | La cámara se detiene de verdad (se apaga la luz), se envía un video negro con `replaceTrack` y `media:state` | Avatar, ícono de cámara tachada y «cámara apagada» |
| Llegada tardía | El estado de cada uno viene en el ack de `rtc:join` (`peers[].camara` y `peers[].microfono`) | El estado correcto desde el primer momento, sin esperar un `media:state` |
| El micrófono se desconecta en plena llamada | La pista termina sola (`ended`): se marca `microfono: false` y `tieneMicrofono: false`, se avisa con `media:state` y sale el aviso «Tu micrófono dejó de funcionar…» | Micrófono tachado |
| La cámara se desconecta en plena llamada | Igual que «Apagar cámara», más el aviso «Tu cámara dejó de funcionar…» | Cámara tachada (no se quedan con un video congelado) |
| No se puede volver a encender la cámara (ocupada o bloqueada) | La cámara sigue apagada y sale el motivo bajo los botones | Sin cambios |

Accesibilidad: los botones tienen un texto que dice la acción («Silenciar», «Activar micrófono»,
«Apagar cámara», «Encender cámara»), por eso no llevan `aria-pressed`; una región `role="status"` anuncia
«Micrófono silenciado. Cámara encendida.» al cambiar. Los íconos tachados siempre van con texto para el
lector de pantalla (WCAG 1.4.1).


## 7. Sprint 5 · US-14 · Compartir pantalla

La pantalla viaja **por la misma conexión P2P de audio y video**: la pista de la pantalla reemplaza a la
de la cámara con `replaceTrack` (sin renegociar y sin cortar la llamada). **No hay eventos nuevos en el
servidor.** Lo único que hay que avisar es *quién presenta*, para que los demás pongan esa pantalla como
recuadro principal; eso viaja por el **canal de datos** de cada conexión simple-peer.

### 7.1 Mensaje del canal de datos

```json
{ "t": "pantalla", "on": true }
```

| Campo | Tipo | Significado |
|---|---|---|
| `t` | `"pantalla"` | Tipo de mensaje (se ignora todo lo que no sea este) |
| `on` | `boolean` | `true` = empecé a compartir mi pantalla; `false` = dejé de compartirla |

- Se envía a cada peer ya conectado cuando empiezo o dejo de presentar.
- Si estoy presentando, se envía también **apenas se conecta** un peer nuevo (`connect`): así quien llega
  tarde ve la presentación desde el primer momento.
- Mientras presento, `media:state` sigue diciendo `camara: true` (para los demás el video está encendido,
  es mi pantalla), así que no cambia el contrato del servidor.
- Un mensaje mal formado o de más de 200 caracteres se descarta. Si se corta la conexión con un peer, deja
  de figurar como «presentando».

> **Decisión (Sprint 5):** como el servidor todavía no tiene un evento para esto, se usa el canal de datos
> P2P. Si el BE Lead publica un evento (por ejemplo `screen:state` con `{ roomId, presentando }` y su
> difusión `{ peerId, uid, presentando }`), solo hay que cambiar `anunciarPresentacion` y el `peer.on('data')`
> de `gestorLlamada.ts`; la interfaz no cambia.

### 7.2 Casos

| Caso | Qué pasa | Qué ve el estudiante |
|---|---|---|
| «Compartir pantalla» | El navegador abre su selector. Al elegir, la pista de la pantalla reemplaza al video propio en todas las conexiones. Si la cámara estaba encendida se detiene de verdad (se apaga la luz) | «Estás presentando tu pantalla»; el botón pasa a «Dejar de compartir»; su recuadro principal es la pantalla (sin efecto espejo) |
| Los demás | Reciben el mensaje `pantalla` y la pantalla ocupa el recuadro principal; los demás van en una fila pequeña | «@nombre está presentando su pantalla» (aviso y lector de pantalla) |
| Detenerla desde la aplicación | Se envía un video negro y, si la cámara estaba encendida, se vuelve a encender (sin aviso de permiso). Si estaba apagada, sigue apagada | Vuelve la cuadrícula; «@nombre dejó de presentar» |
| Detenerla desde el botón del navegador | La pista termina (`ended`) y pasa exactamente lo mismo que al detenerla desde la aplicación | Igual que arriba |
| Cierra el selector sin elegir | No cambia nada en la sala ni se envía nada | Sin mensajes |
| El navegador no permite compartir (casi todos los celulares) | El botón queda **deshabilitado** y la explicación se lee debajo | «Tu navegador no permite compartir pantalla. Usa Chrome, Edge o Firefox en un computador.» |
| Entró solo con el chat | El botón queda deshabilitado (no hay un video que reemplazar) | «Para presentar, entra a la llamada con tu cámara y tu micrófono.» |
| Entró sin cámara pero con micrófono | Se le envía un video negro desde el principio, así que sí puede presentar | Su recuadro muestra el avatar hasta que presenta |
| Otra persona ya está presentando | El botón queda deshabilitado | «@nombre está presentando. Cuando termine, podrás compartir tu pantalla.» |
| Mientras presenta | El botón de cámara queda deshabilitado (la cámara no se usa); el micrófono sigue funcionando | «Mientras compartes tu pantalla, tu cámara no se usa.» |
| Sale de la sala o se reconecta | Se detiene la pantalla compartida. Al reconectar la llamada, se vuelve a avisar `pantalla` a los nuevos peers | — |
| No se puede capturar la pantalla (ocupada, sin permiso del sistema…) | No cambia nada | «No pudimos compartir tu pantalla. Vuelve a intentarlo.» |

### 7.3 Limitaciones conocidas

- Se comparte solo el video de la pantalla; el audio de la llamada sigue siendo el micrófono.
- En macOS el sistema pide un permiso aparte para grabar la pantalla; si no está dado, el navegador lo
  reporta como si se hubiera cerrado el selector (no hay aviso).
- Quien entra solo con el chat no puede presentar hasta que active su cámara y micrófono.