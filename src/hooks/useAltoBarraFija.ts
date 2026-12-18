import { useEffect, useState } from 'react';

/**
 * Alto real (en px) de una barra fija al borde inferior de la pantalla, para dejar ese espacio libre
 * debajo del contenido y que la barra no tape el video ni el campo del chat.
 *
 * Se mide en vez de suponer un alto fijo: en pantallas angostas los botones pasan a dos filas y la barra
 * puede mostrar avisos, así que su alto cambia. Si la barra no está fija (celular horizontal, donde va en el
 * flujo de la página) no tapa nada y el alto es 0.
 *
 * Uso: `const [alto, referencia] = useAltoBarraFija();` y `ref={referencia}` en la barra.
 */
export function useAltoBarraFija(): [number, (barra: HTMLElement | null) => void] {
  const [barra, setBarra] = useState<HTMLElement | null>(null);
  const [alto, setAlto] = useState(0);

  useEffect(() => {
    if (!barra) {
      setAlto(0);
      return;
    }
    const medir = () => {
      const fija = getComputedStyle(barra).position === 'fixed';
      setAlto(fija ? Math.ceil(barra.getBoundingClientRect().height) : 0);
    };
    medir();
    const observador = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(medir);
    observador?.observe(barra);
    // Girar el celular puede dejar la barra fija o en el flujo sin cambiar su alto.
    window.addEventListener('resize', medir);
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, [barra]);

  return [alto, setBarra];
}
