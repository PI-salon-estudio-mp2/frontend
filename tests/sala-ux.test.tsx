import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Participantes } from '../src/features/sala/Participantes';
import { contarNoLeidos, PestanasSala, pestanaConTecla } from '../src/features/sala/PestanasSala';
import type { Mensaje } from '../src/features/tiempo-real/contrato';
import { elegirDiseno } from '../src/features/video/diseno';
import { RecuadroVideo } from '../src/features/video/RecuadroVideo';
import { ControlesLlamada, SalaVideo, type Llamada } from '../src/features/video/SalaVideo';

// jsdom no reproduce video: play() se simula para poder montar la sala completa con un stream.
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Stream falso (sin pistas): solo para que los recuadros de video puedan montarse en jsdom. */
const streamFalso = { getVideoTracks: () => [], getAudioTracks: () => [], getTracks: () => [] } as unknown as MediaStream;

/** Llamada falsa: solo lo que usan los componentes de la sala. */
function llamadaDePrueba(cambios: Partial<Llamada> = {}): Llamada {
  return {
    fase: { fase: 'en-llamada' },
    entradaDirecta: false,
    dentro: true,
    medios: { stream: streamFalso, camara: true, microfono: true, tieneCamara: true, tieneMicrofono: true },
    participantes: [],
    hablando: new Set<string>(),
    activarMedios: vi.fn(),
    soloChat: vi.fn(),
    cancelar: vi.fn(),
    alternarMicrofono: vi.fn(),
    alternarCamara: vi.fn(),
    reintentarPeer: vi.fn(),
    reintentarLlamada: vi.fn(),
    presentando: false,
    soportaCompartir: true,
    compartirPantalla: vi.fn(),
    dejarDeCompartir: vi.fn(),
    ...cambios,
  } as Llamada;
}

describe('botones de micrófono y cámara', () => {
  it('apagado = botón oscuro; encendido = blanco con borde azul', () => {
    const llamada = llamadaDePrueba({
      medios: { stream: {} as MediaStream, camara: true, microfono: false, tieneCamara: true, tieneMicrofono: true },
    });
    render(<ControlesLlamada llamada={llamada} />);
    const micro = screen.getByRole('button', { name: 'Activar micrófono' });
    const camara = screen.getByRole('button', { name: 'Apagar cámara' });
    expect(micro.className).toContain('bg-ink');
    expect(micro.className).toContain('text-white');
    expect(micro.className).not.toContain('danger'); // el rojo es solo para errores
    expect(camara.className).toContain('bg-surface');
    expect(screen.getByRole('status').textContent).toBe('Micrófono silenciado. Cámara encendida.');
    fireEvent.click(micro);
    expect(llamada.alternarMicrofono).toHaveBeenCalled();
  });
});

describe('un solo botón principal en la sala', () => {
  it('solo con el chat, «Activar cámara y micrófono» es secundario', () => {
    const llamada = llamadaDePrueba({
      medios: { stream: null, camara: false, microfono: false, tieneCamara: false, tieneMicrofono: false },
    });
    render(<SalaVideo llamada={llamada} yo={{ username: 'ana', avatar: 'verde' }} sala={{ id: 'AZA-04K', nombre: 'Álgebra' }} />);
    expect(screen.getByText('Estás en la sala solo con el chat')).toBeTruthy();
    const activar = screen.getByRole('button', { name: 'Activar cámara y micrófono' });
    expect(activar.className).not.toContain('bg-primary-600');
    expect(activar.className).toContain('ring-primary-300');
  });
});

describe('nombres en Participantes', () => {
  it('no se parten: van en una línea con «…» y el nombre completo en title', () => {
    const largo = 'andres_fe_s3_con_un_nombre_muy_largo';
    render(<Participantes miUid="a" anfitrionUid="a" presentes={[{ uid: 'a', username: largo, avatar: 'verde' }]} />);
    const nombre = screen.getByTitle(`@${largo}`);
    expect(nombre.textContent).toBe(`@${largo}`); // el lector de pantalla lee el nombre completo
    expect(nombre.className).toContain('truncate');
    expect(nombre.className).not.toContain('wrap-anywhere');
    expect(screen.getByRole('listitem').textContent).toMatch(new RegExp(`@${largo} \\(tú\\) Anfitrión`));
  });
});

describe('quién está hablando', () => {
  it('marca el recuadro con borde azul claro y bocina, salvo si está silenciado', () => {
    const { rerender, container } = render(<RecuadroVideo username="luis" stream={null} camara={false} microfono hablando />);
    expect(screen.getByRole('group').getAttribute('aria-label')).toContain('hablando');
    expect(container.querySelector('.ring-primary-300')).toBeTruthy();
    rerender(<RecuadroVideo username="luis" stream={null} camara={false} microfono={false} hablando />);
    expect(screen.getByRole('group').getAttribute('aria-label')).not.toContain('hablando');
    expect(container.querySelector('.ring-primary-300')).toBeNull();
  });

  it('en Participantes muestra la bocina junto a quien habla', () => {
    render(
      <Participantes
        miUid="a"
        anfitrionUid="a"
        presentes={[{ uid: 'a', username: 'ana', avatar: 'verde' }, { uid: 'b', username: 'luis', avatar: 'azul' }]}
        medios={new Map([['a', { camara: true, microfono: true }], ['b', { camara: true, microfono: true }]])}
        hablando={new Set(['b'])}
      />,
    );
    const [ana, luis] = screen.getAllByRole('listitem');
    expect(luis.textContent).toContain('hablando');
    expect(ana.textContent).not.toContain('hablando');
  });
});

describe('recuadros pequeños en celular', () => {
  it('el nombre se lee completo (sin «…») y el texto de estado se oculta fuera de los recuadros grandes', () => {
    render(
      <RecuadroVideo esPropio username="thomas_herrera_par1" stream={null} camara={false} microfono={false} textoSinVideo="Solo con el chat" sinVideo={<span>TH</span>} />,
    );
    const nombre = screen.getByText('@thomas_herrera_par1 (tú)');
    expect(nombre.className).not.toContain('truncate');
    expect(nombre.className).toContain('wrap-anywhere');
    const estado = screen.getByText('Solo con el chat');
    expect(estado.className).toContain('hidden');
    expect(estado.className).toContain('lg:@[19rem]:block'); // computador: igual que antes
  });
});

describe('pestañas de la sala en celular', () => {
  const mensaje = (id: string, autorUid: string): Mensaje => ({
    id, salaId: 'AZA-04K', autorUid, autorUsername: autorUid, texto: 'Hola', creadoEn: '2026-12-03T20:00:00.000Z',
  });

  it('cuenta los mensajes de los demás que llegaron mientras no se veía el chat', () => {
    const mensajes = [mensaje('1', 'luis'), mensaje('2', 'ana'), mensaje('3', 'luis'), mensaje('4', 'luis')];
    expect(contarNoLeidos(mensajes, '2', 'ana')).toBe(2);
    expect(contarNoLeidos(mensajes, '4', 'ana')).toBe(0);
    expect(contarNoLeidos(mensajes, null, 'ana')).toBe(3);
    expect(contarNoLeidos([...mensajes, mensaje('5', 'ana')], '4', 'ana')).toBe(0); // los propios no cuentan
  });

  it('las flechas, Inicio y Fin cambian de pestaña (y dan la vuelta)', () => {
    expect(pestanaConTecla('video', 'ArrowRight')).toBe('chat');
    expect(pestanaConTecla('participantes', 'ArrowRight')).toBe('video');
    expect(pestanaConTecla('video', 'ArrowLeft')).toBe('participantes');
    expect(pestanaConTecla('chat', 'Home')).toBe('video');
    expect(pestanaConTecla('chat', 'End')).toBe('participantes');
    expect(pestanaConTecla('chat', 'Enter')).toBeNull();
  });

  it('es un tablist accesible y «Chat» avisa los mensajes nuevos', () => {
    const cambiar = vi.fn();
    render(<PestanasSala base="s" actual="video" onCambiar={cambiar} noLeidos={2} />);
    const lista = screen.getByRole('tablist', { name: 'Secciones de la sala' });
    const video = within(lista).getByRole('tab', { name: 'Video' });
    const chat = within(lista).getByRole('tab', { name: /^Chat/ });
    expect(video.getAttribute('aria-selected')).toBe('true');
    expect(video.tabIndex).toBe(0);
    expect(chat.tabIndex).toBe(-1);
    expect(chat.textContent).toContain('(2)');
    expect(chat.textContent).toContain('2 mensajes nuevos');
    fireEvent.keyDown(video, { key: 'ArrowRight' });
    expect(cambiar).toHaveBeenCalledWith('chat');
    fireEvent.click(within(lista).getByRole('tab', { name: 'Participantes' }));
    expect(cambiar).toHaveBeenCalledWith('participantes');
  });

  it('«Participantes» dice cuántas personas hay conectadas para que la lista se encuentre', () => {
    render(<PestanasSala base="s" actual="video" onCambiar={vi.fn()} noLeidos={0} totalParticipantes={3} />);
    expect(screen.getByRole('tab', { name: 'Participantes (3)' })).toBeTruthy();
  });
});


describe('estado tachado y avisos de dispositivo (US-13)', () => {
  it('cámara apagada y micrófono silenciado se ven con ícono tachado y también como texto', () => {
    const { container } = render(<RecuadroVideo username="luis" stream={null} camara={false} microfono={false} />);
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe('Video de @luis, cámara apagada, micrófono apagado');
    expect(container.querySelectorAll('p svg')).toHaveLength(2); // micrófono tachado y cámara tachada
  });

  it('con cámara y micrófono encendidos no hay íconos tachados', () => {
    const { container } = render(<RecuadroVideo username="luis" stream={null} camara microfono />);
    expect(container.querySelectorAll('p svg')).toHaveLength(0);
  });

  it('si el micrófono se desconecta, el aviso sale en la región de alertas', () => {
    const aviso = 'Tu micrófono dejó de funcionar. Revisa que esté conectado y pulsa «Activar micrófono».';
    render(<ControlesLlamada llamada={llamadaDePrueba({ avisoMicrofono: aviso })} />);
    expect(screen.getByRole('alert').textContent).toBe(aviso);
  });
});


describe('compartir pantalla (US-14)', () => {
  it('«Compartir pantalla» inicia la presentación', () => {
    const llamada = llamadaDePrueba();
    render(<ControlesLlamada llamada={llamada} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compartir pantalla' }));
    expect(llamada.compartirPantalla).toHaveBeenCalled();
  });

  it('sin soporte (o sin cámara) el botón queda deshabilitado y la explicación se lee debajo', () => {
    const razon = 'Tu navegador no permite compartir pantalla. Usa Chrome, Edge o Firefox en un computador.';
    const llamada = llamadaDePrueba({ sinPantalla: razon });
    render(<ControlesLlamada llamada={llamada} />);
    const boton = screen.getByRole('button', { name: 'Compartir pantalla' }) as HTMLButtonElement;
    expect(boton.disabled).toBe(true);
    expect(screen.getByText(razon).id).toBe(boton.getAttribute('aria-describedby'));
    fireEvent.click(boton);
    expect(llamada.compartirPantalla).not.toHaveBeenCalled();
  });

  it('mientras presenta: «Dejar de compartir», la cámara no se usa y el lector lo anuncia', () => {
    const llamada = llamadaDePrueba({
      presentando: true,
      medios: { stream: {} as MediaStream, camara: false, microfono: true, tieneCamara: true, tieneMicrofono: true },
    });
    render(<ControlesLlamada llamada={llamada} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de compartir' }));
    expect(llamada.dejarDeCompartir).toHaveBeenCalled();
    // #64 · Deshabilitado y describe el estado, no una acción imposible.
    expect((screen.getByRole('button', { name: 'Cámara en pausa' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Encender cámara' })).toBeNull();
    expect(screen.getByText('Mientras compartes tu pantalla, tu cámara no se usa.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Micrófono activado. Cámara apagada. Estás presentando tu pantalla.');
  });

  it('el aviso de que no se pudo compartir sale en la región de alertas', () => {
    render(<ControlesLlamada llamada={llamadaDePrueba({ avisoPantalla: 'No pudimos compartir tu pantalla. Vuelve a intentarlo.' })} />);
    expect(screen.getByRole('alert').textContent).toBe('No pudimos compartir tu pantalla. Vuelve a intentarlo.');
  });

  it('el recuadro de quien presenta lo dice con texto y con ícono, y su pantalla no se refleja como espejo', () => {
    const { container } = render(<RecuadroVideo esPropio username="ana" stream={null} camara microfono presentando />);
    expect(screen.getByRole('group').getAttribute('aria-label')).toBe('Video de @ana (tú), presentando su pantalla');
    expect(container.querySelectorAll('p svg')).toHaveLength(1);
    expect(container.querySelector('video')?.className).not.toContain('-scale-x-100');
  });

  it('la cámara propia sí se refleja como espejo cuando no presenta', () => {
    const { container } = render(<RecuadroVideo esPropio username="ana" stream={null} camara microfono />);
    expect(container.querySelector('video')?.className).toContain('-scale-x-100');
  });
});


describe('celular en horizontal (pantalla baja)', () => {
  it('las pestañas dejan de ser fijas (corto:static) para no tapar el video', () => {
    render(<PestanasSala base="s" actual="video" onCambiar={vi.fn()} noLeidos={0} />);
    expect(screen.getByRole('tablist', { name: 'Secciones de la sala' }).className).toContain('corto:static');
  });
});

describe('controles de la llamada: nombre al pasar el mouse (#59)', () => {
  it('micrófono, cámara y compartir pantalla llevan title, y cambian con el estado', () => {
    const { unmount } = render(<ControlesLlamada llamada={llamadaDePrueba()} />);
    expect(screen.getByRole('button', { name: 'Silenciar' }).getAttribute('title')).toBe('Silenciar micrófono');
    expect(screen.getByRole('button', { name: 'Apagar cámara' }).getAttribute('title')).toBe('Apagar cámara');
    expect(screen.getByRole('button', { name: 'Compartir pantalla' }).getAttribute('title')).toBe('Compartir tu pantalla con la sala');
    unmount();

    render(<ControlesLlamada llamada={llamadaDePrueba({
      presentando: true,
      medios: { stream: {} as MediaStream, camara: false, microfono: false, tieneCamara: true, tieneMicrofono: true },
    })} />);
    expect(screen.getByRole('button', { name: 'Activar micrófono' }).getAttribute('title')).toBe('Activar micrófono');
    expect(screen.getByRole('button', { name: 'Cámara en pausa' }).getAttribute('title')).toBe('Mientras presentas, tu cámara no se usa');
    expect(screen.getByRole('button', { name: 'Dejar de compartir' }).getAttribute('title')).toBe('Dejar de compartir y volver a tu cámara');
  });
});

describe('navegador sin compartir pantalla (#61)', () => {
  it('no hay botón de compartir ni explicación fija en la barra de controles', () => {
    render(<ControlesLlamada llamada={llamadaDePrueba({ soportaCompartir: false, sinPantalla: 'Tu navegador no permite compartir pantalla. Usa Chrome, Edge o Firefox en un computador.' })} />);
    expect(screen.queryByRole('button', { name: 'Compartir pantalla' })).toBeNull();
    expect(screen.queryByText(/no permite compartir pantalla/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Silenciar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Apagar cámara' })).toBeTruthy();
  });

  it('se explica una sola vez en la sala y se puede cerrar con «Entendido»', () => {
    const llamada = llamadaDePrueba({ soportaCompartir: false });
    render(<SalaVideo llamada={llamada} yo={{ username: 'ana', avatar: 'verde' }} sala={{ id: 'AZA-04K', nombre: 'Álgebra' }} controlesFuera />);
    expect(screen.getAllByText(/no permite compartir pantalla/)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByText(/no permite compartir pantalla/)).toBeNull();
  });

  it('si el navegador sí lo permite, no aparece el aviso', () => {
    render(<SalaVideo llamada={llamadaDePrueba()} yo={{ username: 'ana', avatar: 'verde' }} sala={{ id: 'AZA-04K', nombre: 'Álgebra' }} controlesFuera />);
    expect(screen.queryByText('Compartir pantalla no está disponible aquí')).toBeNull();
  });
});

describe('quien presenta no ve su pantalla repetida (#60)', () => {
  const yo = { username: 'ana', avatar: 'verde' };
  const sala = { id: 'AZA-04K', nombre: 'Álgebra' };

  it('en el recuadro principal ve «Estás presentando tu pantalla» con el botón para dejar de compartir, y no su propio video', () => {
    const llamada = llamadaDePrueba({ presentando: true });
    const { container } = render(<SalaVideo llamada={llamada} yo={yo} sala={sala} controlesFuera />);
    expect(screen.getAllByText('Estás presentando tu pantalla')).toHaveLength(1);
    expect(container.querySelector('video')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de compartir' }));
    expect(llamada.dejarDeCompartir).toHaveBeenCalled();
  });

  it('los demás participantes siguen en la fila pequeña de abajo', () => {
    const llamada = llamadaDePrueba({
      presentando: true,
      participantes: [{ peerId: 'B', uid: 'uid-B', username: 'luis', avatar: 'azul', camara: true, microfono: true, estado: 'conectado', stream: null, presentando: false }],
    });
    render(<SalaVideo llamada={llamada} yo={yo} sala={sala} controlesFuera />);
    expect(screen.getByRole('group', { name: /Video de @luis/ })).toBeTruthy();
  });

  it('quien no presenta sigue viendo la pantalla del presentador como recuadro principal', () => {
    const presentador = { peerId: 'B', uid: 'uid-B', username: 'luis', avatar: 'azul', camara: true, microfono: true, estado: 'conectado' as const, stream: null, presentando: true };
    const llamada = llamadaDePrueba({ participantes: [presentador], presentador });
    render(<SalaVideo llamada={llamada} yo={yo} sala={sala} controlesFuera />);
    expect(screen.getByRole('group', { name: 'Video de @luis, presentando su pantalla' })).toBeTruthy();
    expect(screen.queryByText('Estás presentando tu pantalla')).toBeNull();
  });

  it('mientras alguien presenta, el nombre va debajo del video y no encima', () => {
    const presentador = { peerId: 'B', uid: 'uid-B', username: 'luis', avatar: 'azul', camara: true, microfono: true, estado: 'conectado' as const, stream: null, presentando: true };
    render(<SalaVideo llamada={llamadaDePrueba({ participantes: [presentador], presentador })} yo={yo} sala={sala} controlesFuera />);
    for (const recuadro of screen.getAllByRole('group')) {
      const [video, nombre] = recuadro.children;
      expect(recuadro.children).toHaveLength(2);
      expect(video.querySelector('video')).toBeTruthy();
      expect(video.textContent).not.toContain('@');
      expect(nombre.textContent).toContain('@');
    }
  });
});

describe('«Cambiar diseño»', () => {
  const yo = { username: 'ana', avatar: 'verde' };
  const sala = { id: 'AZA-04K', nombre: 'Álgebra' };
  const persona = (peerId: string, username: string) => ({ peerId, uid: peerId, username, avatar: 'azul', camara: true, microfono: true, estado: 'conectado' as const, stream: null, presentando: false });
  const dos = [persona('B', 'luis'), persona('C', 'sofi')];
  const montar = (cambios: Partial<Llamada> = {}) => render(<SalaVideo llamada={llamadaDePrueba({ participantes: dos, ...cambios })} yo={yo} sala={sala} />);
  const elegir = (nombre: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name: 'Cambiar diseño' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: nombre }));
  };
  const diseno = (c: HTMLElement) => c.querySelector('[data-diseno]')!.getAttribute('data-diseno');
  const visibles = (c: HTMLElement) => [...c.querySelectorAll('[role="group"]')]
    .filter((g) => !g.parentElement!.parentElement!.className.includes('hidden'))
    .map((g) => g.getAttribute('aria-label')!.match(/@\w+/)![0]);

  afterEach(() => elegirDiseno('auto'));

  it('ofrece 4 diseños, marca el activo, se cierra con Esc y anuncia el elegido', () => {
    montar();
    const boton = screen.getByRole('button', { name: 'Cambiar diseño' });
    fireEvent.click(boton);
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(4);
    const auto = screen.getByRole('menuitemradio', { name: /Automático/ });
    expect(auto.getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(auto);
    fireEvent.keyDown(auto, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(boton);
    elegir(/Barra lateral/);
    expect(screen.getByText('Diseño: Barra lateral')).toBeTruthy();
  });

  it('cambiar de diseño conserva los mismos <video>', () => {
    const { container } = montar();
    const antes = [...container.querySelectorAll('video')];
    for (const nombre of [/Destacado/, /Barra lateral/, /Mosaico/]) {
      elegir(nombre);
      expect([...container.querySelectorAll('video')]).toEqual(antes);
    }
  });

  it('Automático es Mosaico y, si alguien presenta, deja su pantalla grande y a los demás al lado, primero con cámara', () => {
    const { container, unmount } = montar();
    expect(diseno(container)).toBe('mosaico');
    unmount();
    const presenta = { ...persona('P', 'pedro'), presentando: true };
    const sinCamara = { ...persona('B', 'luis'), camara: false };
    const otra = montar({ participantes: [sinCamara, persona('C', 'sofi'), presenta], presentador: presenta });
    expect(diseno(otra.container)).toBe('presentacion');
    expect(visibles(otra.container).sort()).toEqual(['@ana', '@luis', '@pedro', '@sofi']);
    const orden = (nombre: string) => Number((otra.container.querySelector(`[aria-label^="Video de ${nombre}"]`)!.parentElement!.parentElement as HTMLElement).style.order);
    expect(orden('@sofi')).toBeLessThan(orden('@luis'));
  });

  it('al lado de la presentación caben 4 personas; el resto se cuenta', () => {
    const presenta = { ...persona('P', 'pedro'), presentando: true };
    const otros = ['a', 'b', 'c', 'd', 'e'].map((n) => persona(n, n));
    const { container } = montar({ participantes: [...otros, presenta], presentador: presenta });
    expect(visibles(container)).toHaveLength(5);
    expect(screen.getByText('+2 más en la llamada')).toBeTruthy();
    expect(container.querySelectorAll('video')).toHaveLength(7);
  });

  it('en Destacado también se ve mi recuadro', () => {
    const { container } = montar({ hablando: new Set(['C']) });
    elegir(/Destacado/);
    expect(visibles(container)).toEqual(['@ana', '@sofi']);
  });

  it('Destacado muestra a quien habla, salvo que haya alguien fijado', () => {
    const { container, rerender } = montar({ hablando: new Set(['C']) });
    elegir(/Destacado/);
    expect(visibles(container)).toEqual(['@ana', '@sofi']);
    fireEvent.click(screen.getByRole('button', { name: 'Fijar a @sofi' }));
    rerender(<SalaVideo llamada={llamadaDePrueba({ participantes: dos, hablando: new Set(['B']) })} yo={yo} sala={sala} />);
    expect(visibles(container)).toEqual(['@ana', '@sofi']);
    fireEvent.click(screen.getByRole('button', { name: 'Dejar de fijar a @sofi' }));
    expect(visibles(container)).toEqual(['@ana', '@luis']);
  });

  it('recuerda el diseño al volver a entrar', () => {
    const primera = montar();
    elegir(/Barra lateral/);
    primera.unmount();
    expect(diseno(montar().container)).toBe('lateral');
  });
});
