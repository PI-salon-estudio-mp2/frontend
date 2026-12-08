/**
 * US-12 · Cámara y micrófono del estudiante. Si no tiene cámara se entra solo con el micrófono (y al
 * revés); si negó el permiso o no tiene ninguno de los dos, se explica qué pasó y puede seguir con el chat.
 */

export type MotivoSinMedios = 'denegado' | 'sin-dispositivos' | 'ocupado' | 'no-soportado' | 'desconocido';

export type ResultadoMedios =
  | { ok: true; stream: MediaStream; camara: boolean; microfono: boolean }
  | { ok: false; motivo: MotivoSinMedios };

const VIDEO: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' };
const AUDIO: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Traduce el error de getUserMedia a lo que se le explica al estudiante. */
export function motivoDelError(error: unknown): MotivoSinMedios {
  const nombre = (error as { name?: unknown } | null)?.name;
  switch (nombre) {
    case 'NotAllowedError':
    case 'SecurityError':
    case 'PermissionDeniedError':
      return 'denegado';
    case 'NotFoundError':
    case 'OverconstrainedError':
    case 'DevicesNotFoundError':
      return 'sin-dispositivos';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'ocupado';
    default:
      return 'desconocido';
  }
}

type PedirMedios = (constraints: MediaStreamConstraints) => Promise<MediaStream>;

function pedirDelNavegador(): PedirMedios | null {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  return md?.getUserMedia ? (c) => md.getUserMedia(c) : null;
}

/**
 * Pide cámara y micrófono. Si falta un dispositivo, prueba con el otro solo.
 * `pedir` se puede reemplazar en las pruebas.
 */
export async function obtenerMedios(pedir: PedirMedios | null = pedirDelNavegador()): Promise<ResultadoMedios> {
  if (!pedir) return { ok: false, motivo: 'no-soportado' };
  try {
    const stream = await pedir({ video: VIDEO, audio: AUDIO });
    return { ok: true, stream, camara: true, microfono: true };
  } catch (error) {
    const motivo = motivoDelError(error);
    // Negar el permiso aplica a los dos: no se vuelve a preguntar.
    if (motivo === 'denegado') return { ok: false, motivo };
    // Falta la cámara o el micrófono (o uno está ocupado): se prueba con cada uno por separado.
    for (const [constraints, camara] of [[{ audio: AUDIO }, false], [{ video: VIDEO }, true]] as const) {
      try {
        const stream = await pedir(constraints);
        return { ok: true, stream, camara, microfono: !camara };
      } catch (otro) {
        if (motivoDelError(otro) === 'denegado') return { ok: false, motivo: 'denegado' };
      }
    }
    return { ok: false, motivo };
  }
}

/** Apaga la cámara y el micrófono de verdad (se apaga la luz de la cámara). */
export function detenerMedios(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => track.stop());
}

/** Pide solo la cámara (al volver a encenderla: el permiso ya está dado, no sale el aviso). */
export async function obtenerCamara(pedir: PedirMedios | null = pedirDelNavegador()): Promise<
  { ok: true; pista: MediaStreamTrack } | { ok: false; motivo: MotivoSinMedios }
> {
  if (!pedir) return { ok: false, motivo: 'no-soportado' };
  try {
    const pista = (await pedir({ video: VIDEO })).getVideoTracks()[0];
    return pista ? { ok: true, pista } : { ok: false, motivo: 'sin-dispositivos' };
  } catch (error) {
    return { ok: false, motivo: motivoDelError(error) };
  }
}

/**
 * Pista de video negra (un lienzo vacío) que ocupa el lugar de la cámara mientras está apagada: así la
 * cámara se puede detener de verdad (se apaga la luz) sin cerrar las conexiones. null si el navegador
 * no permite capturar un lienzo.
 */
export function pistaDeRelleno(): MediaStreamTrack | null {
  try {
    const lienzo = document.createElement('canvas');
    lienzo.width = 16;
    lienzo.height = 9;
    lienzo.getContext('2d')?.fillRect(0, 0, lienzo.width, lienzo.height);
    return lienzo.captureStream?.(1).getVideoTracks()[0] ?? null;
  } catch {
    return null;
  }
}


/**
 * US-13 · Avisa cuando una pista propia termina sola (se desconectó el micrófono o la cámara, o el
 * sistema se la quitó). Detenerla desde la aplicación (`stop()`) no dispara este aviso.
 * Devuelve la función para dejar de vigilar.
 */
export function vigilarPistas(stream: MediaStream | null | undefined, alTerminar: (tipo: 'audio' | 'video') => void): () => void {
  if (!stream) return () => undefined;
  const bajas = stream.getTracks().map((pista) => {
    const tipo = pista.kind === 'audio' ? 'audio' : 'video';
    const fn = () => alTerminar(tipo);
    pista.addEventListener('ended', fn);
    return () => pista.removeEventListener('ended', fn);
  });
  return () => bajas.forEach((baja) => baja());
}

/** Qué se le dice al estudiante cuando su micrófono o su cámara dejan de funcionar en plena llamada. */
export const TEXTOS_DISPOSITIVO_PERDIDO = {
  audio: 'Tu micrófono dejó de funcionar. Revisa que esté conectado y pulsa «Activar micrófono».',
  video: 'Tu cámara dejó de funcionar. Revisa que esté conectada y pulsa «Encender cámara».',
} as const;

/** Mensaje si no se pudo volver a encender la cámara. */
export function textoCamaraNoEnciende(motivo: MotivoSinMedios) {
  if (motivo === 'denegado') return 'Tu navegador bloqueó la cámara. Pulsa el candado junto a la dirección y permítela.';
  if (motivo === 'ocupado') return 'No pudimos encender la cámara: otra aplicación la está usando. Ciérrala y vuelve a intentarlo.';
  return 'No pudimos encender la cámara. Vuelve a intentarlo.';
}

/** Prende o apaga un tipo de pista sin renegociar (los demás dejan de ver o escuchar al instante). */
export function habilitarPistas(stream: MediaStream | null | undefined, tipo: 'audio' | 'video', activo: boolean) {
  const pistas = tipo === 'audio' ? stream?.getAudioTracks() : stream?.getVideoTracks();
  pistas?.forEach((track) => { track.enabled = activo; });
}

export const TEXTOS_SIN_MEDIOS: Record<MotivoSinMedios, { titulo: string; detalle: string }> = {
  denegado: {
    titulo: 'No tenemos permiso para usar tu cámara ni tu micrófono',
    detalle: 'Tu navegador los bloqueó. Para activarlos:',
  },
  'sin-dispositivos': {
    titulo: 'No encontramos una cámara ni un micrófono',
    detalle: 'Conecta una cámara o unos audífonos con micrófono y pulsa «Reintentar».',
  },
  ocupado: {
    titulo: 'Tu cámara o tu micrófono están ocupados',
    detalle: 'Otra aplicación o pestaña los está usando. Ciérrala y pulsa «Reintentar».',
  },
  'no-soportado': {
    titulo: 'Tu navegador no permite videollamadas',
    detalle: 'Abre la sala en una versión reciente de Chrome, Edge, Firefox o Safari.',
  },
  desconocido: {
    titulo: 'No pudimos activar tu cámara ni tu micrófono',
    detalle: 'Revisa que estén conectados y pulsa «Reintentar».',
  },
};
