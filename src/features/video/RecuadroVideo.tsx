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
  /** Solo para los demás: si la conexión P2P está lista, conectando o falló. */
  estado?: EstadoPeer;
  /** Texto bajo el recuadro sin video (por ejemplo «Tu cámara todavía está apagada»). */
  textoSinVideo?: string;
  /** Avatar o lo que se muestra cuando no hay video (US-09). */
  sinVideo?: React.ReactNode;
  onReintentar?: () => void;
  className?: string;
}

function tieneVideoActivo(stream: MediaStream | null) {
  return !!stream?.getVideoTracks().some((t) => t.readyState === 'live');
}

/**
 * US-12 · Recuadro de un participante: su video (y su audio, si no es el propio) o, sin cámara,
 * su avatar. El video nunca se deforma: se muestra completo (object-contain) sobre fondo oscuro.
 */
export function RecuadroVideo({
  username,
  esPropio = false,
  stream,
  camara,
  microfono,
  hablando = false,
  estado = 'conectado',
  textoSinVideo,
  sinVideo,
  onReintentar,
  className = '',
}: RecuadroVideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [sonidoBloqueado, setSonidoBloqueado] = useState(false);
  const nombre = `@${username || 'participante'}`;
  const marcarHablando = hablando && microfono && estado === 'conectado';
  const mostrarVideo = estado === 'conectado' && camara && tieneVideoActivo(stream);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (!stream) return;
    // Algunos celulares no dejan reproducir sonido sin un toque: se ofrece un botón.
    el.play().then(() => setSonidoBloqueado(false), () => setSonidoBloqueado(!esPropio));
  }, [stream, esPropio]);

  const etiqueta = [
    `Video de ${nombre}${esPropio ? ' (tú)' : ''}`,
    estado === 'conectando' && 'conectando',
    estado === 'fallida' && 'no se pudo conectar',
    estado === 'conectado' && !camara && 'cámara apagada',
    estado === 'conectado' && !microfono && 'micrófono apagado',
    marcarHablando && 'hablando',
  ].filter(Boolean).join(', ');

  return (
    <div
      role="group"
      aria-label={etiqueta}
      // @container: el contenido se ajusta al ancho del recuadro (en celular, con 3 o más, son pequeños).
      className={`@container relative isolate aspect-video overflow-hidden rounded-2xl bg-ink text-white ${className}`}
    >
      {/* Siempre está el <video>: aunque la cámara esté apagada, por él suena el audio de los demás. */}
      <video
        ref={video}
        autoPlay
        playsInline
        muted={esPropio}
        aria-hidden="true"
        className={`absolute inset-0 size-full bg-[#2c3360] object-contain ${esPropio ? '-scale-x-100' : ''} ${mostrarVideo ? '' : 'invisible'}`}
      />

      {!mostrarVideo && (
        // pb-10: el contenido queda centrado encima de la etiqueta del nombre, sin taparla.
        <div className="absolute inset-0 grid place-items-center p-2 pb-10 text-center @[18rem]:p-4 @[18rem]:pb-10">
          {estado === 'conectando' && (
            <div className="flex flex-col items-center gap-1 @[18rem]:gap-3">
              <Spinner className="size-5 text-white @[18rem]:size-7" />
              {/* En un recuadro pequeño basta el indicador: el nombre ya está en la etiqueta. */}
              <p className="hidden font-bold @[18rem]:block">Conectando con {nombre}…</p>
            </div>
          )}
          {estado === 'fallida' && (
            <div className="flex max-w-sm flex-col items-center gap-1 @[18rem]:gap-2">
              <Icon name="alert" className="hidden size-7 text-accent-300 @[18rem]:block" />
              <p className="text-sm font-bold @[18rem]:text-base">
                <span className="@[18rem]:hidden">No conectó</span>
                <span className="hidden @[18rem]:inline">No pudimos conectar con {nombre}</span>
              </p>
              <p className="hidden text-sm text-white/80 @[18rem]:block">Puede ser la conexión a internet de alguno de los dos.</p>
              {onReintentar && (
                <button
                  type="button"
                  onClick={onReintentar}
                  aria-label={`Reintentar la conexión con ${nombre}`}
                  className="inline-flex min-h-9 cursor-pointer @[18rem]:mt-2 @[18rem]:min-h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-ink hover:bg-primary-50"
                >
                  <Icon name="refresh" />
                  Reintentar
                </button>
              )}
            </div>
          )}
          {estado === 'conectado' && (
            <div className="flex flex-col items-center gap-3">
              {sinVideo}
              {textoSinVideo && <p className="hidden text-sm text-white/80 @[18rem]:block">{textoSinVideo}</p>}
            </div>
          )}
        </div>
      )}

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

      <p className="absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-lg bg-ink/85 px-2.5 py-1 text-sm font-bold">
        {!microfono && estado === 'conectado' && <Icon name="micOff" className="size-4 shrink-0" />}
        {/* La bocina repite la señal del borde: no depende solo del color (WCAG 1.4.1). */}
        {marcarHablando && <Icon name="volume" className="size-4 shrink-0 text-primary-300" />}
        <span className="truncate">{nombre}{esPropio && ' (tú)'}</span>
      </p>
    </div>
  );
}
