import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Footer } from '../src/components/layout/Footer';
import { Accesibilidad } from '../src/pages/Accesibilidad';
import { APP_NAME } from '../src/config/app';

const sesion = vi.hoisted(() => ({ estado: { status: 'cargando' } as { status: string } }));
vi.mock('../src/features/auth/AuthContext', () => ({ useAuth: () => ({ estado: sesion.estado }) }));

const montar = () => render(<MemoryRouter><Footer /></MemoryRouter>);

describe('Pie de página', () => {
  afterEach(cleanup);

  it('abre la declaración de accesibilidad desde el pie de página sin iniciar sesión', async () => {
    sesion.estado = { status: 'anonimo' };
    render(
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Footer />} />
          <Route path="/accesibilidad" element={<Accesibilidad />} />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('link', { name: 'Declaración de accesibilidad' }));
    expect(screen.getByRole('heading', {
      level: 1, name: 'Declaración de accesibilidad de Salón de Estudio',
    })).toBeTruthy();
    expect(document.title).toBe(`Declaración de accesibilidad · ${APP_NAME}`);
    expect(screen.getByRole('heading', { level: 2, name: 'Limitaciones conocidas' })).toBeTruthy();
  });

  it('no muestra enlaces de visitante mientras se verifica la sesión', () => {
    sesion.estado = { status: 'cargando' };
    montar();
    expect(screen.queryByRole('link', { name: 'Iniciar sesión' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Crear cuenta' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Declaración de accesibilidad' })).toBeTruthy();
  });

  it('muestra «Iniciar sesión» y «Crear cuenta» a un visitante', () => {
    sesion.estado = { status: 'anonimo' };
    montar();
    expect(screen.getByRole('link', { name: 'Iniciar sesión' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Crear cuenta' })).toBeTruthy();
  });
});
