import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import type { EstadoPeer } from './gestorLlamada';

interface RecuadroVideoProps {
  username: string;
  esPropio?: boolean;
  stream: MediaStream | null;
  camara: boolean;
  microfono: boolean;
  /** Está hablando ahora: borde azul claro y bocina junto al nombre. */
  hablando?: boolean;
  /** US-14 · Su video es la pantalla que comparte: no se refleja como un espejo y el nombre lleva el ícono de pantalla. */
  presentando?: boolean;
  /** Solo para los demás: si la conexión P2P está lista, conectando o falló. */
  estado?: EstadoPeer;
  /** Texto bajo el recuadro sin video (por ejemplo «Tu cámara todavía está apagada»). */
  textoSinVideo?: string;
  /** Avatar o lo que se muestra cuando no hay video (US-09). */
  sinVideo?: React.ReactNode;
  onReintentar?: () => void;
  /** Modo presentación: el nombre va en una franja debajo del video, para no tapar la cara ni lo compartido. */
  nombreDebajo?: boolean;
  /** Con `nombreDebajo`, clases de proporción del área de video (por defecto 16:9). */
  claseVideo?: string;
  className?: string;
}

function tieneVideoActivo(stream: MediaStream | null) {
  return !!stream?.getVideoTracks().some((t) => t.readyState === 'live');
}

/**
 * US-12 · Recuadro de un participante: su video (y su audio, si no es el propio) o, sin cámara,
 * su avatar. El video nunca se deforma: la cámara llena el recuadro (object-cover, sin bordes negros) y una
 * pantalla compartida se muestra completa (object-contain), para no recortar lo que se está explicando.
 */
export function RecuadroVideo({
  username,
  esPropio = false,
  stream,
  camara,
  microfono,
  hablando = false,
  presentando = false,
  estado = 'conectado',
  textoSinVideo,
  sinVideo,
  onReintentar,
  nombreDebajo = false,
  claseVideo = '',
  className = '',
}: RecuadroVideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [sonidoBloqueado, setSonidoBloqueado] = useState(false);
  const nombre = `@${username || 'participante'}`;
  const marcarHablando = hablando && microfono && estado === 'conectado';
  const mostrarVideo = estado === 'conectado' && camara && tieneVideoActivo(stream);

  // Al encender la cámara otra vez la pista de video es nueva (la anterior se detuvo): se vuelve a asignar.
  const pistaVideo = stream?.getVideoTracks?.()[0]?.id;
  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    else if (stream) { el.srcObject = null; el.srcObject = stream; }
    if (!stream) return;
    // Algunos celulares no dejan reproducir sonido sin un toque: se ofrece un botón.
    el.play().then(() => setSonidoBloqueado(false), () => setSonidoBloqueado(!esPropio));
  }, [stream, esPropio, pistaVideo]);

  const etiqueta = [
    `Video de ${nombre}${esPropio ? ' (tú)' : ''}`,
    estado === 'conectando' && 'conectando',
    estado === 'fallida' && 'no se pudo conectar',
    estado === 'conectado' && !camara && 'cámara apagada',
    estado === 'conectado' && !microfono && 'micrófono apagado',
    presentando && 'presentando su pantalla',
    marcarHablando && 'hablando',
  ].filter(Boolean).join(', ');

  // El nombre se lee completo: hasta tres líneas (20 caracteres + «(tú)» en el celular más angosto), sin «…».
  const etiquetaNombre = (
    <p className={`flex max-w-full shrink-0 items-center gap-1.5 self-start rounded-lg bg-ink/85 px-2 py-1 text-left text-xs font-bold @[19rem]:px-2.5 @[19rem]:text-sm ${nombreDebajo ? 'relative m-1' : ''}`}>
      {/* US-14 · Quien presenta lo dice con ícono y con texto (en la etiqueta del recuadro). */}
      {presentando && <Icon name="screen" className="size-4 shrink-0" />}
      {!microfono && estado === 'conectado' && <Icon name="micOff" className="size-4 shrink-0" />}
      {/* US-13 · Cámara apagada: ícono tachado, igual que el micrófono (WCAG 1.4.1: no solo texto ni color). */}
      {!camara && estado === 'conectado' && <Icon name="videoOff" className="size-4 shrink-0" />}
      {/* La bocina repite la señal del borde: no depende solo del color (WCAG 1.4.1). */}
      {marcarHablando && <Icon name="volume" className="size-4 shrink-0 text-primary-300" />}
      <span className="line-clamp-3 min-w-0 wrap-anywhere">{nombre}{esPropio && ' (tú)'}</span>
    </p>
  );

  return (
    <div
      role="group"
      aria-label={etiqueta}
      // @container: el contenido se ajusta al ancho del recuadro (en celular, con 3 o más, son pequeños).
      className={`@container relative isolate overflow-hidden rounded-2xl bg-ink text-white ${nombreDebajo ? 'flex flex-col' : 'aspect-video'} ${className}`}
    >
      {/* Sin franja este contenedor no pinta nada (`contents`): todo se ubica respecto al recuadro. */}
      <div className={nombreDebajo ? `relative aspect-video w-full ${claseVideo}` : 'contents'}>
        {/* Siempre está el <video>: aunque la cámara esté apagada, por él suena el audio de los demás. */}
        <video
          ref={video}
          autoPlay
          playsInline
          muted={esPropio}
          aria-hidden="true"
          className={`absolute inset-0 size-full bg-[#2c3360] ${presentando ? 'object-contain' : 'object-cover'} ${esPropio && !presentando ? '-scale-x-100' : ''} ${mostrarVideo ? '' : 'invisible'}`}
        />

        {sonidoBloqueado && (
          <button
            type="button"
            onClick={() => void video.current?.play().then(() => setSonidoBloqueado(false), () => undefined)}
            className="absolute top-3 right-3 inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-white px-3 text-sm font-bold text-ink"
          >
            Toca para escuchar a {nombre}
          </button>
        )}

        {/* Quien habla: borde de 3 px en azul claro (primary-300, contraste 6,7:1 sobre el fondo oscuro;
            el azul de los botones, primary-600, casi no se ve ahí: 2,3:1). Va encima del video. */}
        {marcarHablando && (
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 rounded-2xl ring-[3px] ring-primary-300 ring-inset" />
        )}

        {/* Capa de encima: el estado (avatar, conectando o fallida) ocupa lo que deja la etiqueta del nombre.
            Como van en columna, nunca se tapan: si el nombre ocupa dos líneas, el avatar se achica.
            Celular y recuadros pequeños: avatar mediano y sin texto de estado (lo dicen el nombre y los íconos). */}
        <div className="absolute inset-0 flex flex-col gap-1 p-2 text-center @[19rem]:gap-2 @[19rem]:p-3">
          <div className="grid min-h-0 flex-1 place-items-center">
            {!mostrarVideo && estado === 'conectando' && (
              <div className="flex flex-col items-center gap-3">
                <Spinner className="size-5 text-white @[19rem]:size-7" />
                {/* En un recuadro pequeño basta el indicador: el nombre ya está en la etiqueta. */}
                <p className="hidden font-bold lg:@[19rem]:block">Conectando con {nombre}…</p>
              </div>
            )}
            {!mostrarVideo && estado === 'fallida' && (
              <div className="flex max-w-sm flex-col items-center gap-1 @[19rem]:gap-2">
                <Icon name="alert" className="hidden size-7 text-accent-300 lg:@[19rem]:block" />
                <p className="hidden text-sm font-bold @[11rem]:block lg:@[19rem]:text-base">
                  <span className="lg:@[19rem]:hidden">No conectó</span>
                  <span className="hidden lg:@[19rem]:inline">No pudimos conectar con {nombre}</span>
                </p>
                <p className="hidden text-sm text-white/80 lg:@[19rem]:block">Puede ser la conexión a internet de alguno de los dos.</p>
                {onReintentar && (
                  <button
                    type="button"
                    onClick={onReintentar}
                    aria-label={`Reintentar la conexión con ${nombre}`}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-ink hover:bg-primary-50 @[19rem]:min-h-10 @[19rem]:gap-2 @[19rem]:px-4 @[19rem]:text-sm lg:@[19rem]:mt-2"
                  >
                    <Icon name="refresh" className="size-4" />
                    Reintentar
                  </button>
                )}
              </div>
            )}
            {!mostrarVideo && estado === 'conectado' && (
              <div className="flex size-full min-h-0 flex-col items-center justify-center gap-3 [container-type:size]">
                {/* Si no queda alto ni para un avatar pequeño (28 px), se oculta: el nombre completo manda. */}
                <div className="hidden [@container(min-height:1.75rem)]:contents">{sinVideo}</div>
                {textoSinVideo && <p className="hidden text-sm text-white/80 lg:@[19rem]:block">{textoSinVideo}</p>}
              </div>
            )}
          </div>

          {!nombreDebajo && etiquetaNombre}
        </div>
      </div>
      {nombreDebajo && etiquetaNombre}
    </div>
  );
}
