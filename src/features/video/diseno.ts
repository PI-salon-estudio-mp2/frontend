/**
 * «Cambiar diseño» de la sala: qué diseños hay, cuál quedó elegido (se recuerda en este navegador) y a
 * quién se muestra grande en «Destacado» y «Barra lateral».
 */
import { useSyncExternalStore } from 'react';

export type Diseno = 'auto' | 'mosaico' | 'destacado' | 'lateral';

export const DISENOS: { id: Diseno; texto: string; detalle: string }[] = [
  { id: 'auto', texto: 'Automático', detalle: 'La sala elige según lo que pasa' },
  { id: 'mosaico', texto: 'Mosaico', detalle: 'Todos del mismo tamaño' },
  { id: 'destacado', texto: 'Destacado', detalle: 'Quien habla o presenta, y tú' },
  { id: 'lateral', texto: 'Barra lateral', detalle: 'Uno grande y los demás al lado' },
];

/** En celular solo hay «Automático» y «Mosaico». */
export const disenosDisponibles = (esComputador: boolean) =>
  DISENOS.filter((d) => esComputador || d.id === 'auto' || d.id === 'mosaico');

/** El diseño elegido, si existe en este dispositivo; si no, «Automático». */
export const disenoVigente = (elegido: Diseno, esComputador: boolean): Diseno =>
  disenosDisponibles(esComputador).some((d) => d.id === elegido) ? elegido : 'auto';

/** `presentacion`: lo compartido grande y las cámaras al lado (solo lo usa «Automático»). */
export type DisenoAplicado = Exclude<Diseno, 'auto'> | 'presentacion';

/** Lo que se dibuja: «Automático» es Mosaico y pasa a `presentacion` mientras alguien presenta. */
export function disenoAplicado(elegido: Diseno, esComputador: boolean, hayPresentacion: boolean, total: number): DisenoAplicado {
  if (total <= 1 && !hayPresentacion) return 'mosaico';
  const vigente = disenoVigente(elegido, esComputador);
  if (vigente !== 'auto') return vigente;
  return hayPresentacion ? 'presentacion' : 'mosaico';
}

const CLAVE = 'diseno-sala';
const oyentes = new Set<() => void>();
/** Copia en memoria por si el navegador no deja guardar (modo privado estricto). */
let enMemoria: Diseno = 'auto';

function leer(): Diseno {
  try {
    const guardado = localStorage.getItem(CLAVE);
    return DISENOS.find((d) => d.id === guardado)?.id ?? 'auto';
  } catch {
    return enMemoria;
  }
}

export function elegirDiseno(diseno: Diseno) {
  enMemoria = diseno;
  try {
    localStorage.setItem(CLAVE, diseno);
  } catch {
    // Sin almacenamiento: vale mientras dure la visita.
  }
  oyentes.forEach((avisar) => avisar());
}

export function useDiseno(): Diseno {
  return useSyncExternalStore(
    (avisar) => {
      oyentes.add(avisar);
      return () => { oyentes.delete(avisar); };
    },
    leer,
    () => 'auto',
  );
}
