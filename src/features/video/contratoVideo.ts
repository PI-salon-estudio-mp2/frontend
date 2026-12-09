/**
 * Contrato de video con backend-realtime (TS-03 · US-09 · US-12). Detalle en docs/video-webrtc.md.
 * Los peers se identifican por peerId (= socket.id del servidor), no por uid: la misma cuenta puede
 * estar en dos pestañas y cada una es una conexión distinta.
 */
import type { Respuesta } from '../tiempo-real/contrato';

export interface EstadoMedios {
  camara: boolean;
  microfono: boolean;
}

/**
 * Otro participante de la llamada, como lo envía el servidor. Sprint 5 · `presentando` (US-14): está
 * compartiendo su pantalla; viene en el ack de rtc:join, así quien entra tarde lo sabe desde el principio.
 */
export interface PeerRemoto extends EstadoMedios {
  peerId: string;
  uid: string;
  username: string;
  avatar: string;
  presentando: boolean;
}

/**
 * Lo que viaja dentro de `signal` (el servidor no lo lee): el dato de simple-peer y el id de la
 * conexión, para descartar señales viejas cuando alguien pulsa «Reintentar».
 */
export interface SenalVideo {
  c: string;
  d: Record<string, unknown>;
}

export interface EventosServidorVideo {
  'rtc:peer-joined': (peer: PeerRemoto) => void;
  'rtc:signal': (datos: { from: string; signal: SenalVideo }) => void;
  'media:state': (datos: { peerId: string; uid: string } & EstadoMedios) => void;
  /** Sprint 5 · US-14 · Alguien empezó o dejó de presentar (también `false` si se cae mientras presenta). */
  'screen:state': (datos: { peerId: string; uid: string; presentando: boolean }) => void;
  'rtc:peer-left': (datos: { peerId: string; uid: string }) => void;
}

export interface EventosClienteVideo {
  'rtc:config': (datos: Record<string, never>, ack: (r: Respuesta<{ iceServers: RTCIceServer[] }>) => void) => void;
  'rtc:join': (datos: { roomId: string } & EstadoMedios, ack: (r: Respuesta<{ peers: PeerRemoto[] }>) => void) => void;
  'rtc:signal': (datos: { roomId: string; to: string; signal: SenalVideo }, ack: (r: Respuesta<{ to: string }>) => void) => void;
  'media:state': (datos: { roomId: string } & EstadoMedios, ack: (r: Respuesta<EstadoMedios>) => void) => void;
  /** Sprint 5 · US-14 · Empezar o dejar de presentar. Una persona a la vez: si otra presenta, SCREEN_BUSY. */
  'screen:state': (datos: { roomId: string; presentando: boolean }, ack: (r: Respuesta<{ presentando: boolean }>) => void) => void;
  'rtc:leave': (datos: { roomId: string }, ack: (r: Respuesta<{ salaId: string }>) => void) => void;
}

/** Si el servidor no responde rtc:config se usa un STUN público (sin TURN). */
export const ICE_RESPALDO: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

/** Tiempo para que una conexión P2P quede lista antes de mostrar «No pudimos conectar». */
export const ESPERA_CONEXION_PEER_MS = 30_000;

// ---------- Validación de lo que llega del servidor ----------

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

const texto = (valor: unknown) => (typeof valor === 'string' ? valor : '');

export function leerPeer(valor: unknown): PeerRemoto | null {
  if (!esObjeto(valor) || !texto(valor.peerId)) return null;
  return {
    peerId: texto(valor.peerId),
    uid: texto(valor.uid),
    username: texto(valor.username),
    avatar: texto(valor.avatar),
    camara: valor.camara === true,
    microfono: valor.microfono === true,
    presentando: valor.presentando === true,
  };
}

/**
 * Sprint 5 · US-14 · Aviso `screen:state` del servidor. Quién presenta lo decide el servidor (una persona
 * a la vez por sala); el video de la pantalla va por la misma conexión P2P (replaceTrack), sin renegociar.
 */
export function leerEstadoPantalla(valor: unknown): { peerId: string; presentando: boolean } | null {
  if (!esObjeto(valor) || !texto(valor.peerId) || typeof valor.presentando !== 'boolean') return null;
  return { peerId: texto(valor.peerId), presentando: valor.presentando };
}

export function leerPeers(valor: unknown): PeerRemoto[] {
  if (!esObjeto(valor) || !Array.isArray(valor.peers)) return [];
  return valor.peers.map(leerPeer).filter((p): p is PeerRemoto => p !== null);
}

export function leerSenal(valor: unknown): { from: string; signal: SenalVideo } | null {
  if (!esObjeto(valor) || !texto(valor.from) || !esObjeto(valor.signal)) return null;
  const { c, d } = valor.signal;
  if (!texto(c) || !esObjeto(d)) return null;
  return { from: texto(valor.from), signal: { c: texto(c), d } };
}

export function leerIceServers(valor: unknown): RTCIceServer[] {
  if (!esObjeto(valor) || !Array.isArray(valor.iceServers)) return ICE_RESPALDO;
  const servidores = valor.iceServers.filter(
    (s): s is RTCIceServer => esObjeto(s) && (typeof s.urls === 'string' || Array.isArray(s.urls)),
  );
  return servidores.length > 0 ? servidores : ICE_RESPALDO;
}

/** Errores del servidor de video, en español. */
export const MENSAJES_VIDEO: Record<string, string> = {
  NOT_IN_ROOM: 'Primero tienes que entrar a la sala.',
  PEER_NOT_FOUND: 'Esa persona ya no está en la llamada.',
  SCREEN_BUSY: 'Otra persona está presentando. Cuando termine, podrás compartir tu pantalla.',
  TIMEOUT: 'El video no está disponible ahora: el servidor no respondió. El chat sigue funcionando.',
};
