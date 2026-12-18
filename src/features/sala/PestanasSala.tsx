import { useRef, type KeyboardEvent } from 'react';
import type { Mensaje } from '../tiempo-real/contrato';

export type Pestana = 'video' | 'chat' | 'participantes';

export const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'video', texto: 'Video' },
  { id: 'chat', texto: 'Chat' },
  { id: 'participantes', texto: 'Participantes' },
];

export const idPestana = (base: string, p: Pestana) => `${base}-pestana-${p}`;
export const idPanel = (base: string, p: Pestana) => `${base}-panel-${p}`;

/** Pestaña a la que lleva una tecla (flechas, Inicio y Fin); null si la tecla no cambia de pestaña. */
export function pestanaConTecla(actual: Pestana, tecla: string): Pestana | null {
  const i = PESTANAS.findIndex((p) => p.id === actual);
  const n = PESTANAS.length;
  if (tecla === 'ArrowRight') return PESTANAS[(i + 1) % n].id;
  if (tecla === 'ArrowLeft') return PESTANAS[(i - 1 + n) % n].id;
  if (tecla === 'Home') return PESTANAS[0].id;
  if (tecla === 'End') return PESTANAS[n - 1].id;
  return null;
}

/**
 * Mensajes de los demás que llegaron después de `vistoHasta` (id del último mensaje que se vio en
 * el chat). Los propios no cuentan; null = no había ninguno al dejar el chat.
 */
export function contarNoLeidos(mensajes: Mensaje[], vistoHasta: string | null, miUid: string) {
  const desde = vistoHasta === null ? 0 : mensajes.findIndex((m) => m.id === vistoHasta) + 1;
  return mensajes.slice(desde).filter((m) => m.autorUid !== miUid).length;
}

interface PestanasSalaProps {
  base: string;
  actual: Pestana;
  onCambiar: (p: Pestana) => void;
  noLeidos: number;
  /** Cuántas personas hay conectadas: se ve en la pestaña «Participantes (3)» para que la lista se encuentre. */
  totalParticipantes?: number;
}

/**
 * Celular · Pestañas Video · Chat · Participantes debajo del título. Se manejan con Tab (entra a la
 * pestaña activa) y con las flechas, Inicio y Fin. «Chat (2)» avisa los mensajes que llegaron
 * mientras se veía otra pestaña.
 */
export function PestanasSala({ base, actual, onCambiar, noLeidos, totalParticipantes }: PestanasSalaProps) {
  const botones = useRef(new Map<Pestana, HTMLButtonElement>());

  function alTeclear(e: KeyboardEvent<HTMLButtonElement>) {
    const siguiente = pestanaConTecla(actual, e.key);
    if (!siguiente) return;
    e.preventDefault();
    onCambiar(siguiente);
    botones.current.get(siguiente)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label="Secciones de la sala"
      className="sticky top-[7.5rem] z-10 corto:static -mx-4 mb-4 flex border-b border-line bg-canvas/95 px-4 backdrop-blur sm:-mx-6 sm:px-6"
    >
      {PESTANAS.map(({ id, texto }) => {
        const activa = id === actual;
        return (
          <button
            key={id}
            ref={(el) => { if (el) botones.current.set(id, el); else botones.current.delete(id); }}
            type="button"
            role="tab"
            id={idPestana(base, id)}
            aria-selected={activa}
            aria-controls={idPanel(base, id)}
            tabIndex={activa ? 0 : -1}
            onClick={() => onCambiar(id)}
            onKeyDown={alTeclear}
            className={`-mb-px flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-1.5 border-b-[3px] px-2 font-bold ${
              activa ? 'border-primary-600 text-primary-700' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {texto}
            {id === 'participantes' && totalParticipantes !== undefined && totalParticipantes > 0 && ` (${totalParticipantes})`}
            {id === 'chat' && noLeidos > 0 && !activa && (
              <>
                <span aria-hidden="true" className="text-primary-700">({noLeidos})</span>
                <span className="sr-only">, {noLeidos === 1 ? '1 mensaje nuevo' : `${noLeidos} mensajes nuevos`}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
