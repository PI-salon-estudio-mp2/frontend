/**
 * TS-03 · US-12 · Malla de conexiones P2P de una sala con simple-peer (contrato en docs/video-webrtc.md).
 * Quien entra a la llamada es el iniciador con cada peer que ya estaba; los que ya estaban responden.
 * No depende de React ni de Socket.IO: recibe un «canal» y una fábrica de peers (así se prueba solo).
 */
import type { Instance, Options } from 'simple-peer/simplepeer.min.js';
import type { Respuesta } from '../tiempo-real/contrato';
import {
  codificarPresentacion,
  ESPERA_CONEXION_PEER_MS,
  leerPeer,
  leerPeers,
  leerPresentacion,
  leerSenal,
  type EstadoMedios,
  type PeerRemoto,
} from './contratoVideo';

export type EstadoPeer = 'conectando' | 'conectado' | 'fallida';

/** Lo que la interfaz necesita de cada participante remoto. */
export interface ParticipanteVideo extends PeerRemoto {
  estado: EstadoPeer;
  stream: MediaStream | null;
  /** US-14 · Está compartiendo su pantalla: su video es el escritorio, no la cámara. */
  presentando: boolean;
}

/** Lo mínimo del socket que usa el gestor. */
export interface CanalVideo {
  /** Emite con ack y espera la respuesta (con tiempo máximo). */
  pedir: (evento: string, datos: object) => Promise<Respuesta<unknown>>;
  /** Emite sin esperar respuesta. */
  enviar: (evento: string, datos: object) => void;
  /** Escucha un evento del servidor; devuelve la función para dejar de escuchar. */
  escuchar: (evento: string, fn: (dato: unknown) => void) => () => void;
}

export interface OpcionesGestor {
  canal: CanalVideo;
  roomId: string;
  crearPeer: (opciones: Options) => Instance;
  iceServers: RTCIceServer[];
  streamLocal: MediaStream | null;
  medios: EstadoMedios;
  alCambiar: (participantes: ParticipanteVideo[]) => void;
  esperaMs?: number;
  generarId?: () => string;
  /** US-14 · Ya está compartiendo la pantalla al armar la llamada (por ejemplo, al reintentar). */
  presentando?: boolean;
}

interface Conexion {
  info: PeerRemoto;
  peer: Instance | null;
  conexionId: string;
  estado: EstadoPeer;
  stream: MediaStream | null;
  presentando: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const idAleatorio = () => Math.random().toString(36).slice(2, 10);

export class GestorLlamada {
  private conexiones = new Map<string, Conexion>();
  private bajas: (() => void)[] = [];
  private cerrado = false;
  private medios: EstadoMedios;
  private presentando: boolean;
  private readonly esperaMs: number;
  private readonly generarId: () => string;

  constructor(private readonly op: OpcionesGestor) {
    this.medios = { ...op.medios };
    this.presentando = op.presentando ?? false;
    this.esperaMs = op.esperaMs ?? ESPERA_CONEXION_PEER_MS;
    this.generarId = op.generarId ?? idAleatorio;
  }

  /** Entra a la llamada (rtc:join) y abre una conexión iniciadora con cada peer que ya estaba. */
  async entrar(): Promise<Respuesta<{ peers: number }>> {
    const { canal } = this.op;
    this.bajas = [
      canal.escuchar('rtc:peer-joined', (d) => this.alUnirse(d)),
      canal.escuchar('rtc:signal', (d) => this.alSenal(d)),
      canal.escuchar('media:state', (d) => this.alCambiarMedios(d)),
      canal.escuchar('rtc:peer-left', (d) => this.alSalir(d)),
    ];
    const respuesta = await canal.pedir('rtc:join', { roomId: this.op.roomId, ...this.medios });
    if (this.cerrado) return { ok: true, data: { peers: 0 } };
    if (!respuesta.ok) {
      this.dejarDeEscuchar();
      return respuesta;
    }
    const peers = leerPeers(respuesta.data);
    for (const info of peers) this.conectar(info, true);
    this.avisar();
    return { ok: true, data: { peers: peers.length } };
  }

  /** Avisa a los demás que se apagó o prendió la cámara o el micrófono. */
  actualizarMedios(medios: EstadoMedios) {
    this.medios = { ...medios };
    if (!this.cerrado) this.op.canal.enviar('media:state', { roomId: this.op.roomId, ...medios });
  }

  /**
   * US-14 · Avisa a todos los peers que empecé o dejé de compartir pantalla (por el canal de datos).
   * A los que se conecten después se les avisa al conectarse.
   */
  anunciarPresentacion(presentando: boolean) {
    this.presentando = presentando;
    if (this.cerrado) return;
    for (const conexion of this.conexiones.values()) this.enviarPresentacion(conexion);
  }

  /**
   * Cambia una pista propia en todas las conexiones sin renegociar (la cámara al apagarla de verdad o
   * al volver a encenderla). `streamLocal` es el mismo objeto que se pasó al crear cada peer.
   */
  cambiarPista(anterior: MediaStreamTrack, nueva: MediaStreamTrack) {
    const stream = this.op.streamLocal;
    if (!stream || this.cerrado) return;
    for (const conexion of this.conexiones.values()) {
      if (!conexion.peer || conexion.peer.destroyed) continue;
      try {
        conexion.peer.replaceTrack(anterior, nueva, stream);
      } catch {
        // Esa conexión no tenía la pista (por ejemplo, se está cerrando): la recibe al reconectar.
      }
    }
  }

  /** «Reintentar» en un recuadro: se abre una conexión nueva como iniciador. */
  reintentar(peerId: string) {
    const conexion = this.conexiones.get(peerId);
    if (!conexion || this.cerrado) return;
    this.conectar(conexion.info, true);
    this.avisar();
  }

  /** Sale de la llamada: cierra todas las conexiones y avisa al servidor (rtc:leave). */
  salir() {
    if (this.cerrado) return;
    this.cerrado = true;
    this.dejarDeEscuchar();
    this.op.canal.enviar('rtc:leave', { roomId: this.op.roomId });
    for (const conexion of this.conexiones.values()) this.destruir(conexion);
    this.conexiones.clear();
    this.avisar();
  }

  participantes(): ParticipanteVideo[] {
    return [...this.conexiones.values()].map((c) => ({ ...c.info, estado: c.estado, stream: c.stream, presentando: c.presentando }));
  }

  // ---------- Eventos del servidor ----------

  private alUnirse(dato: unknown) {
    const info = leerPeer(dato);
    if (!info || this.cerrado) return;
    // Entró alguien: él es el iniciador, aquí se espera su oferta.
    const anterior = this.conexiones.get(info.peerId);
    if (anterior) this.destruir(anterior);
    const conexion: Conexion = { info, peer: null, conexionId: '', estado: 'conectando', stream: null, presentando: false };
    this.conexiones.set(info.peerId, conexion);
    this.vigilar(conexion);
    this.avisar();
  }

  private alSenal(dato: unknown) {
    const senal = leerSenal(dato);
    if (!senal || this.cerrado) return;
    const { from, signal } = senal;
    const esOferta = signal.d.type === 'offer';
    let conexion = this.conexiones.get(from);

    if (!conexion || conexion.conexionId !== signal.c || !conexion.peer) {
      // Señal de una conexión nueva (o de un «Reintentar» del otro lado): solo la abre una oferta.
      if (!esOferta) return;
      const info = conexion?.info ?? { peerId: from, uid: '', username: '', avatar: '', camara: false, microfono: false };
      conexion = this.conectar(info, false, signal.c);
      this.avisar();
    }
    conexion.peer?.signal(signal.d);
  }

  private alCambiarMedios(dato: unknown) {
    const d = dato as { peerId?: unknown; camara?: unknown; microfono?: unknown } | null;
    const conexion = typeof d?.peerId === 'string' ? this.conexiones.get(d.peerId) : undefined;
    if (!conexion) return;
    conexion.info = { ...conexion.info, camara: d!.camara === true, microfono: d!.microfono === true };
    this.avisar();
  }

  private alSalir(dato: unknown) {
    const peerId = (dato as { peerId?: unknown } | null)?.peerId;
    const conexion = typeof peerId === 'string' ? this.conexiones.get(peerId) : undefined;
    if (!conexion) return;
    this.destruir(conexion);
    this.conexiones.delete(conexion.info.peerId);
    this.avisar();
  }

  // ---------- Conexiones ----------

  private conectar(info: PeerRemoto, iniciador: boolean, conexionId = this.generarId()): Conexion {
    const anterior = this.conexiones.get(info.peerId);
    if (anterior) this.destruir(anterior);

    const peer = this.op.crearPeer({
      initiator: iniciador,
      stream: this.op.streamLocal ?? undefined,
      config: { iceServers: this.op.iceServers },
      trickle: true,
      // Quien entra solo con el chat no transmite, pero igual tiene que recibir audio y video.
      offerOptions: { offerToReceiveAudio: true, offerToReceiveVideo: true },
    });
    const conexion: Conexion = { info, peer, conexionId, estado: 'conectando', stream: null, presentando: false };
    this.conexiones.set(info.peerId, conexion);
    const vigente = () => this.conexiones.get(info.peerId) === conexion && !this.cerrado;

    peer.on('signal', (d) => {
      if (vigente()) {
        this.op.canal.enviar('rtc:signal', { roomId: this.op.roomId, to: info.peerId, signal: { c: conexionId, d } });
      }
    });
    peer.on('stream', (stream) => {
      if (!vigente()) return;
      conexion.stream = stream;
      this.avisar();
    });
    peer.on('connect', () => {
      if (!vigente()) return;
      clearTimeout(conexion.timer);
      conexion.estado = 'conectado';
      // Si estoy presentando, el que acaba de conectarse (o llegó tarde) lo sabe desde el primer momento.
      if (this.presentando) this.enviarPresentacion(conexion);
      this.avisar();
    });
    peer.on('data', (dato) => {
      const presentando = leerPresentacion(dato);
      if (presentando === null || !vigente() || conexion.presentando === presentando) return;
      conexion.presentando = presentando;
      this.avisar();
    });
    const fallar = () => { if (vigente()) this.marcarFallida(conexion); };
    peer.on('close', fallar);
    peer.on('error', fallar);
    this.vigilar(conexion);
    return conexion;
  }

  /** Si la conexión no queda lista a tiempo, el recuadro muestra «No pudimos conectar». */
  private vigilar(conexion: Conexion) {
    clearTimeout(conexion.timer);
    conexion.timer = setTimeout(() => {
      if (conexion.estado === 'conectando' && this.conexiones.get(conexion.info.peerId) === conexion) {
        this.marcarFallida(conexion);
      }
    }, this.esperaMs);
  }

  private marcarFallida(conexion: Conexion) {
    this.destruir(conexion);
    conexion.estado = 'fallida';
    conexion.stream = null;
    conexion.presentando = false;
    this.avisar();
  }

  /** Manda mi estado de presentación por el canal de datos de esa conexión, si ya está lista. */
  private enviarPresentacion(conexion: Conexion) {
    if (conexion.estado !== 'conectado' || !conexion.peer || conexion.peer.destroyed) return;
    try {
      conexion.peer.send(codificarPresentacion(this.presentando));
    } catch {
      // El canal de datos todavía no está abierto: se vuelve a enviar al conectarse.
    }
  }

  private destruir(conexion: Conexion) {
    clearTimeout(conexion.timer);
    const peer = conexion.peer;
    conexion.peer = null;
    if (peer && !peer.destroyed) peer.destroy();
  }

  private dejarDeEscuchar() {
    this.bajas.forEach((baja) => baja());
    this.bajas = [];
  }

  private avisar() {
    this.op.alCambiar(this.participantes());
  }
}