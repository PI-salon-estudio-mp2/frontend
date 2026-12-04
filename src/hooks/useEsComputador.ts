import { useSyncExternalStore } from 'react';

/** Mismo corte que `lg:` de Tailwind: desde 1024 px la sala va en dos columnas. */
const CONSULTA = '(min-width: 1024px)';

function consulta() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(CONSULTA) : null;
}

function suscribir(avisar: () => void) {
  const mq = consulta();
  mq?.addEventListener('change', avisar);
  return () => mq?.removeEventListener('change', avisar);
}

/**
 * true en pantallas de computador (≥ 1024 px). Sin `matchMedia` (pruebas con jsdom) se toma como
 * computador: todo a la vista, sin pestañas.
 */
export function useEsComputador() {
  return useSyncExternalStore(suscribir, () => consulta()?.matches ?? true, () => true);
}
