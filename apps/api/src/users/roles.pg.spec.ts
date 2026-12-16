import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import cookieParser from 'cookie-parser';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

import defaultRoles from '../../prisma/default-roles.json';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';

process.env.JWT_ACCESS_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_1';
process.env.JWT_REFRESH_SECRET ??= 'secreto_de_prueba_de_al_menos_32_caracteres_2';

const hayBase = Boolean(process.env.DATABASE_URL);
if (!hayBase && process.env.CI) throw new Error('roles.pg.spec.ts: DATABASE_URL es obligatoria en CI.');

/** Recorrido contra PostgreSQL: lo que se guarda en el catálogo es lo que aplica el guard. */
(hayBase ? describe : describe.skip)('Catálogo de roles (USR-03)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let admin: string[];
  let adminRoleId: string;
  let adminId: string;
  const sufijo = randomUUID().slice(0, 8);
  const code = `AUDITOR_${sufijo.toUpperCase()}`;
  const CLAVE = 'Correcta-123!';
  const correo = (nombre: string) => `${nombre}-${sufijo}@sigce.test`;

  const api = (cookies: string[], method: 'get' | 'post' | 'patch' | 'delete', path: string) =>
    request(app.getHttpServer())[method](`/api/v1${path}`).set('Cookie', cookies);

  const entrar = async (nombre: string) => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: correo(nombre), password: CLAVE })
      .expect(200);
    return res.headers['set-cookie'] as unknown as string[];
  };

  const crearUsuario = async (nombre: string, roleId: string) =>
    prisma.user.create({
      data: {
        email: correo(nombre),
        fullName: nombre,
        passwordHash: await hash(CLAVE),
        status: 'ACTIVE',
        roles: { create: { roleId } },
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);

    // En el CI la base se crea con `db push`, sin los roles de la migración.
    const { permissions, ...rol } = defaultRoles[0];
    const role = await prisma.role.upsert({
      where: { code: rol.code },
      update: {},
      create: { ...rol, permissions: { create: permissions.map((permission) => ({ permission })) } },
    });
    adminRoleId = role.id;
    adminId = (await crearUsuario('admin', adminRoleId)).id;
    admin = await entrar('admin');
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: `-${sufijo}@sigce.test` } } });
    await prisma.role.deleteMany({ where: { code } });
    await app.close();
  });

  it('crea un rol, lo aplica en la sesión y en el guard, y solo lo elimina cuando nadie lo usa', async () => {
    const nuevo = { code, label: 'Auditor', description: 'Revisa reportes', views: ['view.reports'] };
    const { body: rol } = await api(admin, 'post', '/roles').send(nuevo).expect(201);
    expect(rol).toMatchObject({ ...nuevo, status: 'ACTIVE', permissions: [], userCount: 0 });
    expect((await api(admin, 'post', '/roles').send(nuevo).expect(409)).body.code).toBe('ROLE_CODE_TAKEN');

    const persona = await crearUsuario('auditor', rol.id);
    const auditor = await entrar('auditor');
    const permisos = async () => (await api(auditor, 'get', '/auth/me').expect(200)).body.permissions;

    // La vista incluye la lectura de su pantalla y nada más.
    expect(await permisos()).toEqual(['view.reports', 'reports.read']);
    await api(auditor, 'get', '/reports/summary').expect(200);
    await api(auditor, 'get', '/templates').expect(403);
    await api(auditor, 'post', '/roles').send(nuevo).expect(403);

    // Guardar solo las vistas conserva los permisos de acción.
    await api(admin, 'patch', `/roles/${rol.id}`).send({ permissions: ['certificates.write'] }).expect(200);
    const editado = await api(admin, 'patch', `/roles/${rol.id}`).send({ views: ['view.templates'] }).expect(200);
    expect(editado.body).toMatchObject({ views: ['view.templates'], permissions: ['certificates.write'] });
    await api(auditor, 'get', '/reports/summary').expect(403);
    await api(auditor, 'get', '/templates').expect(200);

    await api(admin, 'patch', `/roles/${rol.id}/status`).send({ status: 'INACTIVE' }).expect(200);
    expect(await permisos()).toEqual([]);
    await api(auditor, 'get', '/templates').expect(403);

    expect((await api(admin, 'delete', `/roles/${rol.id}`).expect(409)).body.code).toBe('ROLE_IN_USE');
    await prisma.userRole.updateMany({ where: { userId: persona.id }, data: { revokedAt: new Date() } });
    await api(admin, 'delete', `/roles/${rol.id}`).expect(204);
    await api(admin, 'get', `/roles/${rol.id}`).expect(404);

    const auditoria = await prisma.auditLog.findMany({
      where: { entity: 'Role', entityId: rol.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(auditoria.map((fila) => fila.action)).toEqual([
      'ROLE_CREATED',
      'ROLE_UPDATED',
      'ROLE_UPDATED',
      'ROLE_STATUS_CHANGED',
      'ROLE_DELETED',
    ]);
  });

  it('quien solo gestiona usuarios no puede cambiar el acceso de un administrador', async () => {
    const gestor = { code, label: 'Gestor', permissions: ['users.read', 'users.write'] };
    const { body: rol } = await api(admin, 'post', '/roles').send(gestor).expect(201);
    const persona = await crearUsuario('gestor', rol.id);
    const cookies = await entrar('gestor');
    const alta = { email: correo('nuevo'), fullName: 'Nuevo', roles: ['ADMINISTRATOR'] };

    await api(cookies, 'patch', `/users/${persona.id}`).send({ roles: [code, 'ADMINISTRATOR'] }).expect(403);
    await api(cookies, 'post', '/users').send(alta).expect(403);
    await api(cookies, 'patch', `/users/${adminId}`).send({ roles: [code] }).expect(403);
    for (const status of ['INACTIVE', 'LOCKED']) {
      await api(cookies, 'patch', `/users/${adminId}/status`).send({ status }).expect(403);
    }

    // Lo demás sigue igual: edita a un administrador sin tocar ese rol y da de alta con otros roles.
    await api(cookies, 'patch', `/users/${adminId}`).send({ fullName: 'Admin', roles: ['ADMINISTRATOR'] }).expect(200);
    const { body: nuevo } = await api(cookies, 'post', '/users').send({ ...alta, roles: [code] }).expect(201);
    await api(cookies, 'patch', `/users/${nuevo.user.id}/status`).send({ status: 'INACTIVE' }).expect(200);

    // Un administrador sí puede desactivar a otro, y el gestor no puede reactivarlo.
    const otro = await crearUsuario('otro-admin', adminRoleId);
    await api(admin, 'patch', `/users/${otro.id}/status`).send({ status: 'INACTIVE' }).expect(200);
    await api(cookies, 'patch', `/users/${otro.id}/status`).send({ status: 'ACTIVE' }).expect(403);
    await api(admin, 'patch', `/users/${persona.id}`).send({ roles: [code, 'ADMINISTRATOR'] }).expect(200);
  });

  it.each([
    ['delete', '', undefined],
    ['patch', '/status', { status: 'INACTIVE' }],
    ['patch', '', { views: ['view.dashboard'] }],
    ['patch', '', { permissions: ['users.read'] }],
  ] as const)('protege al Administrador: %s %s %j', async (method, ruta, cuerpo) => {
    const res = await api(admin, method, `/roles/${adminRoleId}${ruta}`).send(cuerpo).expect(409);
    expect(res.body.code).toBe('ROLE_PROTECTED');
  });

  it.each([
    { code: 'minuscula', label: 'X' },
    { code: 'SIN_NOMBRE' },
    { code: 'NOMBRE_VACIO', label: '   ' },
    { code: 'PERMISO_FALSO', label: 'X', permissions: ['todo.write'] },
    { code: 'VISTA_COMO_PERMISO', label: 'X', permissions: ['view.users'] },
  ])('rechaza datos inválidos: $code', async (cuerpo) => {
    await api(admin, 'post', '/roles').send(cuerpo).expect(400);
  });
});
