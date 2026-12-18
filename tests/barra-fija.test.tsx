import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAltoBarraFija } from '../src/hooks/useAltoBarraFija';

/** Issue UX · La barra fija de la sala no debe tapar el video ni el campo del chat en celular. */

let altoReal = 0;
let posicion = 'fixed';
let avisarCambio: (() => void) | undefined;

function Prueba({ conBarra = true }: { conBarra?: boolean }) {
  const [alto, referencia] = useAltoBarraFija();
  return (
    <div>
      <output data-testid="alto">{alto}</output>
      {conBarra && <div ref={referencia}>barra</div>}
    </div>
  );
}

beforeEach(() => {
  altoReal = 120;
  posicion = 'fixed';
  avisarCambio = undefined;
  vi.spyOn(window, 'getComputedStyle').mockImplementation(() => ({ position: posicion }) as CSSStyleDeclaration);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ height: altoReal }) as DOMRect,
  );
  vi.stubGlobal('ResizeObserver', class {
    constructor(alCambiar: () => void) { avisarCambio = alCambiar; }
    observe() {}
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const alto = () => screen.getByTestId('alto').textContent;

it('mide el alto real de la barra fija', () => {
  render(<Prueba />);
  expect(alto()).toBe('120');
});

it('se actualiza si la barra crece (botones en dos filas o un aviso debajo)', () => {
  render(<Prueba />);
  altoReal = 176.4;
  act(() => avisarCambio?.());
  expect(alto()).toBe('177'); // se redondea hacia arriba: nunca queda un píxel tapado
});

it('no reserva espacio si la barra va en el flujo de la página (celular horizontal)', () => {
  posicion = 'static';
  render(<Prueba />);
  expect(alto()).toBe('0');
});

it('al girar el celular recalcula aunque la barra no cambie de alto', () => {
  render(<Prueba />);
  posicion = 'static';
  act(() => { window.dispatchEvent(new Event('resize')); });
  expect(alto()).toBe('0');
});

it('vuelve a 0 cuando la barra desaparece', () => {
  const { rerender } = render(<Prueba />);
  expect(alto()).toBe('120');
  rerender(<Prueba conBarra={false} />);
  expect(alto()).toBe('0');
});
