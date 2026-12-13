import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { useEsComputador } from '../../hooks/useEsComputador';
import { DISENOS, disenosDisponibles, disenoVigente, elegirDiseno, useDiseno, type Diseno } from './diseno';

/** Miniatura de cómo se ve cada diseño: [x, y, ancho, alto] de cada recuadro. */
const MINIATURAS: Record<Diseno, number[][]> = {
  auto: [[2, 2, 9, 7], [13, 2, 9, 7], [2, 11, 20, 7]],
  mosaico: [[2, 2, 9, 7], [13, 2, 9, 7], [2, 11, 9, 7], [13, 11, 9, 7]],
  destacado: [[2, 2, 20, 16]],
  lateral: [[2, 2, 13, 16], [17, 2, 5, 4], [17, 8, 5, 4], [17, 14, 5, 4]],
};

function Miniatura({ diseno }: { diseno: Diseno }) {
  return (
    <svg viewBox="0 0 24 20" aria-hidden="true" focusable="false" className="h-7 w-9 shrink-0 text-primary-700">
      {MINIATURAS[diseno].map(([x, y, width, height]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={width} height={height} rx="1" fill="currentColor" />
      ))}
    </svg>
  );
}

/** Botón «Cambiar diseño» con su menú. Se abre con Enter, se recorre con las flechas y se cierra con Esc. */
export function MenuDiseno() {
  const esComputador = useEsComputador();
  const activo = disenoVigente(useDiseno(), esComputador);
  const [abierto, setAbierto] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  const idMenu = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLSpanElement>(null);
  const opciones = () => [...(raiz.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];

  function cerrar(devolverFoco = true) {
    setAbierto(false);
    if (devolverFoco) boton.current?.querySelector('button')?.focus();
  }

  useEffect(() => {
    if (!abierto) return;
    opciones().find((o) => o.getAttribute('aria-checked') === 'true')?.focus();
    const fuera = (e: PointerEvent) => { if (!raiz.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  function alTeclear(e: KeyboardEvent) {
    if (!abierto) return;
    if (e.key === 'Escape') { e.preventDefault(); cerrar(); return; }
    if (e.key === 'Tab') { setAbierto(false); return; }
    const lista = opciones();
    const i = lista.indexOf(document.activeElement as HTMLButtonElement);
    const destino = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? -1 : null;
    if (destino === null) return;
    e.preventDefault();
    lista.at(destino % lista.length)?.focus();
  }

  return (
    <div ref={raiz} className="sm:relative" onKeyDown={alTeclear}>
      <span ref={boton} className="contents">
        <Button
          variant="secondary"
          aria-haspopup="menu"
          aria-expanded={abierto}
          aria-controls={abierto ? idMenu : undefined}
          title="Cambiar diseño"
          onClick={() => setAbierto((v) => !v)}
        >
          <Icon name="layout" />
          <span className="sr-only sm:not-sr-only">Cambiar diseño</span>
        </Button>
      </span>
      {abierto && (
        <div id={idMenu} role="menu" aria-label="Diseño de la sala" className="absolute inset-x-4 bottom-full z-40 mb-2 sm:inset-x-auto sm:right-0 sm:w-72 rounded-2xl border border-line bg-surface p-2 text-left shadow-lg">
          {disenosDisponibles(esComputador).map(({ id, texto, detalle }) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={id === activo}
              tabIndex={-1}
              onClick={() => {
                elegirDiseno(id);
                setAnuncio(`Diseño: ${DISENOS.find((d) => d.id === id)!.texto}`);
                cerrar();
              }}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-primary-50 ${id === activo ? 'bg-primary-50 ring-1 ring-primary-300 ring-inset' : ''}`}
            >
              <Miniatura diseno={id} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-ink">{texto}</span>
                <span className="block text-sm text-muted">{detalle}</span>
              </span>
              {id === activo && <Icon name="check" className="size-5 shrink-0 text-primary-700" />}
            </button>
          ))}
        </div>
      )}
      {/* Sin role="status": la barra ya tiene la región de estado del micrófono y la cámara. */}
      <p aria-live="polite" className="sr-only">{anuncio}</p>
    </div>
  );
}
