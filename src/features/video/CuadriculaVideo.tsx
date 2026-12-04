import { useState, type ReactNode } from 'react';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { Avatar } from '../auth/Avatar';
import { anchoRecuadro } from './cuadricula';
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

/**
 * US-09 · Cuadrícula de la llamada: se reorganiza según cuántas personas hay (cuadricula.ts), sin
 * deformar el video, en computador y celular. Cada recuadro muestra el nombre, si la cámara o el
 * micrófono están apagados y, sin cámara, el avatar. Con una sola persona invita a compartir el ID.
 */
export function CuadriculaVideo({ llamada, yo, sala, miAvatar, notificarCopia }: CuadriculaVideoProps) {
  const { medios, participantes, reintentarPeer, hablando } = llamada;
  const total = participantes.length + 1;
  const ancho = anchoRecuadro(total);

  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
      <RecuadroVideo
        esPropio
        username={yo.username}
        stream={medios.stream}
        camara={medios.camara}
        microfono={medios.microfono}
        hablando={hablando.has('yo')}
        sinVideo={miAvatar}
        textoSinVideo={medios.stream ? 'Cámara apagada' : llamada.dentro ? 'Solo con el chat' : 'Encendiendo tu cámara…'}
        className={ancho}
      />
      {participantes.map((p) => (
        <RecuadroVideo
          key={p.peerId}
          username={p.username}
          stream={p.stream}
          camara={p.camara}
          microfono={p.microfono}
          hablando={hablando.has(p.peerId)}
          estado={p.estado}
          sinVideo={<Avatar id={p.avatar} iniciales={iniciales(p.username)} className={AVATAR_RECUADRO} />}
          textoSinVideo="Cámara apagada"
          onReintentar={() => reintentarPeer(p.peerId)}
          className={ancho}
        />
      ))}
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
