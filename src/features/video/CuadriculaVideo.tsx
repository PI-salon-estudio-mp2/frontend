import { useState, type CSSProperties, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { useEsComputador } from '../../hooks/useEsComputador';
import { Avatar } from '../auth/Avatar';
import { columnas } from './cuadricula';
import { disenoAplicado, useDiseno } from './diseno';
import { RecuadroVideo } from './RecuadroVideo';
import type { Llamada } from './SalaVideo';

interface CuadriculaVideoProps {
  llamada: Llamada;
  yo: { username: string; avatar: string };
  sala: { id: string; nombre: string };
  miAvatar: ReactNode;
  /** Muestra el aviso «ID copiado» de la sala (null si falló). */
  notificarCopia?: (id: string | null) => void;
}

const iniciales = (username: string) => username.slice(0, 2).toUpperCase() || '?';
/**
 * Avatar dentro de un recuadro de la llamada, proporcional a su tamaño (`cqh`: alto libre del recuadro,
 * descontado el nombre), entre 28 px y 10 rem.
 */
export const AVATAR_RECUADRO = 'size-[clamp(1.75rem,45cqh,10rem)] overflow-hidden text-[length:clamp(0.75rem,16cqh,3rem)]';

/**
 * #60 · Quien presenta no ve su propia pantalla en grande: si comparte toda la pantalla, se vería la pantalla
 * dentro de la pantalla, repetida (efecto espejo). En su lugar ve este aviso con el botón para dejar de compartir;
 * los demás siguen viendo la pantalla compartida como el recuadro principal.
 */
function PanelPresentando({ onDejar }: { onDejar: () => void | Promise<void> }) {
  return (
    // @container: en un recuadro pequeño queda el título y un botón corto; la explicación solo si hay espacio.
    <div className="@container flex min-h-40 w-full overflow-hidden rounded-2xl border border-primary-200 bg-primary-50 lg:aspect-video lg:min-h-0">
      <div className="flex size-full flex-col items-center justify-center gap-1 p-2 text-center @[24rem]:gap-3 @[24rem]:p-4">
        <Icon name="screen" className="hidden size-10 shrink-0 text-primary-700 @[18rem]:block" />
        <p className="text-xs leading-tight font-bold text-ink @[18rem]:text-lg">Estás presentando tu pantalla</p>
        <p className="hidden max-w-md text-muted @[30rem]:block">Los demás ven tu pantalla en lugar de tu cámara. Tu micrófono sigue como lo dejaste.</p>
        <Button variant="secondary" size="sm" className="max-w-full @max-[18rem]:min-h-8 @max-[18rem]:px-2 @max-[18rem]:text-xs" onClick={() => void onDejar()}>
          <Icon name="screenOff" className="size-4 shrink-0" />
          Dejar de compartir
        </Button>
      </div>
    </div>
  );
}

/** Ancho de la columna de mosaicos pequeños en «Barra lateral». */
const COLUMNA = '14rem';
/** En «Automático» con presentación, cuántas personas caben en la columna de al lado. */
const MAX_AL_LADO = 4;
/** Separación entre recuadros (gap-3) y alto de la franja del nombre mientras alguien presenta. */
const SEPARACION = '0.75rem';
const FRANJA_NOMBRE = '2.25rem';

/** Ancho 16:9 más grande que cabe en el área (`cqw`/`cqh`) con esas columnas y filas. */
function anchoQueCabe(cols: number, filas: number, franja: boolean) {
  const alto = `(100cqh - ${filas - 1} * ${SEPARACION})/${filas}${franja ? ` - ${FRANJA_NOMBRE}` : ''}`;
  return `min((100cqw - ${cols - 1} * ${SEPARACION})/${cols}, (${alto}) * 16/9)`;
}

const variables = (v: Record<string, string>) => v as CSSProperties;

/**
 * US-09 · Cuadrícula de la llamada según el diseño elegido (diseno.ts). En computador ocupa todo el alto
 * disponible y los recuadros (16:9) son lo más grandes que quepan. Cambiar de diseño solo cambia clases:
 * cada persona conserva su <video>, así no se corta el audio ni la imagen; quien no se ve queda oculto.
 * Con una sola persona invita a compartir el ID de la sala.
 */
export function CuadriculaVideo({ llamada, yo, sala, miAvatar, notificarCopia }: CuadriculaVideoProps) {
  const { medios, participantes, reintentarPeer, hablando, presentando, presentador } = llamada;
  const total = participantes.length + 1;
  const esComputador = useEsComputador();
  const hayPresentacion = !!(presentando || presentador);
  const diseno = disenoAplicado(useDiseno(), esComputador, hayPresentacion, total);
  const [fijado, setFijado] = useState<string | null>(null);

  // La persona grande sigue a quien habla y se queda con la última cuando hay silencio.
  const [ultimo, setUltimo] = useState<string | null>(null);
  const hablaAhora = participantes.find((p) => hablando.has(p.peerId))?.peerId ?? (hablando.has('yo') ? 'yo' : undefined);
  if (hablaAhora && hablaAhora !== ultimo && !(ultimo && hablando.has(ultimo))) setUltimo(hablaAhora);

  // Mientras presento no veo mi propio recuadro: en su lugar va el aviso (#60).
  const visibles = [presentando ? 'presentando' : 'yo', ...participantes.map((p) => p.peerId)];
  const enPresentacion = presentando ? 'presentando' : presentador?.peerId;
  // En «Automático» lo compartido es siempre lo grande; fijar solo cuenta en Destacado y Barra lateral.
  const candidatos = diseno === 'presentacion' ? [enPresentacion] : [fijado, enPresentacion, ultimo, participantes[0]?.peerId];
  const grande = candidatos.find((id): id is string => !!id && visibles.includes(id)) ?? visibles[0];

  // «Automático» presentando: al lado van primero quienes tienen la cámara encendida; los que no caben
  // quedan ocultos (se les sigue escuchando). Se ordena con `order`, sin mover los videos.
  const camaras = new Map([['yo', medios.camara && !!medios.stream], ...participantes.map((p) => [p.peerId, p.camara] as const)]);
  const alLado = visibles.filter((id) => id !== grande).sort((a, b) => Number(camaras.get(b)) - Number(camaras.get(a)));
  const enColumna = alLado.slice(0, MAX_AL_LADO);
  const sinEspacio = diseno === 'presentacion' ? alLado.length - enColumna.length : 0;
  const altoColumna = `(100cqh - ${Math.max(enColumna.length - 1, 0)} * ${SEPARACION}${sinEspacio ? ' - 2rem' : ''})/${enColumna.length || 1}`;
  const anchoAlLado = `min(${COLUMNA}, (${altoColumna} - ${FRANJA_NOMBRE}) * 16/9)`;
  const conColumna = diseno === 'lateral' || (diseno === 'presentacion' && alLado.length > 0);

  const cols = columnas(total);
  const filas = Math.ceil(total / cols.computador);
  const conSoloTu = total === 1 && !hayPresentacion;
  const anchoMosaico = conSoloTu ? 'min(58cqw, 100cqh * 16/9)' : anchoQueCabe(cols.computador, filas, hayPresentacion);

  /** Envoltura de cada recuadro: decide dónde va y cuánto mide, sin volver a montar el video. */
  function ubicar(id: string, nombre: string, recuadro: ReactNode) {
    const esGrande = diseno !== 'mosaico' && id === grande;
    // Destacado: mi recuadro se queda abajo a la derecha para ver cómo me veo.
    const miniatura = diseno === 'destacado' && id === 'yo' && !esGrande;
    const oculto = (diseno === 'destacado' && !esGrande && !miniatura)
      || (diseno === 'presentacion' && !esGrande && !enColumna.includes(id));
    const caja = oculto ? 'hidden'
      : diseno === 'mosaico' ? (cols.celular === 1 ? 'w-full lg:w-[var(--ancho)]' : 'w-[calc(50%-0.375rem)] lg:w-[var(--ancho)]')
        : miniatura ? 'w-1/2 self-end lg:absolute lg:right-0 lg:bottom-0 lg:z-10 lg:w-[clamp(10rem,22%,15rem)] lg:rounded-2xl lg:shadow-lg lg:ring-2 lg:ring-white'
          : esGrande ? `flex w-full justify-center ${conColumna ? 'lg:absolute lg:inset-y-0 lg:left-0 lg:w-auto lg:right-[calc(14rem+0.75rem)] lg:items-center' : ''}`
            : diseno === 'presentacion' ? 'flex w-full shrink-0 justify-center lg:w-[14rem]'
              : 'w-full shrink-0 lg:w-[14rem]';
    const ancho = diseno === 'mosaico' ? anchoMosaico
      : esGrande ? (conColumna
        ? `min(100cqw - ${COLUMNA} - ${SEPARACION}, (100cqh${hayPresentacion ? ` - ${FRANJA_NOMBRE}` : ''}) * 16/9)`
        : anchoQueCabe(1, 1, hayPresentacion))
        : diseno === 'presentacion' ? anchoAlLado : undefined;
    const estaFijado = fijado === id;
    const boton = esComputador && !conSoloTu && id !== 'presentando' && diseno !== 'presentacion' && (
      <button
        type="button"
        onClick={() => setFijado(estaFijado ? null : id)}
        aria-label={estaFijado ? `Dejar de fijar a ${nombre}` : `Fijar a ${nombre}`}
        className={`absolute top-2 left-2 z-20 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-white px-2.5 text-xs font-bold text-ink shadow group-hover:opacity-100 focus-visible:opacity-100 ${estaFijado ? '' : 'opacity-0'}`}
      >
        <Icon name="pin" className="size-4" />
        {estaFijado ? 'Dejar de fijar' : 'Fijar'}
      </button>
    );
    const estilo: Record<string, string> = {};
    if (ancho) estilo['--ancho'] = ancho;
    return (
      <div key={id} className={caja} style={diseno === 'mosaico' ? variables(estilo) : diseno === 'presentacion' && !esGrande ? { order: alLado.indexOf(id) } : undefined}>
        <div className={`group relative ${ancho && diseno !== 'mosaico' ? 'w-full lg:w-[var(--ancho)]' : 'w-full'}`} style={diseno === 'mosaico' ? undefined : variables(estilo)}>
          {recuadro}
          {!oculto && boton}
        </div>
      </div>
    );
  }

  const contenedor = conColumna
    ? 'flex flex-col gap-3 lg:relative lg:h-full lg:items-end lg:[justify-content:safe_center] lg:overflow-y-auto'
    : `flex flex-wrap items-center justify-center gap-3 lg:h-full lg:[align-content:safe_center] lg:overflow-y-auto ${diseno === 'destacado' ? 'lg:relative' : ''}`;

  return (
    <div className="mt-4 lg:min-h-0 lg:flex-1 lg:[container-type:size]">
      <div
        data-diseno={diseno}
        className={`${contenedor} ${diseno === 'mosaico' && !conSoloTu ? 'lg:mx-auto lg:max-w-[var(--fila)]' : ''}`}
        style={variables({ '--fila': `calc(${cols.computador} * ${anchoMosaico} + ${cols.computador - 1} * ${SEPARACION} + 1px)` })}
      >
        {presentando && ubicar('presentando', 'tu presentación', <PanelPresentando onDejar={llamada.dejarDeCompartir} />)}
        {!presentando && ubicar('yo', 'ti', (
          <RecuadroVideo
            esPropio
            username={yo.username}
            stream={medios.stream}
            camara={medios.camara}
            microfono={medios.microfono}
            hablando={hablando.has('yo')}
            sinVideo={miAvatar}
            textoSinVideo={medios.stream ? 'Cámara apagada' : llamada.dentro ? 'Solo con el chat' : 'Encendiendo tu cámara…'}
            nombreDebajo={hayPresentacion}
          />
        ))}
        {participantes.map((p) => ubicar(p.peerId, `@${p.username || 'participante'}`, (
          <RecuadroVideo
            username={p.username}
            stream={p.stream}
            camara={p.camara}
            microfono={p.microfono}
            hablando={hablando.has(p.peerId)}
            presentando={p.presentando}
            estado={p.estado}
            sinVideo={<Avatar id={p.avatar} iniciales={iniciales(p.username)} className={AVATAR_RECUADRO} />}
            textoSinVideo="Cámara apagada"
            onReintentar={() => reintentarPeer(p.peerId)}
            nombreDebajo={hayPresentacion}
          />
        )))}
        {sinEspacio > 0 && (
          <p className="shrink-0 text-center text-sm font-bold text-muted lg:w-[14rem]" style={{ order: MAX_AL_LADO }}>
            +{sinEspacio} más en la llamada
          </p>
        )}
        {conSoloTu && <SoloTu sala={sala} notificarCopia={notificarCopia} />}
      </div>
    </div>
  );
}

/** Estado vacío (D-04): todavía no entró nadie más a la llamada. */
function SoloTu({ sala, notificarCopia }: { sala: { id: string; nombre: string }; notificarCopia?: (id: string | null) => void }) {
  const [copia, setCopia] = useState<'ok' | 'error'>();

  // Con `notificarCopia` el éxito sale en el mismo aviso «ID de la sala copiado» (#40).
  async function copiarId() {
    try {
      await navigator.clipboard.writeText(sala.id);
      setCopia(notificarCopia ? undefined : 'ok');
      notificarCopia?.(sala.id);
    } catch {
      setCopia('error');
      notificarCopia?.(null);
    }
  }

  return (
    <div className="w-full lg:w-[calc(42%-0.5rem)] lg:px-4">
      <span className="grid size-12 place-items-center rounded-full bg-primary-50">
        <Icon name="users" className="size-6 text-primary-700" />
      </span>
      <h3 className="mt-3 text-lg font-bold text-ink">Solo estás tú en la sala</h3>
      <p className="mt-2 text-muted">Comparte el ID de la sala para que tu grupo entre. Cuando alguien entre, lo vas a ver aquí.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="text-ink select-all">{sala.id}</code>
        <Button variant="secondary" size="sm" onClick={() => void copiarId()} aria-label={`Copiar ID de la sala «${sala.nombre}» para invitar a tu grupo`}>
          <Icon name="copy" />
          Copiar ID de la sala
        </Button>
      </div>
      <p role="status" aria-atomic="true" className="mt-2 text-sm font-bold">
        {copia === 'ok' && <span className="text-success-700">ID de la sala copiado. Compártelo con tu grupo.</span>}
        {copia === 'error' && <span className="text-danger-700">No pudimos copiar el ID de la sala. Selecciónalo y cópialo manualmente.</span>}
      </p>
    </div>
  );
}
