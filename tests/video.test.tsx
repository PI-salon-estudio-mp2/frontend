import { describe, expect, it, vi } from 'vitest';
import { ICE_RESPALDO, leerEstadoPantalla, leerIceServers, leerPeer, leerSenal } from '../src/features/video/contratoVideo';
import { GestorLlamada, type CanalVideo, type ParticipanteVideo } from '../src/features/video/gestorLlamada';
import { motivoDelError, obtenerMedios, obtenerPantalla, pistaDeRelleno, textoPantallaNoComparte, vigilarPistas } from '../src/features/video/medios';

// ---------- Dobles de prueba: canal (socket) y peers de simple-peer ----------

type Fn = (...args: unknown[]) => void;

class PeerFalso {
  handlers = new Map<string, Fn[]>();
  recibidas: unknown[] = [];
  destroyed = false;
  constructor(public opciones: { initiator?: boolean; stream?: unknown }) {}
  on(evento: string, fn: Fn) {
    this.handlers.set(evento, [...(this.handlers.get(evento) ?? []), fn]);
    return this;
  }
  emitir(evento: string, ...args: unknown[]) {
    (this.handlers.get(evento) ?? []).forEach((fn) => fn(...args));
  }
  signal(d: unknown) { this.recibidas.push(d); }
  enviadas: string[] = [];
  send(dato: string) { this.enviadas.push(dato); }
  cambios: [unknown, unknown, unknown][] = [];
  replaceTrack(anterior: unknown, nueva: unknown, stream: unknown) { this.cambios.push([anterior, nueva, stream]); }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.emitir('close');
  }
}

function montar(
  respuestaJoin: unknown = { ok: true, data: { peers: [] } },
  esperaMs = 1_000,
  streamLocal: MediaStream | null = null,
  extra: { presentando?: boolean; alRechazarPresentacion?: (mensaje: string) => void } = {},
) {
  const enviados: { evento: string; datos: Record<string, unknown> }[] = [];
  /** Lo que responde el servidor a screen:state (se puede cambiar en cada prueba). */
  const respuestas: Record<string, unknown> = { 'screen:state': { ok: true, data: {} } };
  const oyentes = new Map<string, (d: unknown) => void>();
  const peers: PeerFalso[] = [];
  let ultimos: ParticipanteVideo[] = [];
  let n = 0;
  const canal: CanalVideo = {
    pedir: async (evento, datos) => {
      enviados.push({ evento, datos: datos as Record<string, unknown> });
      return (respuestas[evento] ?? respuestaJoin) as never;
    },
    enviar: (evento, datos) => { enviados.push({ evento, datos: datos as Record<string, unknown> }); },
    escuchar: (evento, fn) => {
      oyentes.set(evento, fn);
      return () => oyentes.delete(evento);
    },
  };
  const gestor = new GestorLlamada({
    canal,
    roomId: 'K7P2QX9M',
    crearPeer: (opciones) => {
      const p = new PeerFalso(opciones);
      peers.push(p);
      return p as never;
    },
    iceServers: ICE_RESPALDO,
    streamLocal,
    medios: { camara: true, microfono: true },
    alCambiar: (lista) => { ultimos = lista; },
    esperaMs,
    generarId: () => `c${++n}`,
    ...extra,
  });
  const servidor = (evento: string, dato: unknown) => oyentes.get(evento)?.(dato);
  return { gestor, enviados, oyentes, peers, servidor, respuestas, lista: () => ultimos };
}

const peer = (peerId: string, extra = {}) => ({ peerId, uid: `uid-${peerId}`, username: peerId, avatar: 'azul', camara: true, microfono: true, presentando: false, ...extra });
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Malla P2P (TS-03 · US-12) ----------

describe('Gestor de la llamada', () => {
  it('al entrar, es el iniciador con cada peer que ya estaba y envía su señal solo a ese peer', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B'), peer('C')] } });
    const r = await m.gestor.entrar();
    expect(r.ok).toBe(true);
    expect(m.enviados[0]).toEqual({ evento: 'rtc:join', datos: { roomId: 'K7P2QX9M', camara: true, microfono: true } });
    expect(m.peers).toHaveLength(2);
    expect(m.peers.every((p) => p.opciones.initiator === true)).toBe(true);
    expect(m.lista().map((p) => [p.peerId, p.estado])).toEqual([['B', 'conectando'], ['C', 'conectando']]);

    m.peers[0].emitir('signal', { type: 'offer', sdp: 'x' });
    expect(m.enviados.at(-1)).toEqual({
      evento: 'rtc:signal',
      datos: { roomId: 'K7P2QX9M', to: 'B', signal: { c: 'c1', d: { type: 'offer', sdp: 'x' } } },
    });
    m.gestor.salir();
  });

  it('cuando la conexión queda lista muestra el video del otro', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B')] } });
    await m.gestor.entrar();
    const stream = { id: 'stream-B' };
    m.peers[0].emitir('stream', stream);
    m.peers[0].emitir('connect');
    expect(m.lista()[0]).toMatchObject({ peerId: 'B', estado: 'conectado', stream });
    m.gestor.salir();
  });

  it('si entra alguien, espera su oferta y le responde (no inicia él)', async () => {
    const m = montar();
    await m.gestor.entrar();
    m.servidor('rtc:peer-joined', peer('D', { camara: false }));
    expect(m.lista()).toEqual([expect.objectContaining({ peerId: 'D', estado: 'conectando', camara: false })]);
    expect(m.peers).toHaveLength(0);

    // Un candidato suelto de una conexión que todavía no existe se ignora.
    m.servidor('rtc:signal', { from: 'D', signal: { c: 'x9', d: { candidate: {} } } });
    expect(m.peers).toHaveLength(0);

    m.servidor('rtc:signal', { from: 'D', signal: { c: 'x9', d: { type: 'offer', sdp: 'o' } } });
    expect(m.peers).toHaveLength(1);
    expect(m.peers[0].opciones.initiator).toBe(false);
    expect(m.peers[0].recibidas).toEqual([{ type: 'offer', sdp: 'o' }]);

    m.servidor('rtc:signal', { from: 'D', signal: { c: 'x9', d: { candidate: { c: 1 } } } });
    expect(m.peers[0].recibidas).toHaveLength(2);
    m.gestor.salir();
  });

  it('al salir alguien se cierra su conexión y deja de verse', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B'), peer('C')] } });
    await m.gestor.entrar();
    m.servidor('rtc:peer-left', { peerId: 'B', uid: 'uid-B' });
    expect(m.peers[0].destroyed).toBe(true);
    expect(m.lista().map((p) => p.peerId)).toEqual(['C']);
    m.gestor.salir();
  });

  it('sincroniza el estado de cámara y micrófono de los demás', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B')] } });
    await m.gestor.entrar();
    m.servidor('media:state', { peerId: 'B', uid: 'uid-B', camara: false, microfono: false });
    expect(m.lista()[0]).toMatchObject({ camara: false, microfono: false });
    m.gestor.actualizarMedios({ camara: false, microfono: true });
    expect(m.enviados.at(-1)).toEqual({ evento: 'media:state', datos: { roomId: 'K7P2QX9M', camara: false, microfono: true } });
    m.gestor.salir();
  });

  it('si no conecta a tiempo queda «fallida» y «Reintentar» abre una conexión nueva', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B')] } }, 30);
    await m.gestor.entrar();
    await esperar(60);
    expect(m.lista()[0].estado).toBe('fallida');
    expect(m.peers[0].destroyed).toBe(true);

    m.gestor.reintentar('B');
    expect(m.peers).toHaveLength(2);
    expect(m.peers[1].opciones.initiator).toBe(true);
    expect(m.lista()[0].estado).toBe('conectando');
    // Las señales de la conexión vieja (c1) ya no se aplican a la nueva (c2).
    m.servidor('rtc:signal', { from: 'B', signal: { c: 'c1', d: { type: 'answer' } } });
    expect(m.peers[1].recibidas).toHaveLength(0);
    m.servidor('rtc:signal', { from: 'B', signal: { c: 'c2', d: { type: 'answer' } } });
    expect(m.peers[1].recibidas).toEqual([{ type: 'answer' }]);
    m.gestor.salir();
  });

  it('si la conexión se corta (error o close) el recuadro muestra el error', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B')] } });
    await m.gestor.entrar();
    m.peers[0].emitir('connect');
    m.peers[0].emitir('error', new Error('Connection failed'));
    expect(m.lista()[0].estado).toBe('fallida');
    m.gestor.salir();
  });

  it('al salir avisa al servidor, cierra todo y deja de escuchar', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B'), peer('C')] } });
    await m.gestor.entrar();
    m.gestor.salir();
    expect(m.enviados.at(-1)).toEqual({ evento: 'rtc:leave', datos: { roomId: 'K7P2QX9M' } });
    expect(m.peers.every((p) => p.destroyed)).toBe(true);
    expect(m.oyentes.size).toBe(0);
    expect(m.lista()).toEqual([]);
  });

  it('si el servidor rechaza la entrada devuelve el error y no queda escuchando', async () => {
    const m = montar({ ok: false, error: { code: 'NOT_IN_ROOM', message: 'Primero tienes que entrar a la sala.' } });
    const r = await m.gestor.entrar();
    expect(r).toEqual({ ok: false, error: { code: 'NOT_IN_ROOM', message: 'Primero tienes que entrar a la sala.' } });
    expect(m.oyentes.size).toBe(0);
  });
});

// ---------- Cámara y micrófono (US-12) ----------

const fallo = (name: string) => Object.assign(new Error(name), { name });

describe('Permisos de cámara y micrófono', () => {
  it('con permiso entra con cámara y micrófono', async () => {
    const stream = { id: 's' } as unknown as MediaStream;
    const r = await obtenerMedios(async () => stream);
    expect(r).toEqual({ ok: true, stream, camara: true, microfono: true });
  });

  it('si niega el permiso no vuelve a preguntar', async () => {
    let veces = 0;
    const r = await obtenerMedios(async () => { veces++; throw fallo('NotAllowedError'); });
    expect(r).toEqual({ ok: false, motivo: 'denegado' });
    expect(veces).toBe(1);
  });

  it('sin cámara entra solo con el micrófono', async () => {
    const stream = { id: 'audio' } as unknown as MediaStream;
    const r = await obtenerMedios(async (c) => {
      if (c.video) throw fallo('NotFoundError');
      return stream;
    });
    expect(r).toEqual({ ok: true, stream, camara: false, microfono: true });
  });

  it('sin cámara ni micrófono lo explica', async () => {
    const r = await obtenerMedios(async () => { throw fallo('NotFoundError'); });
    expect(r).toEqual({ ok: false, motivo: 'sin-dispositivos' });
    expect(await obtenerMedios(null)).toEqual({ ok: false, motivo: 'no-soportado' });
    expect(motivoDelError(fallo('NotReadableError'))).toBe('ocupado');
  });
});

describe('Datos del servidor de video', () => {
  it('usa un STUN público si el servidor no envía servidores ICE', () => {
    expect(leerIceServers(null)).toEqual(ICE_RESPALDO);
    expect(leerIceServers({ iceServers: [] })).toEqual(ICE_RESPALDO);
    const turn = { urls: ['turn:relay1.expressturn.com:3478'], username: 'u', credential: 'p' };
    expect(leerIceServers({ iceServers: [turn] })).toEqual([turn]);
  });

  it('descarta señales mal formadas', () => {
    expect(leerSenal({ from: 'A', signal: { c: 'c1', d: { type: 'offer' } } })).toEqual({ from: 'A', signal: { c: 'c1', d: { type: 'offer' } } });
    expect(leerSenal({ from: 'A', signal: { type: 'offer' } })).toBeNull();
    expect(leerSenal({ signal: { c: 'c1', d: {} } })).toBeNull();
  });
});

describe('Apagar la cámara de verdad', () => {
  it('cambia la pista de video en todas las conexiones abiertas, sin renegociar', async () => {
    const stream = {} as MediaStream;
    const camara = { kind: 'video', id: 'camara' } as MediaStreamTrack;
    const negra = { kind: 'video', id: 'negra' } as MediaStreamTrack;
    const m = montar({ ok: true, data: { peers: [peer('B'), peer('C')] } }, 1_000, stream);
    await m.gestor.entrar();
    expect(m.peers[0].opciones.stream).toBe(stream);
    m.peers[1].destroy(); // C se cayó: ya no se le cambia nada
    m.gestor.cambiarPista(camara, negra);
    expect(m.peers[0].cambios).toEqual([[camara, negra, stream]]);
    expect(m.peers[1].cambios).toEqual([]);
    m.gestor.salir();
    m.gestor.cambiarPista(negra, camara);
    expect(m.peers[0].cambios).toHaveLength(1);
  });
});


describe('Video negro de relleno (CP-F-18)', () => {
  it('se sigue repintando mientras la pista vive, para que quien entra después reciba fotogramas', () => {
    vi.useFakeTimers();
    const pista = { readyState: 'live' as MediaStreamTrackState };
    const fillRect = vi.fn();
    const lienzo = {
      getContext: () => ({ fillRect }),
      captureStream: () => ({ getVideoTracks: () => [pista] }),
    };
    const crear = vi.spyOn(document, 'createElement').mockReturnValue(lienzo as unknown as HTMLCanvasElement);
    try {
      expect(pistaDeRelleno()).toBe(pista);
      fillRect.mockClear();
      vi.advanceTimersByTime(2_000);
      expect(fillRect).toHaveBeenCalledTimes(4);
      // Al detenerla (cámara encendida otra vez o salida de la sala) se deja de repintar.
      pista.readyState = 'ended';
      vi.advanceTimersByTime(2_000);
      expect(fillRect).toHaveBeenCalledTimes(4);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      crear.mockRestore();
      vi.useRealTimers();
    }
  });
});


// ---------- Control de estados de audio y video (US-13) ----------

describe('Llegada tardía (US-13)', () => {
  it('quien entra después ve el micrófono silenciado y la cámara apagada de los demás desde el primer momento', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B', { microfono: false }), peer('C', { camara: false })] } });
    await m.gestor.entrar();
    expect(m.lista().map((p) => [p.peerId, p.camara, p.microfono])).toEqual([['B', true, false], ['C', false, true]]);
    m.gestor.salir();
  });

  it('quien ya estaba ve el estado correcto de quien llega con el micrófono silenciado', async () => {
    const m = montar();
    await m.gestor.entrar();
    m.servidor('rtc:peer-joined', peer('D', { microfono: false, camara: false }));
    expect(m.lista()[0]).toMatchObject({ peerId: 'D', camara: false, microfono: false });
    m.gestor.salir();
  });

  it('cada cambio de cámara o micrófono se avisa a los demás con el estado completo', async () => {
    const m = montar();
    await m.gestor.entrar();
    m.gestor.actualizarMedios({ camara: true, microfono: false });
    m.gestor.actualizarMedios({ camara: false, microfono: false });
    const estados = m.enviados.filter((e) => e.evento === 'media:state').map((e) => e.datos);
    expect(estados).toEqual([
      { roomId: 'K7P2QX9M', camara: true, microfono: false },
      { roomId: 'K7P2QX9M', camara: false, microfono: false },
    ]);
    m.gestor.salir();
  });
});

describe('Micrófono o cámara que se desconectan (US-13)', () => {
  function pistaFalsa(kind: string) {
    const fns = new Set<() => void>();
    return {
      kind,
      addEventListener: (_: string, fn: () => void) => { fns.add(fn); },
      removeEventListener: (_: string, fn: () => void) => { fns.delete(fn); },
      terminar: () => fns.forEach((fn) => fn()),
      escuchas: () => fns.size,
    };
  }

  it('avisa de qué tipo es la pista que terminó y deja de vigilar al cancelar', () => {
    const micro = pistaFalsa('audio');
    const camara = pistaFalsa('video');
    const stream = { getTracks: () => [micro, camara] } as unknown as MediaStream;
    const avisos: string[] = [];
    const parar = vigilarPistas(stream, (tipo) => avisos.push(tipo));
    micro.terminar();
    camara.terminar();
    expect(avisos).toEqual(['audio', 'video']);
    parar();
    expect(micro.escuchas() + camara.escuchas()).toBe(0);
  });

  it('sin stream (solo con el chat) no hay nada que vigilar', () => {
    expect(() => vigilarPistas(null, () => undefined)()).not.toThrow();
  });
});


// ---------- Compartir pantalla (US-14) ----------

describe('Quién presenta lo decide y lo avisa el servidor: screen:state (US-14 · Sprint 5)', () => {
  it('lee el aviso del servidor y descarta lo mal formado', () => {
    expect(leerEstadoPantalla({ peerId: 'B', uid: 'u', presentando: true })).toEqual({ peerId: 'B', presentando: true });
    expect(leerEstadoPantalla({ peerId: 'B', presentando: 'si' })).toBeNull();
    expect(leerEstadoPantalla({ presentando: true })).toBeNull();
    expect(leerEstadoPantalla(null)).toBeNull();
    expect(leerPeer(peer('B', { presentando: true }))?.presentando).toBe(true);
    expect(leerPeer({ peerId: 'B' })?.presentando).toBe(false);
  });

  it('empezar y dejar de presentar se piden al servidor con screen:state', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B')] } });
    await m.gestor.entrar();
    const r = await m.gestor.anunciarPresentacion(true);
    expect(r.ok).toBe(true);
    expect(m.enviados.at(-1)).toEqual({ evento: 'screen:state', datos: { roomId: 'K7P2QX9M', presentando: true } });
    await m.gestor.anunciarPresentacion(false);
    expect(m.enviados.at(-1)).toEqual({ evento: 'screen:state', datos: { roomId: 'K7P2QX9M', presentando: false } });
    expect(m.peers[0].enviadas).toEqual([]); // ya no se usa el canal de datos
    m.gestor.salir();
  });

  it('si otra persona ya presenta, el servidor responde SCREEN_BUSY con su nombre', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B', { presentando: true })] } });
    await m.gestor.entrar();
    m.respuestas['screen:state'] = { ok: false, error: { code: 'SCREEN_BUSY', message: '@B está presentando. Cuando termine, podrás compartir tu pantalla.' } };
    const r = await m.gestor.anunciarPresentacion(true);
    expect(r).toMatchObject({ ok: false, error: { code: 'SCREEN_BUSY' } });
    m.gestor.salir();
  });

  it('quien entra tarde sabe quién presenta desde el ack de rtc:join, antes de que llegue el video', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B', { presentando: true }), peer('C')] } });
    await m.gestor.entrar();
    expect(m.lista().map((p) => [p.peerId, p.estado, p.presentando])).toEqual([['B', 'conectando', true], ['C', 'conectando', false]]);
    m.gestor.salir();
  });

  it('muestra quién presenta según screen:state, y lo mantiene aunque falle su conexión (lo dice el servidor)', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B'), peer('C')] } });
    await m.gestor.entrar();
    m.peers[0].emitir('connect');
    expect(m.lista().map((p) => p.presentando)).toEqual([false, false]);
    m.servidor('screen:state', { peerId: 'B', uid: 'uid-B', presentando: true });
    expect(m.lista().map((p) => p.presentando)).toEqual([true, false]);
    m.servidor('screen:state', { peerId: 'B', presentando: 'basura' });
    expect(m.lista()[0].presentando).toBe(true);
    m.servidor('screen:state', { peerId: 'X', presentando: true }); // alguien que no está: se ignora
    m.peers[0].emitir('error', new Error('Connection failed'));
    expect(m.lista()[0]).toMatchObject({ estado: 'fallida', presentando: true });
    m.servidor('screen:state', { peerId: 'B', uid: 'uid-B', presentando: false });
    expect(m.lista()[0].presentando).toBe(false);
    m.gestor.salir();
  });

  it('quien presenta y se va deja de figurar (screen:state false y luego rtc:peer-left)', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B', { presentando: true })] } });
    await m.gestor.entrar();
    m.servidor('screen:state', { peerId: 'B', uid: 'uid-B', presentando: false });
    expect(m.lista()[0].presentando).toBe(false);
    m.servidor('rtc:peer-left', { peerId: 'B', uid: 'uid-B' });
    expect(m.lista()).toEqual([]);
    m.gestor.salir();
  });

  it('al volver a entrar presentando, vuelve a pedir el turno; si otra persona lo tomó, avisa para dejar de compartir', async () => {
    const rechazos: string[] = [];
    const m = montar({ ok: true, data: { peers: [peer('B')] } }, 1_000, null, { presentando: true, alRechazarPresentacion: (t) => rechazos.push(t) });
    m.respuestas['screen:state'] = { ok: false, error: { code: 'SCREEN_BUSY', message: '@B está presentando.' } };
    await m.gestor.entrar();
    expect(m.enviados.map((e) => e.evento)).toEqual(['rtc:join', 'screen:state']);
    expect(rechazos).toEqual(['@B está presentando.']);
    m.gestor.salir();
  });

  it('si no estaba presentando, al entrar no pide el turno', async () => {
    const m = montar({ ok: true, data: { peers: [peer('B')] } });
    await m.gestor.entrar();
    expect(m.enviados.map((e) => e.evento)).toEqual(['rtc:join']);
    m.gestor.salir();
  });

  it('la pantalla reemplaza el video en todas las conexiones sin renegociar, y al dejar de compartir vuelve el anterior', async () => {
    const stream = {} as MediaStream;
    const camara = { kind: 'video', id: 'camara' } as MediaStreamTrack;
    const pantalla = { kind: 'video', id: 'pantalla' } as MediaStreamTrack;
    const m = montar({ ok: true, data: { peers: [peer('B'), peer('C')] } }, 1_000, stream);
    await m.gestor.entrar();
    m.gestor.cambiarPista(camara, pantalla);
    m.gestor.cambiarPista(pantalla, camara);
    expect(m.peers[0].cambios).toEqual([[camara, pantalla, stream], [pantalla, camara, stream]]);
    expect(m.peers[1].cambios).toEqual([[camara, pantalla, stream], [pantalla, camara, stream]]);
    expect(m.peers.every((p) => p.recibidas.length === 0)).toBe(true); // nada de señalización nueva
    m.gestor.salir();
  });
});

describe('Selector de pantalla del navegador (US-14)', () => {
  it('devuelve la pista de la pantalla elegida, sin audio', async () => {
    const pista = { kind: 'video', contentHint: '' } as unknown as MediaStreamTrack;
    let pedido: { audio?: unknown } = {};
    const r = await obtenerPantalla(async (c) => {
      pedido = c as { audio?: unknown };
      return { getVideoTracks: () => [pista] } as unknown as MediaStream;
    });
    expect(r).toEqual({ ok: true, pista });
    expect(pedido.audio).toBe(false);
    expect(pista.contentHint).toBe('detail');
  });

  it('si cierra el selector no hay cambios ni mensaje', async () => {
    const r = await obtenerPantalla(async () => { throw fallo('NotAllowedError'); });
    expect(r).toEqual({ ok: false, motivo: 'cancelado' });
    expect(textoPantallaNoComparte('cancelado')).toBeUndefined();
  });

  it('si el navegador no lo permite lo explica', async () => {
    expect(await obtenerPantalla(null)).toEqual({ ok: false, motivo: 'no-soportado' });
    expect(textoPantallaNoComparte('no-soportado')).toContain('no permite compartir pantalla');
    const r = await obtenerPantalla(async () => { throw fallo('NotReadableError'); });
    expect(r).toEqual({ ok: false, motivo: 'ocupado' });
    expect(textoPantallaNoComparte('ocupado')).toBeTruthy();
  });
});