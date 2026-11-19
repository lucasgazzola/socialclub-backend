import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PrismaService } from '../prisma/prisma.service';
import { UsuariosService } from './usuarios.service';
import { GetUsuariosQueryDto } from './dto/get-usuarios-query.dto';
import { VerificacionEmailService } from '../verificacion-email/verificacion-email.service';
import { AutorizacionService } from '../autorizacion/autorizacion.service';

/** DT-54: la verificación de email se prueba en su propio spec. */
const verificacionMock = {
  emitir: jest.fn().mockResolvedValue({ usuarioId: 1, token: 'token-de-prueba' }),
  crearCuentaPendiente: jest.fn().mockResolvedValue({ usuarioId: 1, token: 'token-de-prueba' }),
  enviar: jest.fn().mockResolvedValue(undefined),
  reenviar: jest.fn().mockResolvedValue({ mensaje: 'Enviamos un nuevo enlace de verificación' }),
};

describe('UsuariosService', () => {
  let service: UsuariosService;

  const prismaMock: any = {
    usuario: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    persona: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    usuarioRol: {
      deleteMany: jest.fn(),
    },
    rol: {
      findMany: jest.fn(),
    },
    disciplina: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn((cb: any) =>
      typeof cb === 'function' ? cb(prismaMock) : Promise.all(cb),
    ),
  };
  const auditoriaMock = {
    registrar: jest.fn(),
    listarPorEntidad: jest.fn().mockResolvedValue([]),
  };
  const autorizacionMock = {
    listarCatalogo: jest.fn().mockResolvedValue([]),
    obtenerPermisosDetallados: jest.fn().mockResolvedValue({
      permisos: [],
      resumenPermisos: { total: 0, concedidos: 0, personalizados: 0 },
    }),
    actualizarPermisosUsuario: jest.fn(),
    restablecerPermisosDeRol: jest.fn(),
    invalidarCacheUsuario: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    auditoriaMock.listarPorEntidad.mockResolvedValue([]);
    autorizacionMock.obtenerPermisosDetallados.mockResolvedValue({
      permisos: [],
      resumenPermisos: { total: 0, concedidos: 0, personalizados: 0 },
    });
    prismaMock.$transaction.mockImplementation((cb: any) =>
      typeof cb === 'function' ? cb(prismaMock) : Promise.all(cb),
    );
    prismaMock.persona.findFirst.mockResolvedValue(null);
    prismaMock.persona.findUnique.mockResolvedValue(null);
    prismaMock.persona.create.mockImplementation(async ({ data }: any) => ({
      id: 88,
      ...data,
    }));

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        UsuariosService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: AuditoriaService, useValue: auditoriaMock },
        { provide: VerificacionEmailService, useValue: verificacionMock },
        { provide: AutorizacionService, useValue: autorizacionMock },
      ],
    }).compile();

    service = moduleRef.get(UsuariosService);
  });

  it('registra un usuario administrativo válido y audita la creación', async () => {
    prismaMock.usuario.findFirst.mockResolvedValue(null);
    prismaMock.persona.findFirst.mockResolvedValue(null);
    prismaMock.persona.findUnique.mockResolvedValue(null);
    prismaMock.persona.create.mockResolvedValue({ id: 88, dni: '40123456' });
    prismaMock.rol.findMany.mockResolvedValue([{ id: 2, nombre: 'ADMIN' }]);
    prismaMock.usuario.create.mockImplementation(async ({ data }: any) => ({
      id: 15,
      email: data.email,
      nombre: data.nombre,
      apellido: data.apellido,
      activo: true,
      ultimoLogin: null,
      creadoEn: '2026-07-21T12:00:00.000Z',
      personaId: data.personaId,
      persona: { dni: '40123456' },
      roles: [{ rol: { id: 2, nombre: 'ADMIN' } }],
    }));

    const resultado = await service.create(
      {
        dni: '40123456',
        email: 'nuevo.admin@socialclub.local',
        confirmarEmail: 'nuevo.admin@socialclub.local',
        nombre: 'Nuevo',
        apellido: 'Administrador',
        roles: ['ADMIN'],
      },
      99,
    );

    expect(resultado).toEqual(
      expect.objectContaining({
        id: 15,
        dni: '40123456',
        email: 'nuevo.admin@socialclub.local',
        nombre: 'Nuevo',
        apellido: 'Administrador',
      }),
    );
    expect(prismaMock.usuario.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: 'nuevo.admin@socialclub.local' } }),
    );
    expect(prismaMock.persona.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { dni: '40123456' } }),
    );
    expect(prismaMock.rol.findMany).toHaveBeenCalledWith({
      where: { nombre: { in: ['ADMIN'] } },
    });
    expect(prismaMock.usuario.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'nuevo.admin@socialclub.local',
          nombre: 'Nuevo',
          apellido: 'Administrador',
          personaId: 88,
          roles: { create: [{ rolId: 2 }] },
        }),
      }),
    );
    expect(auditoriaMock.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        accion: 'CREAR',
        entidad: 'Usuario',
        idEntidad: 15,
        responsableId: 99,
      }),
    );
  });

  it('DT-54: el usuario nace sin contraseña ni verificación y recibe el enlace por email', async () => {
    prismaMock.usuario.findFirst.mockResolvedValue(null);
    prismaMock.rol.findMany.mockResolvedValue([{ id: 2, nombre: 'ADMIN' }]);
    prismaMock.usuario.create.mockImplementation(async ({ data }: any) => ({
      id: 16,
      ...data,
      emailVerificadoEn: null,
      persona: { dni: '40123456' },
      roles: [],
      disciplinasDelegadas: [],
    }));
    verificacionMock.emitir.mockResolvedValueOnce({ usuarioId: 16, token: 'tok' });

    const resultado = await service.create(
      {
        dni: '40123456',
        email: 'Nuevo.Admin@SocialClub.local',
        confirmarEmail: 'nuevo.admin@socialclub.local',
        nombre: 'Nuevo',
        apellido: 'Administrador',
        roles: ['ADMIN'],
      },
      99,
    );

    const data = prismaMock.usuario.create.mock.calls[0][0].data;
    expect(data.passwordHash).toBeUndefined();
    expect(verificacionMock.emitir).toHaveBeenCalledWith(16, prismaMock);
    expect(verificacionMock.enviar).toHaveBeenCalledWith({ usuarioId: 16, token: 'tok' }, 99);
    expect(resultado).toEqual(expect.objectContaining({ emailVerificado: false }));
  });

  it('DT-54: reenviar la verificación delega en el servicio de verificación', async () => {
    await expect(service.reenviarVerificacion(16, 99)).resolves.toEqual({
      mensaje: 'Enviamos un nuevo enlace de verificación',
    });
    expect(verificacionMock.reenviar).toHaveBeenCalledWith(16, 99);
  });

  it('rechaza un usuario con email duplicado', async () => {
    prismaMock.usuario.findFirst.mockResolvedValueOnce({ id: 8 });

    await expect(
      service.create(
        {
          dni: '40123456',
          email: 'admin@socialclub.local',
          confirmarEmail: 'admin@socialclub.local',
          nombre: 'Nuevo',
          apellido: 'Administrador',
          roles: ['ADMIN'],
        },
        99,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rechaza un usuario con DNI duplicado', async () => {
    prismaMock.usuario.findFirst.mockResolvedValueOnce(null);
    prismaMock.persona.findFirst.mockResolvedValueOnce(null);
    prismaMock.persona.findFirst.mockResolvedValueOnce({ id: 9, dni: '40123456' });

    await expect(
      service.create(
        {
          dni: '40123456',
          email: 'nuevo.admin@socialclub.local',
          confirmarEmail: 'nuevo.admin@socialclub.local',
          nombre: 'Nuevo',
          apellido: 'Administrador',
          roles: ['ADMIN'],
        },
        99,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('lanza not found si el rol solicitado no existe', async () => {
    prismaMock.usuario.findFirst.mockResolvedValue(null);
    prismaMock.rol.findMany.mockResolvedValue([]);

    await expect(
      service.create(
        {
          dni: '40123456',
          email: 'nuevo.admin@socialclub.local',
          confirmarEmail: 'nuevo.admin@socialclub.local',
          nombre: 'Nuevo',
          apellido: 'Administrador',
          roles: ['ADMIN'],
        },
        99,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('TC-009: Editar los datos de un usuario de gestión existente', () => {
    const usuarioExistente = {
      id: 1,
      personaId: 88,
      persona: { id: 88, dni: '12345678' },
      email: 'admin@socialclub.local',
      passwordHash: 'hash-de-12345678',
      roles: [{ rol: { nombre: 'ADMIN' } }],
      _count: { disciplinasDelegadas: 0 },
      nombre: 'Admin',
      apellido: 'Existente',
      activo: true,
      ultimoLogin: null,
      creadoEn: '2026-01-15T10:00:00.000Z',
    };

    const usuarioActualizado = {
      id: 1,
      personaId: 88,
      persona: { id: 88, dni: '12345678' },
      email: 'admin.actualizado@socialclub.local',
      nombre: 'Admin',
      apellido: 'Actualizado',
      activo: true,
      ultimoLogin: null,
      creadoEn: '2026-01-15T10:00:00.000Z',
      roles: [{ rol: { id: 2, nombre: 'ADMIN' } }],
    };

    beforeEach(() => {
      prismaMock.usuario.findUnique.mockResolvedValue(usuarioExistente);
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue(null);
      prismaMock.persona.update.mockResolvedValue({ id: 88, dni: '12345678' });
      prismaMock.usuario.update.mockResolvedValue(usuarioActualizado);
    });

    it('actualiza el nombre y el email del usuario y audita la edición', async () => {
      const resultado = await service.update(
        1,
        {
          nombre: 'Admin',
          apellido: 'Actualizado',
          email: 'admin.actualizado@socialclub.local',
          confirmarEmail: 'admin.actualizado@socialclub.local',
        },
        99,
      );

      expect(resultado).toEqual(
        expect.objectContaining({
          id: 1,
          email: 'admin.actualizado@socialclub.local',
          apellido: 'Actualizado',
        }),
      );
      expect(prismaMock.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: expect.objectContaining({
            nombre: 'Admin',
            apellido: 'Actualizado',
            email: 'admin.actualizado@socialclub.local',
          }),
        }),
      );
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'EDITAR',
          entidad: 'Usuario',
          idEntidad: 1,
          responsableId: 99,
        }),
      );
    });

    it('rechaza la edición con ConflictException si el email ya pertenece a otro usuario', async () => {
      prismaMock.usuario.findFirst.mockResolvedValueOnce({
        id: 2,
        email: 'admin.actualizado@socialclub.local',
      });

      await expect(
        service.update(
          1,
          {
            email: 'admin.actualizado@socialclub.local',
            confirmarEmail: 'admin.actualizado@socialclub.local',
          },
          99,
        ),
      ).rejects.toBeInstanceOf(ConflictException);

      expect(prismaMock.usuario.update).not.toHaveBeenCalled();
    });

    it('rechaza la edición con ConflictException si el DNI ya pertenece a otro usuario', async () => {
      prismaMock.persona.findFirst.mockResolvedValueOnce({
        id: 2,
        dni: '99999999',
      });

      await expect(service.update(1, { dni: '99999999' }, 99)).rejects.toBeInstanceOf(
        ConflictException,
      );

      expect(prismaMock.usuario.update).not.toHaveBeenCalled();
    });

    it('lanza NotFoundException si el usuario a editar no existe', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(null);

      await expect(service.update(999, { nombre: 'X' }, 99)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('TC-010: Editar el rol de un usuario de gestión existente', () => {
    const usuarioExistente = {
      id: 1,
      dni: '12345678',
      email: 'secretario@socialclub.local',
      passwordHash: 'hash-de-12345678',
      roles: [{ rol: { nombre: 'ADMIN' } }],
      _count: { disciplinasDelegadas: 0 },
      nombre: 'Secretario',
      apellido: 'Usuario',
      activo: true,
      ultimoLogin: null,
      creadoEn: '2026-01-15T10:00:00.000Z',
    };

    const usuarioActualizado = {
      id: 1,
      dni: '12345678',
      email: 'secretario@socialclub.local',
      nombre: 'Secretario',
      apellido: 'Usuario',
      activo: true,
      ultimoLogin: null,
      creadoEn: '2026-01-15T10:00:00.000Z',
      roles: [{ rol: { id: 2, nombre: 'ADMIN' } }],
    };

    beforeEach(() => {
      prismaMock.usuario.findUnique.mockResolvedValue(usuarioExistente);
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.rol.findMany.mockResolvedValue([{ id: 2, nombre: 'ADMIN' }]);
      prismaMock.usuarioRol.deleteMany.mockResolvedValue({ count: 1 });
      prismaMock.usuario.update.mockResolvedValue(usuarioActualizado);
    });

    it('reemplaza los roles del usuario al editar el rol asignado', async () => {
      const resultado = await service.update(1, { roles: ['ADMIN'] }, 99);

      expect(prismaMock.usuarioRol.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 1 },
      });
      expect(prismaMock.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: expect.objectContaining({
            roles: { create: [{ rolId: 2 }] },
          }),
        }),
      );
      expect(resultado!.roles).toEqual([{ rol: { id: 2, nombre: 'ADMIN' } }]);
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'EDITAR', idEntidad: 1, responsableId: 99 }),
      );
    });
  });

  describe('TC-011: Deshabilitar un usuario de gestión existente', () => {
    const usuarioActivo = {
      id: 1,
      dni: '12345678',
      email: 'admin@socialclub.local',
      passwordHash: 'hash-de-12345678',
      nombre: 'Admin',
      apellido: 'Gestor',
      activo: true,
      ultimoLogin: null,
      creadoEn: '2026-01-15T10:00:00.000Z',
    };

    const usuarioDesactivado = {
      ...usuarioActivo,
      activo: false,
    };

    beforeEach(() => {
      prismaMock.usuario.findUnique.mockResolvedValue(usuarioActivo);
      prismaMock.usuario.update.mockResolvedValue(usuarioDesactivado);
    });

    it('pone el usuario en inactivo y audita la baja', async () => {
      const resultado = await service.deactivate(1, 99);

      expect(resultado!.activo).toBe(false);
      expect(prismaMock.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: { activo: false },
        }),
      );
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'BAJA',
          entidad: 'Usuario',
          idEntidad: 1,
          responsableId: 99,
        }),
      );
    });

    it('lanza NotFoundException si el usuario a deshabilitar no existe', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(null);

      await expect(service.deactivate(999, 99)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lanza BadRequestException si el usuario ya está inactivo', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        ...usuarioActivo,
        activo: false,
      });

      await expect(service.deactivate(1, 99)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('TC-012: Cada acción (crear, editar, deshabilitar) registra su confirmación en auditoría', () => {
    it('registra la acción correspondiente para crear, editar y deshabilitar', async () => {
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.rol.findMany.mockResolvedValue([{ id: 2, nombre: 'ADMIN' }]);
      prismaMock.usuario.create.mockImplementation(async ({ data }: any) => ({
        id: 15,
        persona: { dni: '40123456' },
        email: data.email,
        nombre: data.nombre,
        apellido: data.apellido,
        activo: true,
        ultimoLogin: null,
        creadoEn: '2026-07-21T12:00:00.000Z',
        roles: [{ rol: { id: 2, nombre: 'ADMIN' } }],
      }));

      await service.create(
        {
          dni: '40123456',
          email: 'nuevo.admin@socialclub.local',
          confirmarEmail: 'nuevo.admin@socialclub.local',
          nombre: 'Nuevo',
          apellido: 'Administrador',
          roles: ['ADMIN'],
        },
        99,
      );
      expect(auditoriaMock.registrar).toHaveBeenLastCalledWith(
        expect.objectContaining({ accion: 'CREAR', responsableId: 99 }),
      );

      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 1,
        dni: '12345678',
        email: 'admin@socialclub.local',
        passwordHash: 'hash-de-12345678',
        roles: [{ rol: { nombre: 'ADMIN' } }],
        _count: { disciplinasDelegadas: 0 },
        nombre: 'Admin',
        apellido: 'Gestor',
        activo: true,
        ultimoLogin: null,
        creadoEn: '2026-01-15T10:00:00.000Z',
      });
      prismaMock.usuario.update.mockResolvedValue({
        id: 1,
        dni: '12345678',
        email: 'admin@socialclub.local',
        nombre: 'Admin',
        apellido: 'Gestor',
        activo: true,
        ultimoLogin: null,
        creadoEn: '2026-01-15T10:00:00.000Z',
        roles: [{ rol: { id: 2, nombre: 'ADMIN' } }],
      });

      verificacionMock.emitir.mockClear();
      await service.update(1, { nombre: 'Admin' }, 99);
      expect(verificacionMock.emitir).not.toHaveBeenCalled();
      expect(auditoriaMock.registrar).toHaveBeenLastCalledWith(
        expect.objectContaining({ accion: 'EDITAR', responsableId: 99 }),
      );

      await service.update(
        1,
        {
          email: 'admin.nuevo@socialclub.local',
          confirmarEmail: 'admin.nuevo@socialclub.local',
        },
        99,
      );
      expect(prismaMock.usuario.update).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'admin.nuevo@socialclub.local',
            emailVerificadoEn: null,
          }),
        }),
      );
      expect(verificacionMock.emitir).toHaveBeenCalledWith(1, prismaMock);
      expect(verificacionMock.enviar).toHaveBeenCalled();

      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 1,
        dni: '12345678',
        email: 'admin@socialclub.local',
        passwordHash: 'hash-de-12345678',
        nombre: 'Admin',
        apellido: 'Gestor',
        activo: true,
        ultimoLogin: null,
        creadoEn: '2026-01-15T10:00:00.000Z',
      });
      prismaMock.usuario.update.mockResolvedValue({
        id: 1,
        dni: '12345678',
        email: 'admin@socialclub.local',
        nombre: 'Admin',
        apellido: 'Gestor',
        activo: false,
        ultimoLogin: null,
        creadoEn: '2026-01-15T10:00:00.000Z',
        roles: [{ rol: { id: 2, nombre: 'ADMIN' } }],
      });

      await service.deactivate(1, 99);
      expect(auditoriaMock.registrar).toHaveBeenLastCalledWith(
        expect.objectContaining({ accion: 'BAJA', responsableId: 99 }),
      );
    });
  });

  describe('US-04: Consultar usuarios administrativos', () => {
    it('retorna todos los usuarios si no hay parámetros (paginado)', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([{ id: 1, persona: { dni: '11' } }]);
      prismaMock.usuario.count.mockResolvedValue(1);
      const result = await service.findAll(new GetUsuariosQueryDto());
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(1);
    });

    it('aplica filtro por nombre en nombre, apellido, DNI o email', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.busqueda = 'Juan';
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { nombre: { contains: 'Juan', mode: 'insensitive' } },
                  { apellido: { contains: 'Juan', mode: 'insensitive' } },
                  { persona: { dni: { contains: 'Juan' } } },
                  { email: { contains: 'Juan', mode: 'insensitive' } },
                ],
              },
            ],
          },
        }),
      );
    });

    it('encuentra un usuario por su DNI, como promete el buscador', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.busqueda = '33014318';
      await service.findAll(query);
      const { where } = prismaMock.usuario.findMany.mock.calls[0][0];
      expect(where.AND[0].OR).toContainEqual({ persona: { dni: { contains: '33014318' } } });
    });

    it('aplica filtro por rol', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.rolId = 2;
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            roles: {
              some: {
                rolId: 2,
              },
            },
          },
        }),
      );
    });

    it('combina filtros de nombre y rol', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.busqueda = 'Ana';
      query.rolId = 3;
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            AND: [
              {
                OR: [
                  { nombre: { contains: 'Ana', mode: 'insensitive' } },
                  { apellido: { contains: 'Ana', mode: 'insensitive' } },
                  { persona: { dni: { contains: 'Ana' } } },
                  { email: { contains: 'Ana', mode: 'insensitive' } },
                ],
              },
            ],
            roles: {
              some: {
                rolId: 3,
              },
            },
          },
        }),
      );
    });

    it('aplica ordenamiento por DNI descendente', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.ordenarPor = 'dni';
      query.orden = 'desc';
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { persona: { dni: 'desc' } },
        }),
      );
    });

    it('aplica ordenamiento por email ascendente', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.ordenarPor = 'email';
      query.orden = 'asc';
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { email: 'asc' },
        }),
      );
    });

    it('aplica ordenamiento por estado (activo)', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.ordenarPor = 'estado';
      query.orden = 'desc';
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { activo: 'desc' },
        }),
      );
    });

    it('aplica ordenamiento por fecha (creadoEn)', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([]);
      prismaMock.usuario.count.mockResolvedValue(0);
      const query = new GetUsuariosQueryDto();
      query.ordenarPor = 'fecha';
      query.orden = 'desc';
      await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { creadoEn: 'desc' },
        }),
      );
    });

    it('aplica ordenamiento por roles y ordena resultados alfabéticamente', async () => {
      prismaMock.usuario.findMany.mockResolvedValue([
        {
          id: 1,
          nombre: 'A',
          roles: [{ rol: { id: 2, nombre: 'DELEGADO' } }],
        },
        {
          id: 2,
          nombre: 'B',
          roles: [{ rol: { id: 1, nombre: 'ADMIN' } }],
        },
      ]);
      prismaMock.usuario.count.mockResolvedValue(2);
      const query = new GetUsuariosQueryDto();
      query.ordenarPor = 'roles';
      query.orden = 'asc';
      const result = await service.findAll(query);
      expect(prismaMock.usuario.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { roles: { _count: 'asc' } },
        }),
      );
      expect(result.items[0]?.nombre).toBe('B');
      expect(result.items[1]?.nombre).toBe('A');
    });
  });

  describe('US-03 (complemento): Reactivar un usuario previamente dado de baja', () => {
    const usuarioInactivo = {
      id: 1,
      dni: '12345678',
      activo: false,
    };

    beforeEach(() => {
      prismaMock.usuario.findUnique.mockResolvedValue(usuarioInactivo);
      prismaMock.usuario.update.mockResolvedValue({ ...usuarioInactivo, activo: true });
    });

    it('reactiva el usuario y audita la acción', async () => {
      const resultado = await service.activate(1, 99);

      expect(resultado!.activo).toBe(true);
      expect(prismaMock.usuario.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 1 },
          data: { activo: true },
        }),
      );
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({ accion: 'REACTIVAR', idEntidad: 1, responsableId: 99 }),
      );
    });

    it('lanza NotFoundException si no existe el usuario', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(null);
      await expect(service.activate(999, 99)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lanza BadRequestException si el usuario ya está activo', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({ ...usuarioInactivo, activo: true });
      await expect(service.activate(1, 99)).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('findOne', () => {
    it('retorna el usuario enriquecido con perfil, membresía, permisos y actividad reciente', async () => {
      const fechaAlta = new Date('2026-01-15T00:00:00Z');
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 1,
        email: 'ana@club.local',
        nombre: 'Ana',
        apellido: 'Pérez',
        activo: true,
        emailVerificadoEn: fechaAlta,
        ultimoLogin: fechaAlta,
        creadoEn: fechaAlta,
        actualizadoEn: fechaAlta,
        personaId: 10,
        persona: {
          dni: '11',
          telefono: '3534112233',
          membresias: [{ id: 7, fechaAlta, categoria: { nombre: 'Cuota General' } }],
        },
        roles: [{ rol: { id: 1, nombre: 'ADMIN', descripcion: 'Acceso completo' } }],
        disciplinasDelegadas: [],
      });
      autorizacionMock.obtenerPermisosDetallados.mockResolvedValue({
        permisos: [
          {
            codigo: 'usuarios:ver',
            nombre: 'Ver usuarios',
            modulo: 'Usuarios',
            descripcion: null,
            concedido: true,
            origen: 'ROL',
            heredadoDeRoles: ['ADMIN'],
          },
        ],
        resumenPermisos: { total: 1, concedidos: 1, personalizados: 0 },
      });
      auditoriaMock.listarPorEntidad.mockResolvedValue([
        {
          id: 50,
          accion: 'EDITAR',
          detalle: 'Permisos actualizados: +reportes:ver',
          fechaHora: fechaAlta,
          responsable: { id: 1, email: 'admin@club.local', nombre: 'Admin', apellido: 'Club' },
        },
      ]);

      const resultado = await service.findOne(1);

      expect(resultado).toEqual(
        expect.objectContaining({
          id: 1,
          dni: '11',
          telefono: '3534112233',
          membresiaActiva: { id: 7, categoria: 'Cuota General', fechaAlta },
          resumenPermisos: { total: 1, concedidos: 1, personalizados: 0 },
        }),
      );
      expect(resultado.permisos).toHaveLength(1);
      expect(resultado.actividadReciente).toHaveLength(1);
      expect(auditoriaMock.listarPorEntidad).toHaveBeenCalledWith('Usuario', 1, 5);
    });

    it('lanza NotFoundException si no existe', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(null);
      await expect(service.findOne(999)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('DT-42: disciplinas a cargo de un delegado', () => {
    const alta = {
      dni: '30111222',
      email: 'delegado@socialclub.local',
      confirmarEmail: 'delegado@socialclub.local',
      nombre: 'Dana',
      apellido: 'Delegada',
      roles: ['DELEGADO'],
    };
    const usuarioCreado = (data: any) => ({
      id: 20,
      email: data.email,
      nombre: data.nombre,
      apellido: data.apellido,
      activo: true,
      personaId: data.personaId,
      persona: { dni: '30111222' },
      roles: [{ rol: { id: 3, nombre: 'DELEGADO' } }],
      disciplinasDelegadas: data.disciplinasDelegadas.create.map((d: any) => ({
        disciplina: { id: d.disciplinaId, nombre: d.disciplinaId === 1 ? 'Fútbol' : 'Básquet' },
      })),
    });
    const existente = (rol: string, disciplinas: number) => ({
      id: 20,
      personaId: 88,
      persona: { id: 88, dni: '30111222' },
      passwordHash: 'hash',
      roles: [{ rol: { nombre: rol } }],
      _count: { disciplinasDelegadas: disciplinas },
    });

    beforeEach(() => {
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.rol.findMany.mockImplementation(async ({ where }: any) =>
        where.nombre.in.map((nombre: string, i: number) => ({ id: i + 3, nombre })),
      );
      prismaMock.disciplina.findMany.mockImplementation(async ({ where }: any) =>
        where.id.in.map((id: number) => ({ id })),
      );
      prismaMock.usuario.create.mockImplementation(async ({ data }: any) => usuarioCreado(data));
      prismaMock.usuario.update.mockResolvedValue({
        id: 20,
        persona: { dni: '30111222' },
        roles: [],
        disciplinasDelegadas: [],
      });
    });

    it('crea un delegado con sus disciplinas y las devuelve', async () => {
      const usuario = await service.create({ ...alta, disciplinasIds: [1, 2] }, 99);

      expect(prismaMock.disciplina.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: { in: [1, 2] }, activo: true } }),
      );
      expect(prismaMock.usuario.create.mock.calls[0][0].data.disciplinasDelegadas).toEqual({
        create: [{ disciplinaId: 1 }, { disciplinaId: 2 }],
      });
      expect(usuario?.disciplinas).toEqual([
        { id: 1, nombre: 'Fútbol' },
        { id: 2, nombre: 'Básquet' },
      ]);
    });

    it('rechaza disciplinas para un usuario que no es delegado', async () => {
      await expect(
        service.create({ ...alta, roles: ['ADMIN'], disciplinasIds: [1] }, 99),
      ).rejects.toThrow(
        new BadRequestException(
          'Solo los usuarios con rol DELEGADO pueden tener disciplinas a cargo.',
        ),
      );
      expect(prismaMock.usuario.create).not.toHaveBeenCalled();
    });

    it('rechaza disciplinas inexistentes o inactivas', async () => {
      prismaMock.disciplina.findMany.mockResolvedValue([{ id: 1 }]);

      await expect(service.create({ ...alta, disciplinasIds: [1, 99] }, 99)).rejects.toThrow(
        new NotFoundException('Una o más disciplinas indicadas no existen o están inactivas'),
      );
      expect(prismaMock.usuario.create).not.toHaveBeenCalled();
    });

    it('al editar reemplaza las disciplinas a cargo', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(existente('DELEGADO', 1));

      await service.update(20, { disciplinasIds: [2] }, 99);

      expect(prismaMock.usuario.update.mock.calls[0][0].data.disciplinasDelegadas).toEqual({
        deleteMany: {},
        create: [{ disciplinaId: 2 }],
      });
    });

    it('al editar con una lista vacía le quita todas las disciplinas', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(existente('DELEGADO', 2));

      await service.update(20, { disciplinasIds: [] }, 99);

      expect(prismaMock.usuario.update.mock.calls[0][0].data.disciplinasDelegadas).toEqual({
        deleteMany: {},
        create: [],
      });
    });

    it('si deja de ser delegado pierde las disciplinas a cargo', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(existente('DELEGADO', 2));

      await service.update(20, { roles: ['COLABORADOR'] }, 99);

      expect(prismaMock.usuario.update.mock.calls[0][0].data.disciplinasDelegadas).toEqual({
        deleteMany: {},
      });
    });

    it('editar otros datos no toca las disciplinas', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(existente('DELEGADO', 2));

      await service.update(20, { nombre: 'Dana' }, 99);

      expect(prismaMock.usuario.update.mock.calls[0][0].data).not.toHaveProperty(
        'disciplinasDelegadas',
      );
    });
  });
});
