import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash } from '@node-rs/argon2';

import { AuthService } from './auth.service';

process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'secreto_de_acceso_para_pruebas_32_caracteres_01';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? 'secreto_de_refresco_para_pruebas_32_caracteres_02';

const USUARIO = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'admin@sigce.test',
  fullName: 'Administrador',
  passwordHash: '',
  status: 'ACTIVE',
  mustChangePassword: false,
  roles: [{ revokedAt: null, role: { code: 'ADMINISTRATOR', isActive: true, permissions: [{ permission: 'users.read' }] } }],
};

function crearServicio(overrides: Record<string, unknown> = {}) {
  const prisma = {
    user: {
      findUnique: jest.fn(async () => ({ ...USUARIO, ...overrides })),
      update: jest.fn(async () => ({ ...USUARIO })),
    },
  };
  return { servicio: new AuthService(prisma as never, new JwtService({})), prisma };
}

describe('AuthService', () => {
  beforeAll(async () => {
    USUARIO.passwordHash = await hash('Sigce2026!');
  });

  it('devuelve usuario y tokens con credenciales correctas', async () => {
    const { servicio, prisma } = crearServicio();

    const resultado = await servicio.login('admin@sigce.test', 'Sigce2026!');

    expect(resultado.user).toEqual({
      id: USUARIO.id,
      email: USUARIO.email,
      fullName: USUARIO.fullName,
      roles: ['ADMINISTRATOR'],
      permissions: ['users.read'],
      mustChangePassword: false,
    });
    expect(resultado.accessToken).toEqual(expect.any(String));
    expect(resultado.refreshToken).toEqual(expect.any(String));
    // Deja constancia del último acceso.
    expect(prisma.user.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ lastLoginAt: expect.any(Date) }) }),
    );
  });

  it('rechaza una contraseña incorrecta sin decir si el correo existe', async () => {
    const { servicio } = crearServicio();

    await expect(servicio.login('admin@sigce.test', 'incorrecta')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rechaza una cuenta que no está activa', async () => {
    const { servicio } = crearServicio({ status: 'INACTIVE' });

    await expect(servicio.login('admin@sigce.test', 'Sigce2026!')).rejects.toThrow(
      'La cuenta no está activa',
    );
  });

  it('rechaza un correo que no existe', async () => {
    const prisma = { user: { findUnique: jest.fn(async () => null), update: jest.fn() } };
    const servicio = new AuthService(prisma as never, new JwtService({}));

    await expect(servicio.login('nadie@sigce.test', 'Sigce2026!')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('renueva el token de acceso con un refresco válido', async () => {
    const { servicio } = crearServicio();
    const { refreshToken } = (await servicio.login('admin@sigce.test', 'Sigce2026!')) as {
      refreshToken: string;
    };

    const nuevos = await servicio.refresh(refreshToken);

    expect(nuevos.accessToken).toEqual(expect.any(String));
    expect(nuevos.refreshToken).toEqual(expect.any(String));
  });

  it('rechaza un refresco ausente o falsificado', async () => {
    const { servicio } = crearServicio();

    await expect(servicio.refresh(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(servicio.refresh('token.inventado.aqui')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('el perfil refleja los roles vigentes', async () => {
    const { servicio } = crearServicio();

    const perfil = await servicio.profile(USUARIO.id);

    expect(perfil.roles).toEqual(['ADMINISTRATOR']);
    expect(perfil.sub).toBe(USUARIO.id);
  });
});
