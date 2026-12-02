/**
 * US-09 · Cómo se reparte la cuadrícula según cuántas personas hay en la llamada (prototipo D-04 a D-10).
 * Los recuadros siempre son 16:9 y el video se muestra completo, así que nunca se deforma; la última
 * fila incompleta queda centrada.
 *
 *  Personas | Celular | Computador
 *  1        | 1       | 1 (al lado, «Solo estás tú en la sala»)
 *  2        | 1       | 2
 *  3–4      | 2       | 2
 *  5–9      | 2       | 3
 *  10+      | 2       | 4
 */
export function columnas(total: number): { celular: number; computador: number } {
  if (total <= 1) return { celular: 1, computador: 1 };
  if (total === 2) return { celular: 1, computador: 2 };
  if (total <= 4) return { celular: 2, computador: 2 };
  if (total <= 9) return { celular: 2, computador: 3 };
  return { celular: 2, computador: 4 };
}

// Clases completas (Tailwind solo genera las que aparecen escritas). Separación: gap-4 (1 rem).
const ANCHO_CELULAR: Record<number, string> = {
  1: 'w-full',
  2: 'w-[calc(50%-0.5rem)]',
};
const ANCHO_COMPUTADOR: Record<number, string> = {
  1: 'sm:w-full lg:w-[calc(58%-0.5rem)]',
  2: 'sm:w-[calc(50%-0.5rem)]',
  3: 'sm:w-[calc(50%-0.5rem)] lg:w-[calc(33.333%-0.667rem)]',
  4: 'sm:w-[calc(33.333%-0.667rem)] lg:w-[calc(25%-0.75rem)]',
};

/** Clases de ancho de cada recuadro para ese número de personas. */
export function anchoRecuadro(total: number): string {
  const { celular, computador } = columnas(total);
  return `${ANCHO_CELULAR[celular]} ${ANCHO_COMPUTADOR[computador]}`;
}
