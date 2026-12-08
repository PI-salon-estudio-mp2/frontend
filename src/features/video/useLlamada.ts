import { useCallback, useEffect, useRef, useState } from 'react';
import { useTiempoRealOpcional, type SocketApp } from '../tiempo-real/contexto';
import type { ErrorTiempoReal, Respuesta } from '../tiempo-real/contrato';
import { leerIceServers, MENSAJES_VIDEO, type EstadoMedios } from './contratoVideo';
import { decidirEntrada, guardarEleccion } from './entradaDirecta';
import { useHablando } from './hablando';
import { GestorLlamada, type CanalVideo, type ParticipanteVideo } from './gestorLlamada';
import {
  detenerMedios, habilitarPistas, obtenerCamara, obtenerMedios, pistaDeRelleno, TEXTOS_DISPOSITIVO_PERDIDO, textoCamaraNoEnciende,
  vigilarPistas, type MotivoSinMedios,
} from './medios';

/**
 * preparando: revisa si ya tiene permiso o si la última vez eligió solo el chat (un instante).
 * previa: todavía no eligió cómo entrar («Antes de entrar al video»).
 * pidiendo: el navegador está mostrando el aviso de permisos.
 * sin-medios: negó el permiso o no tiene cámara ni micrófono.
 * entrando / en-llamada: ya está en la llamada (con medios o solo con el chat).
 * error: el servidor no respondió la llamada; el chat sigue funcionando.
 */
export type FaseLlamada =
  | { fase: 'preparando' }
  | { fase: 'previa' }
  | { fase: 'pidiendo' }
  | { fase: 'sin-medios'; motivo: MotivoSinMedios }
  | { fase: 'entrando' }
  | { fase: 'en-llamada' }
  | { fase: 'error'; error: ErrorTiempoReal };

/** Cámara y micrófono propios: si existen (tiene*) y si están prendidos. */
export interface MediosPropios extends EstadoMedios {
  stream: MediaStream | null;
  tieneCamara: boolean;
  tieneMicrofono: boolean;
}

const SIN_MEDIOS: MediosPropios = { stream: null, camara: false, microfono: false, tieneCamara: false, tieneMicrofono: false };
const ESPERA_CONFIG_MS = 5_000;
/** Igual que el resto de eventos (TiempoRealContext); no se importa de ahí para no cargar Firebase. */
const ESPERA_RESPUESTA_MS = 15_000;

/** Adapta el socket de Socket.IO al canal que usa el gestor (con tiempo máximo de respuesta). */
function canalDe(socket: SocketApp): CanalVideo {
  const s = socket as unknown as {
    timeout: (ms: number) => { emitWithAck: (e: string, d: object) => Promise<Respuesta<unknown>> };
    emit: (e: string, d: object, ack: () => void) => void;
    on: (e: string, fn: (d: unknown) => void) => void;
    off: (e: string, fn: (d: unknown) => void) => void;
  };
  return {
    pedir: async (evento, datos) => {
      try {
        return await s.timeout(evento === 'rtc:config' ? ESPERA_CONFIG_MS : ESPERA_RESPUESTA_MS).emitWithAck(evento, datos);
      } catch {
        return { ok: false, error: { code: 'TIMEOUT', message: MENSAJES_VIDEO.TIMEOUT } };
      }
    },
    enviar: (evento, datos) => { if (socket.connected) s.emit(evento, datos, () => undefined); },
    escuchar: (evento, fn) => {
      s.on(evento, fn);
      return () => s.off(evento, fn);
    },
  };
}

/**
 * US-12 · Llamada de una sala: pide cámara y micrófono (o entra solo con el chat), se une a la
 * malla P2P y la vuelve a armar si se reconecta el socket (`sesion`). Al salir de la sala se cierran
 * las conexiones y se apagan la cámara y el micrófono.
 */
export function useLlamada(roomId: string, sesion: number, uid = '') {
  // Opcional: en las pruebas de otras pantallas la sala se monta sin el proveedor de tiempo real.
  const activarSocket = useTiempoRealOpcional()?.activar;
  // Sin uid (pruebas de otras pantallas) no se recuerda la elección: siempre la pantalla previa.
  const [fase, setFase] = useState<FaseLlamada>(uid ? { fase: 'preparando' } : { fase: 'previa' });
  /** Entró directo con cámara y micrófono (ya tenía permiso): la sala lo avisa. */
  const [entradaDirecta, setEntradaDirecta] = useState(false);
  const [medios, setMedios] = useState<MediosPropios>(SIN_MEDIOS);
  /** Sube al elegir cómo entrar (o al reintentar): arma de nuevo la llamada. */
  const [intento, setIntento] = useState(0);
  const [participantes, setParticipantes] = useState<ParticipanteVideo[]>([]);
  const gestor = useRef<GestorLlamada | null>(null);
  const streamActual = useRef<MediaStream | null>(null);
  const pedido = useRef(0);
  /** Pista negra que reemplaza a la cámara mientras está apagada (la cámara real queda detenida). */
  const relleno = useRef<MediaStreamTrack | null>(null);
  const cambiandoCamara = useRef(false);
  /** No se pudo volver a encender la cámara (ocupada, bloqueada…). */
  const [avisoCamara, setAvisoCamara] = useState<string>();
    /** El micrófono dejó de funcionar en plena llamada (se desconectó). */
  const [avisoMicrofono, setAvisoMicrofono] = useState<string>();
  const mediosActuales = useRef(medios);
  mediosActuales.current = medios;

  // Al salir de la sala (o cerrar la pestaña) se apagan la cámara y el micrófono.
  useEffect(() => () => {
    pedido.current++;
    detenerMedios(streamActual.current);
    streamActual.current = null;
  }, []);

  // Entrar (o volver a entrar) a la llamada.
  const enLlamada = intento > 0;
  useEffect(() => {
    if (!enLlamada || !sesion || !activarSocket) return;
    const socket = activarSocket();
    if (!socket) return;
    let vigente = true;
    let local: GestorLlamada | null = null;
    const canal = canalDe(socket);
    setFase({ fase: 'entrando' });

    void (async () => {
      const [{ default: SimplePeer }, config] = await Promise.all([
        import('simple-peer/simplepeer.min.js'),
        canal.pedir('rtc:config', {}),
      ]);
      if (!vigente) return;
      const m = mediosActuales.current;
      local = new GestorLlamada({
        canal,
        roomId,
        crearPeer: (opciones) => new SimplePeer(opciones),
        iceServers: leerIceServers(config.ok ? config.data : null),
        streamLocal: streamActual.current,
        medios: { camara: m.camara, microfono: m.microfono },
        alCambiar: (lista) => { if (vigente) setParticipantes(lista); },
      });
      gestor.current = local;
      const respuesta = await local.entrar();
      if (!vigente) return;
      setFase(respuesta.ok ? { fase: 'en-llamada' } : { fase: 'error', error: respuesta.error });
    })();

    return () => {
      vigente = false;
      local?.salir();
      if (gestor.current === local) gestor.current = null;
      setParticipantes([]);
    };
  }, [enLlamada, intento, sesion, roomId, activarSocket]);

  /** Pide cámara y micrófono y entra (o vuelve a entrar) con medios. `directo`: ya tenía permiso. */
  const entrarConMedios = useCallback(async (directo: boolean) => {
    const id = ++pedido.current;
    setFase(directo ? { fase: 'entrando' } : { fase: 'pidiendo' });
    const resultado = await obtenerMedios();
    if (id !== pedido.current) {
      // Canceló o salió de la sala mientras el navegador preguntaba.
      if (resultado.ok) detenerMedios(resultado.stream);
      return;
    }
    if (!resultado.ok) {
      setFase({ fase: 'sin-medios', motivo: resultado.motivo });
      return;
    }
    detenerMedios(streamActual.current);
    streamActual.current = resultado.stream;
    relleno.current = null;
    setAvisoMicrofono(undefined);
    setMedios({
      stream: resultado.stream,
      camara: resultado.camara,
      microfono: resultado.microfono,
      tieneCamara: resultado.camara,
      tieneMicrofono: resultado.microfono,
    });
    guardarEleccion(uid, 'medios');
    setEntradaDirecta(directo);
    setIntento((n) => n + 1);
  }, [uid]);

  /** «Activar cámara y micrófono». */
  const activarMedios = useCallback(() => entrarConMedios(false), [entrarConMedios]);

  const entrarSoloChat = useCallback(() => {
    pedido.current++;
    detenerMedios(streamActual.current);
    streamActual.current = null;
    relleno.current = null;
    setMedios(SIN_MEDIOS);
    setIntento((n) => n + 1);
  }, []);

  /** «Entrar solo con el chat»: no transmite, pero ve y escucha a los demás. Se recuerda para la próxima vez. */
  const soloChat = useCallback(() => {
    guardarEleccion(uid, 'chat');
    entrarSoloChat();
  }, [uid, entrarSoloChat]);

  // Al entrar a la sala: directo si ya eligió solo el chat o si ya tiene permiso; si no, la pantalla previa.
  useEffect(() => {
    if (!uid) return;
    let vigente = true;
    void decidirEntrada(uid).then((entrada) => {
      if (!vigente) return;
      if (entrada === 'chat') entrarSoloChat();
      else if (entrada === 'medios') void entrarConMedios(true);
      else setFase((f) => (f.fase === 'preparando' ? { fase: 'previa' } : f));
    });
    return () => { vigente = false; };
    // Solo al montar: después cada uno elige con los botones.
  }, []);

  /** «Cancelar» mientras el navegador pide permiso. */
  const cancelar = useCallback(() => {
    pedido.current++;
    setFase(intento > 0 ? { fase: 'en-llamada' } : { fase: 'previa' });
  }, [intento]);

  /** Aplica el nuevo estado de cámara y micrófono y lo avisa a los demás. */
  const aplicar = useCallback((siguiente: EstadoMedios) => {
    setMedios({ ...mediosActuales.current, ...siguiente });
    gestor.current?.actualizarMedios(siguiente);
  }, []);

  /**
   * Apagar la cámara la detiene de verdad (se apaga la luz) y en su lugar se envía una pista negra;
   * al encenderla se pide otra vez (sin aviso: el permiso ya está dado). En las dos se cambia la pista
   * en cada conexión sin cortar la llamada.
   */
  const alternarCamaraReal = useCallback(async () => {
    const actual = mediosActuales.current;
    const stream = actual.stream;
    if (!stream || cambiandoCamara.current) return;
    cambiandoCamara.current = true;
    setAvisoCamara(undefined);
    try {
      const pista = stream.getVideoTracks()[0];
      if (actual.camara) {
        const negra = pistaDeRelleno();
        if (pista && negra) {
          gestor.current?.cambiarPista(pista, negra);
          stream.removeTrack(pista);
          stream.addTrack(negra);
          pista.stop();
          relleno.current = negra;
        } else {
          habilitarPistas(stream, 'video', false); // Sin lienzo: solo se pausa (la luz queda prendida).
        }
        aplicar({ camara: false, microfono: actual.microfono });
        return;
      }
      if (pista && pista !== relleno.current) {
        habilitarPistas(stream, 'video', true);
        aplicar({ camara: true, microfono: actual.microfono });
        return;
      }
      const resultado = await obtenerCamara();
      if (streamActual.current !== stream) {
        // Salió de la sala mientras tanto.
        if (resultado.ok) resultado.pista.stop();
        return;
      }
      if (!resultado.ok) {
        setAvisoCamara(textoCamaraNoEnciende(resultado.motivo));
        return;
      }
      if (pista) {
        gestor.current?.cambiarPista(pista, resultado.pista);
        stream.removeTrack(pista);
        pista.stop();
      }
      stream.addTrack(resultado.pista);
      relleno.current = null;
      aplicar({ camara: true, microfono: mediosActuales.current.microfono });
    } finally {
      cambiandoCamara.current = false;
    }
  }, [aplicar]);

  const alternar = useCallback((tipo: 'audio' | 'video') => {
    const actual = mediosActuales.current;
    const tiene = tipo === 'audio' ? actual.tieneMicrofono : actual.tieneCamara;
    if (!actual.stream || !tiene) {
      // Entró solo con el chat (o sin ese dispositivo): se pide permiso de nuevo.
      void activarMedios();
      return;
    }
    if (tipo === 'video') {
      void alternarCamaraReal();
      return;
    }
    // Micrófono: se pausa la pista (los demás dejan de escucharlo al instante).
    habilitarPistas(actual.stream, 'audio', !actual.microfono);
    aplicar({ camara: actual.camara, microfono: !actual.microfono });
  }, [activarMedios, alternarCamaraReal, aplicar]);

  /**
   * US-13 · Si el micrófono o la cámara se desconectan en plena llamada, los demás ven el ícono tachado
   * (no se quedan con un video congelado) y al estudiante se le explica qué pasó.
   */
  const perdioDispositivo = useRef<(tipo: 'audio' | 'video') => void>(() => undefined);
  perdioDispositivo.current = (tipo) => {
    const actual = mediosActuales.current;
    if (tipo === 'audio') {
      if (!actual.stream || !actual.tieneMicrofono) return;
      setAvisoMicrofono(TEXTOS_DISPOSITIVO_PERDIDO.audio);
      setMedios({ ...actual, microfono: false, tieneMicrofono: false });
      gestor.current?.actualizarMedios({ camara: actual.camara, microfono: false });
      return;
    }
    if (!actual.camara) return;
    void alternarCamaraReal().then(() => setAvisoCamara(TEXTOS_DISPOSITIVO_PERDIDO.video));
  };
  useEffect(
    () => vigilarPistas(medios.stream, (tipo) => perdioDispositivo.current(tipo)),
    [medios.stream, medios.camara, medios.microfono],
  );

  const alternarMicrofono = useCallback(() => {
    setAvisoMicrofono(undefined);
    alternar('audio');
  }, [alternar]);
  const alternarCamara = useCallback(() => alternar('video'), [alternar]);
  const reintentarPeer = useCallback((peerId: string) => gestor.current?.reintentar(peerId), []);
  const reintentarLlamada = useCallback(() => setIntento((n) => n + 1), []);

  /** Quién está hablando: «yo» o el peerId de cada participante. */
  const hablando = useHablando([
    { id: 'yo', stream: medios.stream, silenciado: !medios.microfono },
    ...participantes.map((p) => ({ id: p.peerId, stream: p.stream, silenciado: !p.microfono })),
  ]);

  return {
    fase,
    entradaDirecta,
    avisoCamara,
    avisoMicrofono,
    /** Ya eligió cómo entrar (con medios o solo con el chat): se muestran el chat y la cuadrícula. */
    dentro: enLlamada,
    medios,
    participantes,
    hablando,
    activarMedios,
    soloChat,
    cancelar,
    alternarMicrofono,
    alternarCamara,
    reintentarPeer,
    reintentarLlamada,
  };
}
