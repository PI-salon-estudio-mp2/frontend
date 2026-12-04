/**
 * Cómo entra al video quien vuelve a una sala, sin el paso «Antes de entrar al video» cuando ya no
 * hace falta:
 * - Si la última vez eligió «solo con el chat», se respeta: entra solo con el chat.
 * - Si el navegador ya le dio permiso de cámara y micrófono, entra directo con los dos encendidos.
 * - Si no (primera vez, o permiso sin dar), sale la pantalla previa: explica para qué se usa la
 *   cámara antes del aviso del navegador (Decisión 1 de la bitácora).
 */
export type Eleccion = 'medios' | 'chat';
export type Entrada = 'previa' | 'medios' | 'chat';

const clave = (uid: string) => `salon-estudio:video:eleccion:${uid}`;

export function leerEleccion(uid: string): Eleccion | null {
  try {
    const valor = globalThis.localStorage?.getItem(clave(uid));
    return valor === 'medios' || valor === 'chat' ? valor : null;
  } catch {
    return null;
  }
}

export function guardarEleccion(uid: string, eleccion: Eleccion) {
  if (!uid) return;
  try {
    globalThis.localStorage?.setItem(clave(uid), eleccion);
  } catch {
    // Modo privado o almacenamiento lleno: la próxima vez sale la pantalla previa, nada más.
  }
}

/** true solo si el navegador ya dio permiso de cámara y de micrófono (no muestra ningún aviso). */
export async function permisosConcedidos(): Promise<boolean> {
  const permisos = globalThis.navigator?.permissions;
  if (!permisos?.query) return false;
  try {
    const [camara, microfono] = await Promise.all(
      (['camera', 'microphone'] as const).map((name) => permisos.query({ name: name as PermissionName })),
    );
    return camara.state === 'granted' && microfono.state === 'granted';
  } catch {
    // Firefox y Safari antiguos no conocen «camera» en la API de permisos: se pregunta como siempre.
    return false;
  }
}

export async function decidirEntrada(uid: string, consultarPermisos = permisosConcedidos): Promise<Entrada> {
  if (leerEleccion(uid) === 'chat') return 'chat';
  return (await consultarPermisos()) ? 'medios' : 'previa';
}
