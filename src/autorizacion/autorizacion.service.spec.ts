import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PrismaService } from '../prisma/prisma.service';
import { AutorizacionService } from './autorizacion.service';

const CATALOGO_MOCK = [
  {
    id: 1,
    codigo: 'usuarios:ver',
    nombre: 'Ver usuarios',
    modulo: 'Usuarios',
    descripcion: null,
    orden: 1,
  },
  {
    id: 2,
    codigo: 'usuarios:gestionar',
    nombre: 'Gestionar usuarios',
    modulo: 'Usuarios',
    descripcion: null,
    orden: 2,
  },
  {
    id: 3,
    codigo: 'reportes:ver',
    nombre: 'Ver reportes',
    modulo: 'Reportes',
    descripcion: null,
    orden: 3,
  },
  {
    id: 4,
    codigo: 'auditoria:ver',
    nombre: 'Ver auditoría',
    modulo: 'Sistema',
    descripcion: null,
    orden: 4,
  },
];

describe('AutorizacionService', () => {
  let service: AutorizacionService;

  const prismaMock: any = {
    permiso: {
      findMany: jest.fn(),
    },
    usuario: {
      findUnique: jest.fn(),
      count: jest.fn(),
    },
    usuarioPermiso: {
      deleteMany: jest.fn(),
      upsert: jest.fn(),
    },
    $transaction: jest.fn((cb: any) => cb(prismaMock)),
  };

  const auditoriaMock = {
    registrar: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.$transaction.mockImplementation((cb: any) => cb(prismaMock));
    prismaMock.permiso.findMany.mockResolvedValue(CATALOGO_MOCK);

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        AutorizacionService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: AuditoriaService, useValue: auditoriaMock },
      ],
    }).compile();

    service = moduleRef.get(AutorizacionService);
  });

  describe('obtenerPermisosEfectivos', () => {
    it('resuelve roles + overrides PERMITIR - DENEGAR y cachea el resultado', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'COLABORADOR',
              permisos: [{ permiso: { codigo: 'reportes:ver' } }],
            },
          },
        ],
        permisos: [
          { efecto: 'PERMITIR', permiso: { codigo: 'auditoria:ver' } },
          { efecto: 'DENEGAR', permiso: { codigo: 'reportes:ver' } },
        ],
      });

      const primera = await service.obtenerPermisosEfectivos(10);
      const segunda = await service.obtenerPermisosEfectivos(10);

      expect(Array.from(primera)).toEqual(['auditoria:ver']);
      expect(Array.from(segunda)).toEqual(['auditoria:ver']);
      expect(prismaMock.usuario.findUnique).toHaveBeenCalledTimes(1);

      service.invalidarCacheUsuario(10);
      await service.obtenerPermisosEfectivos(10);
      expect(prismaMock.usuario.findUnique).toHaveBeenCalledTimes(2);
    });

    it('devuelve conjunto vacío si el usuario está inactivo o no existe (revocación inmediata)', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        activo: false,
        roles: [
          {
            rol: {
              nombre: 'ADMIN',
              permisos: [{ permiso: { codigo: 'usuarios:gestionar' } }],
            },
          },
        ],
        permisos: [],
      });

      const efectivos = await service.obtenerPermisosEfectivos(20);
      expect(efectivos.size).toBe(0);
    });
  });

  describe('obtenerPermisosDetallados', () => {
    it('lanza 404 si el usuario no existe', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(null);

      await expect(service.obtenerPermisosDetallados(999)).rejects.toThrow(NotFoundException);
    });

    it('devuelve catálogo completo con origen y resumen', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 5,
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'COLABORADOR',
              permisos: [{ permiso: { codigo: 'reportes:ver' } }],
            },
          },
        ],
        permisos: [{ efecto: 'PERMITIR', permiso: { codigo: 'auditoria:ver' } }],
      });

      const detalle = await service.obtenerPermisosDetallados(5);
      expect(detalle.resumenPermisos).toEqual({ total: 4, concedidos: 2, personalizados: 1 });
      expect(detalle.permisos.find((p) => p.codigo === 'auditoria:ver')?.origen).toBe('CONCEDIDO');
    });
  });

  describe('actualizarPermisosUsuario', () => {
    const colaboradorConReportes = () => ({
      id: 5,
      activo: true,
      roles: [
        {
          rol: {
            nombre: 'COLABORADOR',
            permisos: [{ permiso: { codigo: 'reportes:ver' } }],
          },
        },
      ],
      permisos: [],
    });

    it('persiste solo el delta mínimo, registra auditoría atómica e invalida caché', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(colaboradorConReportes());

      const res = await service.actualizarPermisosUsuario(
        5,
        {
          cambios: [
            { codigo: 'auditoria:ver', concedido: true }, // nuevo PERMITIR
            { codigo: 'reportes:ver', concedido: false }, // nuevo DENEGAR
            { codigo: 'usuarios:ver', concedido: false }, // coincide con rol -> eliminar override
          ],
        },
        1,
      );

      expect(prismaMock.usuarioPermiso.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 5, permisoId: { in: [1] } },
      });
      expect(prismaMock.usuarioPermiso.upsert).toHaveBeenCalledTimes(2);
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        {
          accion: 'EDITAR',
          entidad: 'Usuario',
          idEntidad: 5,
          responsableId: 1,
          detalle: 'Permisos actualizados: +auditoria:ver, -reportes:ver',
        },
        prismaMock,
      );
      expect(res.resumenPermisos).toEqual({ total: 4, concedidos: 1, personalizados: 2 });
    });

    it('rechaza códigos duplicados con 400', async () => {
      await expect(
        service.actualizarPermisosUsuario(
          5,
          {
            cambios: [
              { codigo: 'reportes:ver', concedido: true },
              { codigo: 'reportes:ver', concedido: false },
            ],
          },
          1,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza permisos inexistentes en catálogo con 400', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue(colaboradorConReportes());

      await expect(
        service.actualizarPermisosUsuario(
          5,
          { cambios: [{ codigo: 'inexistente:algo' as any, concedido: true }] },
          1,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('impide que un administrador se revoque a sí mismo usuarios:gestionar (400)', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 1,
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'ADMIN',
              permisos: [{ permiso: { codigo: 'usuarios:gestionar' } }],
            },
          },
        ],
        permisos: [],
      });

      await expect(
        service.actualizarPermisosUsuario(
          1,
          { cambios: [{ codigo: 'usuarios:gestionar', concedido: false }] },
          1,
        ),
      ).rejects.toThrow(BadRequestException);
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it('impide revocar usuarios:gestionar al último usuario activo que lo posee (409)', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 2,
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'ADMIN',
              permisos: [{ permiso: { codigo: 'usuarios:gestionar' } }],
            },
          },
        ],
        permisos: [],
      });
      prismaMock.usuario.count.mockResolvedValue(0);

      await expect(
        service.actualizarPermisosUsuario(
          2,
          { cambios: [{ codigo: 'usuarios:gestionar', concedido: false }] },
          99,
        ),
      ).rejects.toThrow(ConflictException);
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it('permite revocar usuarios:gestionar a otro admin si queda al menos otro gestor activo', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 2,
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'ADMIN',
              permisos: [{ permiso: { codigo: 'usuarios:gestionar' } }],
            },
          },
        ],
        permisos: [],
      });
      prismaMock.usuario.count.mockResolvedValue(1);

      const res = await service.actualizarPermisosUsuario(
        2,
        { cambios: [{ codigo: 'usuarios:gestionar', concedido: false }] },
        1,
      );

      expect(res.permisos.find((p) => p.codigo === 'usuarios:gestionar')?.concedido).toBe(false);
      expect(auditoriaMock.registrar).toHaveBeenCalledTimes(1);
    });
  });

  describe('restablecerPermisosDeRol', () => {
    it('elimina overrides existentes y registra auditoría', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 5,
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'COLABORADOR',
              permisos: [{ permiso: { codigo: 'reportes:ver' } }],
            },
          },
        ],
        permisos: [{ efecto: 'PERMITIR', permiso: { codigo: 'auditoria:ver' } }],
      });

      const res = await service.restablecerPermisosDeRol(5, 1);

      expect(prismaMock.usuarioPermiso.deleteMany).toHaveBeenCalledWith({
        where: { usuarioId: 5 },
      });
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'EDITAR',
          entidad: 'Usuario',
          idEntidad: 5,
          responsableId: 1,
        }),
        prismaMock,
      );
      expect(res.resumenPermisos).toEqual({ total: 4, concedidos: 1, personalizados: 0 });
    });

    it('no escribe en BD ni auditoría si el usuario no tenía overrides', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 5,
        activo: true,
        roles: [
          {
            rol: {
              nombre: 'COLABORADOR',
              permisos: [{ permiso: { codigo: 'reportes:ver' } }],
            },
          },
        ],
        permisos: [],
      });

      const res = await service.restablecerPermisosDeRol(5, 1);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
      expect(auditoriaMock.registrar).not.toHaveBeenCalled();
      expect(res.resumenPermisos.personalizados).toBe(0);
    });
  });
});
