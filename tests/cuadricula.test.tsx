import { describe, expect, it } from 'vitest';
import { anchoRecuadro, columnas } from '../src/features/video/cuadricula';
import type { ParticipanteVideo } from '../src/features/video/gestorLlamada';
import { avisosEntreListas } from '../src/features/video/useAvisosLlamada';

const p = (peerId: string, username = peerId): ParticipanteVideo => ({
  peerId, uid: `uid-${peerId}`, username, avatar: 'azul', camara: true, microfono: true, estado: 'conectado', stream: null, presentando: false,
});

describe('Cuadrícula de participantes (US-09)', () => {
  it('se reorganiza según el número de personas, en celular y computador', () => {
    expect(columnas(1)).toEqual({ celular: 1, computador: 1 });
    expect(columnas(2)).toEqual({ celular: 1, computador: 2 });
    expect(columnas(3)).toEqual({ celular: 2, computador: 2 });
    expect(columnas(4)).toEqual({ celular: 2, computador: 2 });
    expect(columnas(6)).toEqual({ celular: 2, computador: 3 });
    expect(columnas(12)).toEqual({ celular: 2, computador: 4 });
  });

  it('cada número de personas tiene clases de ancho escritas completas', () => {
    for (const total of [1, 2, 3, 4, 5, 6, 9, 10, 16]) {
      const clases = anchoRecuadro(total);
      expect(/^w-/.test(clases) && clases.includes('sm:w-')).toBe(true);
    }
    expect(anchoRecuadro(2)).toBe('w-full sm:w-[calc(50%-0.5rem)]');
    expect(anchoRecuadro(4)).toBe('w-[calc(50%-0.5rem)] sm:w-[calc(50%-0.5rem)]');
  });
});

describe('Entradas y salidas de la llamada (US-09)', () => {
  it('avisa quién entró y quién salió', () => {
    expect(avisosEntreListas([p('A', 'luis')], [p('A', 'luis'), p('B', 'sofi')])).toEqual([
      { titulo: '@sofi entró a la sala', mensaje: 'Ya aparece en la cuadrícula de video.' },
    ]);
    expect(avisosEntreListas([p('A', 'luis'), p('B', 'sofi')], [p('A', 'luis')])).toEqual([
      { titulo: '@sofi salió de la sala', mensaje: 'Su recuadro ya no está en la cuadrícula.' },
    ]);
  });

  it('no avisa cuando solo cambia el estado de alguien', () => {
    const conectando = { ...p('A'), estado: 'conectando' as const };
    expect(avisosEntreListas([conectando], [p('A')])).toEqual([]);
  });
});


describe('Avisos de presentación (US-14)', () => {
  it('avisa quién empieza a presentar y quién deja de hacerlo', () => {
    const presentando = { ...p('A', 'luis'), presentando: true };
    expect(avisosEntreListas([p('A', 'luis')], [presentando])).toEqual([
      { titulo: '@luis está presentando su pantalla', mensaje: 'Su pantalla ocupa el recuadro principal.' },
    ]);
    expect(avisosEntreListas([presentando], [p('A', 'luis')])).toEqual([
      { titulo: '@luis dejó de presentar', mensaje: 'Todos vuelven a verse en la cuadrícula.' },
    ]);
  });

  it('no repite el aviso si nada cambió', () => {
    const presentando = { ...p('A', 'luis'), presentando: true };
    expect(avisosEntreListas([presentando], [presentando])).toEqual([]);
  });
});