import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decidirEntrada, guardarEleccion, leerEleccion, permisosConcedidos } from '../src/features/video/entradaDirecta';

const sinPermiso = async () => false;
const conPermiso = async () => true;

describe('entrar directo al video', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('la primera vez, o sin permiso, muestra «Antes de entrar al video»', async () => {
    expect(await decidirEntrada('ana', sinPermiso)).toBe('previa');
  });

  it('con el permiso ya dado entra directo con cámara y micrófono', async () => {
    expect(await decidirEntrada('ana', conPermiso)).toBe('medios');
  });

  it('respeta si la última vez entró solo con el chat, aunque tenga permiso', async () => {
    guardarEleccion('ana', 'chat');
    expect(await decidirEntrada('ana', conPermiso)).toBe('chat');
    expect(await decidirEntrada('luis', conPermiso)).toBe('medios'); // la elección es de cada cuenta
    guardarEleccion('ana', 'medios');
    expect(leerEleccion('ana')).toBe('medios');
  });

  it('pide los dos permisos y no falla si el navegador no conoce «camera»', async () => {
    const consultar = vi.fn(async ({ name }: { name: string }) => ({ state: name === 'camera' ? 'granted' : 'prompt' }));
    vi.stubGlobal('navigator', { permissions: { query: consultar } });
    expect(await permisosConcedidos()).toBe(false);
    expect(consultar).toHaveBeenCalledTimes(2);

    vi.stubGlobal('navigator', { permissions: { query: async () => ({ state: 'granted' }) } });
    expect(await permisosConcedidos()).toBe(true);

    vi.stubGlobal('navigator', { permissions: { query: async () => { throw new TypeError('camera no soportado'); } } });
    expect(await permisosConcedidos()).toBe(false);

    vi.stubGlobal('navigator', {});
    expect(await permisosConcedidos()).toBe(false);
  });
});
