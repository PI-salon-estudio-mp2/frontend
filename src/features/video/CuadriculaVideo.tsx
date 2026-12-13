import { useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { Avatar } from '../auth/Avatar';
import { anchoRecuadro } from './cuadricula';
import type { ParticipanteVideo } from './gestorLlamada';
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
 * Avatar dentro de un recuadro de la llamada. Celular y recuadros pequeños: mediano (40 px); en un
 * recuadro muy bajo se achica a lo que deje el nombre (max-h-full con aspect-square). Recuadros
 * grandes de computador (≥ 19 rem de ancho): grande, como antes.
 */
export const AVATAR_RECUADRO = 'h-10 max-h-full w-auto aspect-square overflow-hidden text-sm lg:@[19rem]:h-20 lg:@[19rem]:text-2xl';

/** US-14 · Mientras alguien presenta, los demás recuadros son pequeños y van en una fila debajo de la pantalla. */
const ANCHO_PRESENTACION = 'w-[calc(50%-0.5rem)] sm:w-[calc(33.333%-0.667rem)] lg:w-[calc(25%-0.75rem)]';

/**
 * US-14 · Recuadro principal mientras alguien presenta. En computador mide hasta 1110×600 (37:20) para leer lo
 * compartido sin hacer zoom; si la ventana es más angosta se reduce en proporción. El video no se deforma.
 */
const ANCHO_PRINCIPAL = 'w-full lg:mx-auto lg:max-w-[1110px]';
const PROPORCION_PRINCIPAL = 'lg:aspect-[37/20]';

/**
 * #60 · Quien presenta no ve su propia pantalla en grande: si comparte toda la pantalla, se vería la pantalla
 * dentro de la pantalla, repetida (efecto espejo). En su lugar ve este aviso con el botón para dejar de compartir;
 * los demás siguen viendo la pantalla compartida como el recuadro principal.
 */
function PanelPresentando({ onDejar }: { onDejar: () => void | Promise<void> }) {
  return (
    <div className={`flex min-h-56 flex-col items-center justify-center gap-3 rounded-card border border-primary-200 bg-primary-50 p-6 text-center ${ANCHO_PRINCIPAL} ${PROPORCION_PRINCIPAL}`}>
      <Icon name="screen" className="size-10 text-primary-700" />
      <p className="text-lg font-bold text-ink">Estás presentando tu pantalla</p>
      <p className="max-w-md text-muted">Los demás ven tu pantalla en lugar de tu cámara. Tu micrófono sigue como lo dejaste.</p>
      <Button variant="secondary" onClick={() => void onDejar()}>
        <Icon name="screenOff" />
        Dejar de compartir
      </Button>
    </div>
  );
}

/**
 * US-09 · Cuadrícula de la llamada: se reorganiza según cuántas personas hay (cuadricula.ts), sin
 * deformar el video, en computador y celular. Cada recuadro muestra el nombre, si la cámara o el
 * micrófono están apagados y, sin cámara, el avatar. Con una sola persona invita a compartir el ID.
 * US-14 · Si alguien comparte su pantalla, esa pantalla es el recuadro principal (ancho completo) y los
 * demás pasan a una fila de recuadros pequeños.
 */
export function CuadriculaVideo({ llamada, yo, sala, miAvatar, notificarCopia }: CuadriculaVideoProps) {
  const { medios, participantes, reintentarPeer, hablando, presentando, presentador } = llamada;
  const total = participantes.length + 1;

  const recuadroPropio = (className: string, nombreDebajo = false) => (
    <RecuadroVideo
      esPropio
      username={yo.username}
      stream={medios.stream}
      camara={medios.camara || !!presentando}
      microfono={medios.microfono}
      hablando={hablando.has('yo')}
      presentando={!!presentando}
      sinVideo={miAvatar}
      textoSinVideo={medios.stream ? 'Cámara apagada' : llamada.dentro ? 'Solo con el chat' : 'Encendiendo tu cámara…'}
      nombreDebajo={nombreDebajo}
      className={className}
    />
  );
  const recuadroDe = (p: ParticipanteVideo, className: string, nombreDebajo = false, claseVideo = '') => (
    <RecuadroVideo
      key={p.peerId}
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
      nombreDebajo={nombreDebajo}
      claseVideo={claseVideo}
      className={className}
    />
  );

  // Alguien presenta: su pantalla va arriba, grande, y los demás debajo, pequeños. Si soy yo, en vez de mi propia
  // pantalla repetida veo el aviso «Estás presentando tu pantalla» (#60).
  const principal = presentando ? <PanelPresentando onDejar={llamada.dejarDeCompartir} /> : presentador ? recuadroDe(presentador, ANCHO_PRINCIPAL, true, PROPORCION_PRINCIPAL) : null;
  if (principal) {
    const otros = participantes.filter((p) => presentando || p.peerId !== presentador?.peerId);
    return (
      <div className="mt-4 space-y-4">
        {principal}
        {(!presentando || otros.length > 0) && (
          <div className="flex flex-wrap items-stretch justify-center gap-4">
            {!presentando && recuadroPropio(ANCHO_PRESENTACION, true)}
            {otros.map((p) => recuadroDe(p, ANCHO_PRESENTACION, true))}
          </div>
        )}
      </div>
    );
  }

  const ancho = anchoRecuadro(total);
  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
      {recuadroPropio(ancho)}
      {participantes.map((p) => recuadroDe(p, ancho))}
      {total === 1 && <SoloTu sala={sala} notificarCopia={notificarCopia} />}
    </div>
  );
}

/** Estado vacío (D-04): todavía no entró nadie más a la llamada. */
function SoloTu({ sala, notificarCopia }: { sala: { id: string; nombre: string }; notificarCopia?: (id: string | null) => void }) {
  const [copia, setCopia] = useState<'ok' | 'error'>();

  // Con `notificarCopia` el éxito sale en el mismo aviso «ID copiado» de la sala (#40).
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
      <p className="mt-2 text-muted">Comparte el ID para que tu grupo entre. Cuando alguien entre, lo vas a ver aquí.</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="text-ink select-all">{sala.id}</code>
        <Button variant="secondary" size="sm" onClick={() => void copiarId()} aria-label={`Copiar ID de ${sala.nombre} para invitar a tu grupo`}>
          <Icon name="copy" />
          Copiar ID
        </Button>
      </div>
      <p role="status" aria-atomic="true" className="mt-2 text-sm font-bold">
        {copia === 'ok' && <span className="text-success-700">ID copiado. Compártelo con tu grupo.</span>}
        {copia === 'error' && <span className="text-danger-700">No pudimos copiar el ID. Selecciónalo y cópialo manualmente.</span>}
      </p>
    </div>
  );
}
