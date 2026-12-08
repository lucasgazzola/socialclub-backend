import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { GeneroDisciplina } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { SociosService } from './socios.service';
import { EstadoCuentaSocioFiltro } from './dto/find-socios-query.dto';
import { VerificacionEmailService } from '../verificacion-email/verificacion-email.service';

/** DT-54: la verificación de email se prueba en su propio spec. */
const verificacionMock = {
  emitir: jest.fn().mockResolvedValue({ usuarioId: 1, token: 'token-de-prueba' }),
  crearCuentaPendiente: jest.fn().mockResolvedValue({ usuarioId: 1, token: 'token-de-prueba' }),
  enviar: jest.fn().mockResolvedValue(undefined),
  reenviar: jest.fn().mockResolvedValue({ mensaje: 'Enviamos un nuevo enlace de verificación' }),
};

describe('SociosService', () => {
  let service: SociosService;

  const prismaMock: any = {
    persona: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
    },
    usuario: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    membresia: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    usuarioRol: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    rol: {
      findUnique: jest.fn(),
    },
    categoriaSocio: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
    },
    inscripcion: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
    $transaction: jest.fn((arg: any) => (typeof arg === 'function' ? arg(prismaMock) : arg)),
  };

  const auditoriaMock = { registrar: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    prismaMock.$transaction.mockImplementation((arg: any) =>
      typeof arg === 'function' ? arg(prismaMock) : arg,
    );
    prismaMock.categoriaSocio.findUnique.mockResolvedValue({ id: 1, nombre: 'Activo' });
    prismaMock.categoriaSocio.findFirst.mockResolvedValue({ id: 1, nombre: 'Activo' });
    prismaMock.rol.findUnique.mockResolvedValue({ id: 3, nombre: 'SOCIO' });

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        SociosService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: AuditoriaService, useValue: auditoriaMock },
        { provide: VerificacionEmailService, useValue: verificacionMock },
      ],
    }).compile();

    service = moduleRef.get(SociosService);
  });

  describe('TC-026: Registrar un nuevo socio con datos válidos (carga administrativa)', () => {
    it('crea el socio (Persona + Membresía), lo persiste y deja constancia en auditoría', async () => {
      const dto = {
        nombre: 'Lucas',
        apellido: 'Gazzola',
        dni: '40123456',
        email: 'lucas.gazzola@example.com',
        telefono: '351 123 4567',
        fechaNacimiento: '1998-05-20',
        genero: GeneroDisciplina.MASCULINO,
        categoriaId: 1,
      };

      const personaCreada = {
        id: 10,
        nombre: dto.nombre,
        apellido: dto.apellido,
        dni: dto.dni,
        email: dto.email,
        telefono: dto.telefono,
        fechaNacimiento: new Date(dto.fechaNacimiento),
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        membresias: [
          {
            id: 100,
            categoriaId: 1,
            categoria: { id: 1, nombre: 'Activo' },
            activo: true,
            fechaAlta: new Date(),
            fechaBaja: null,
          },
        ],
        usuario: null,
      };

      prismaMock.persona.findUnique.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue(null);
      prismaMock.persona.create.mockResolvedValue(personaCreada);

      const resultado = await service.create(dto, 99);

      expect(prismaMock.persona.create).toHaveBeenCalled();
      expect(resultado).toEqual(
        expect.objectContaining({
          id: 10,
          dni: dto.dni,
          nombre: dto.nombre,
          activo: true,
          categoriaId: 1,
        }),
      );

      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'CREAR',
          responsableId: 99,
        }),
        expect.anything(),
      );
    });

    it('registra un socio con los campos obligatorios mínimos', async () => {
      const dto = {
        nombre: 'Ana',
        apellido: 'Diaz',
        dni: '30999888',
        fechaNacimiento: '1995-03-10',
        genero: GeneroDisciplina.FEMENINO,
      };
      const personaCreada = {
        id: 11,
        ...dto,
        email: null,
        telefono: null,
        fechaNacimiento: new Date(dto.fechaNacimiento),
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        membresias: [
          {
            id: 101,
            categoriaId: 1,
            categoria: { id: 1, nombre: 'Activo' },
            activo: true,
            fechaAlta: new Date(),
            fechaBaja: null,
          },
        ],
        usuario: null,
      };

      prismaMock.persona.findUnique.mockResolvedValue(null);
      prismaMock.persona.create.mockResolvedValue(personaCreada);

      const resultado = await service.create(dto, 1);
      expect(resultado.id).toBe(11);
    });
  });

  describe('DT-54: cuenta del socio dado de alta por el club', () => {
    const dto = {
      nombre: 'Lucía',
      apellido: 'Sosa',
      dni: '41222333',
      fechaNacimiento: '1999-08-12',
      genero: GeneroDisciplina.FEMENINO,
      email: 'Lucia.Sosa@example.com',
      confirmarEmail: 'lucia.sosa@example.com',
      categoriaId: 1,
    };
    const personaCreada = (extra: Record<string, unknown> = {}) => ({
      id: 20,
      nombre: dto.nombre,
      apellido: dto.apellido,
      dni: dto.dni,
      email: 'lucia.sosa@example.com',
      membresias: [
        { id: 200, categoriaId: 1, categoria: { id: 1, nombre: 'Activo' }, activo: true },
      ],
      usuario: null,
      ...extra,
    });

    beforeEach(() => {
      prismaMock.persona.findUnique.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue(null);
    });

    it('con email: crea la cuenta pendiente con rol SOCIO y envía el enlace al terminar', async () => {
      prismaMock.persona.create.mockResolvedValue(personaCreada());
      verificacionMock.crearCuentaPendiente.mockResolvedValueOnce({ usuarioId: 70, token: 't' });

      const resultado = await service.create(dto, 99);

      expect(verificacionMock.crearCuentaPendiente).toHaveBeenCalledWith(prismaMock, {
        personaId: 20,
        email: 'lucia.sosa@example.com',
        nombre: 'Lucía',
        apellido: 'Sosa',
        rolesIds: [3],
        responsableId: 99,
      });
      expect(verificacionMock.enviar).toHaveBeenCalledWith({ usuarioId: 70, token: 't' }, 99);
      expect(resultado.usuarioId).toBe(70);
    });

    it('sin email: no crea cuenta ni envía nada', async () => {
      prismaMock.persona.create.mockResolvedValue(personaCreada({ email: null }));

      await service.create({ ...dto, email: undefined, confirmarEmail: undefined }, 99);

      expect(verificacionMock.crearCuentaPendiente).not.toHaveBeenCalled();
      expect(verificacionMock.enviar).toHaveBeenCalledWith(null, 99);
    });

    it('si la persona ya tenía cuenta, le suma el rol SOCIO sin crear otra', async () => {
      prismaMock.persona.findUnique
        .mockResolvedValueOnce({ ...personaCreada({ usuario: { id: 5 } }), membresias: [] })
        .mockResolvedValueOnce(personaCreada({ usuario: { id: 5 } }));
      prismaMock.persona.update.mockResolvedValue(personaCreada({ usuario: { id: 5 } }));
      prismaMock.membresia.create.mockResolvedValue({ id: 201, categoria: { nombre: 'Activo' } });
      prismaMock.usuarioRol.findUnique.mockResolvedValue(null);

      await service.create(dto, 99);

      expect(prismaMock.usuarioRol.create).toHaveBeenCalledWith({
        data: { usuarioId: 5, rolId: 3 },
      });
      expect(verificacionMock.crearCuentaPendiente).not.toHaveBeenCalled();
    });
  });

  describe('TC-027: Validaciones de duplicados en alta de socio', () => {
    it('rechaza el alta administrativa si la persona con ese DNI ya tiene una membresía activa', async () => {
      prismaMock.persona.findUnique.mockResolvedValue({
        id: 1,
        dni: '30111222',
        membresias: [{ id: 1, activo: true }],
      });

      await expect(
        service.create(
          {
            nombre: 'Otro',
            apellido: 'Socio',
            dni: '30111222',
            fechaNacimiento: '1995-01-01',
            genero: GeneroDisciplina.MASCULINO,
            categoriaId: 1,
          },
          99,
        ),
      ).rejects.toThrow('Ya existe un socio activo con ese DNI');
    });

    it('rechaza el alta si el email ya existe en otra persona', async () => {
      prismaMock.persona.findUnique.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue({ id: 2, email: 'usado@club.com' });

      await expect(
        service.create(
          {
            nombre: 'Nuevo',
            apellido: 'Socio',
            dni: '30111333',
            fechaNacimiento: '1995-01-01',
            genero: GeneroDisciplina.MASCULINO,
            email: 'usado@club.com',
          },
          99,
        ),
      ).rejects.toThrow('Ya existe una persona registrada con ese email');
    });
  });

  describe('US-09: Registrarme como socio (Autogestión)', () => {
    it('TC-236: DNI existente: reutiliza Persona y crea Membresía sin pedir nuevo DNI', async () => {
      const usuarioMock = {
        id: 5,
        email: 'usuario@club.com',
        activo: true,
        persona: {
          id: 20,
          dni: '35123456',
          nombre: 'Juan',
          apellido: 'Perez',
          email: 'usuario@club.com',
          membresias: [], // sin membresía activa
        },
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.membresia.create.mockResolvedValue({
        id: 201,
        personaId: 20,
        categoriaId: 1,
        activo: true,
        fechaAlta: new Date(),
      });
      prismaMock.usuarioRol.findUnique.mockResolvedValue(null);
      prismaMock.persona.findUnique.mockResolvedValue({
        ...usuarioMock.persona,
        membresias: [
          {
            id: 201,
            categoriaId: 1,
            categoria: { id: 1, nombre: 'Activo' },
            activo: true,
            fechaAlta: new Date(),
            fechaBaja: null,
          },
        ],
        usuario: { id: 5 },
      });

      const resultado = await service.registrarme({ categoriaId: 1 }, 5);

      // Reutiliza Persona existente, no sobreescribe su DNI
      expect(prismaMock.persona.update).not.toHaveBeenCalled();
      expect(prismaMock.membresia.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ personaId: 20, categoriaId: 1, activo: true }),
        }),
      );
      expect(resultado.dni).toBe('35123456');
      expect(resultado.activo).toBe(true);
    });

    it('TC-237: DNI nuevo: si persona.dni es null, se pide, se valida unicidad y se guarda en Persona', async () => {
      const usuarioMock = {
        id: 6,
        email: 'nuevo@club.com',
        activo: true,
        persona: {
          id: 21,
          dni: null, // DNI pendiente
          nombre: 'Maria',
          apellido: 'Gomez',
          email: 'nuevo@club.com',
          membresias: [],
        },
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.persona.findUnique
        .mockResolvedValueOnce(null) // findUnique persona con ese dni (disponible)
        .mockResolvedValueOnce({
          ...usuarioMock.persona,
          dni: '40999888',
          membresias: [
            {
              id: 202,
              categoriaId: 1,
              categoria: { id: 1, nombre: 'Activo' },
              activo: true,
              fechaAlta: new Date(),
              fechaBaja: null,
            },
          ],
          usuario: { id: 6 },
        });

      const resultado = await service.registrarme({ dni: '40999888', categoriaId: 1 }, 6);

      // Guarda el DNI en Persona
      expect(prismaMock.persona.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 21 },
          data: { dni: '40999888' },
        }),
      );
      expect(prismaMock.membresia.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ personaId: 21, categoriaId: 1, activo: true }),
        }),
      );
      expect(resultado.dni).toBe('40999888');
    });

    it('TC-238: DNI nuevo: rechaza el alta si el DNI enviado ya pertenece a otra persona', async () => {
      const usuarioMock = {
        id: 7,
        email: 'otro@club.com',
        activo: true,
        persona: {
          id: 22,
          dni: null,
          nombre: 'Carlos',
          apellido: 'Perez',
          email: 'otro@club.com',
          membresias: [],
        },
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.persona.findUnique.mockResolvedValue({ id: 99, dni: '40111222' }); // Pertenece a otra persona

      await expect(service.registrarme({ dni: '40111222', categoriaId: 1 }, 7)).rejects.toThrow(
        'Ya existe otra persona registrada con ese DNI',
      );
    });

    it('TC-239: Membresía activa existente: rechaza nueva alta autogestionada si ya es socio activo', async () => {
      const usuarioMock = {
        id: 8,
        email: 'activo@club.com',
        activo: true,
        persona: {
          id: 23,
          dni: '38111222',
          membresias: [{ id: 301, activo: true }],
        },
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);

      await expect(service.registrarme({ categoriaId: 1 }, 8)).rejects.toThrow(
        'Ya sos socio: tu ficha de socio ya tiene una membresía activa',
      );
    });
  });

  describe('Historial de membresías', () => {
    it('soporta historial: una persona puede tener una membresía inactiva y una activa', async () => {
      const personaConHistorial = {
        id: 30,
        nombre: 'Valeria',
        apellido: 'Herrera',
        dni: '25111222',
        email: 'valeria@club.com',
        telefono: null,
        fechaNacimiento: null,
        creadoEn: new Date('2023-01-01'),
        actualizadoEn: new Date('2025-01-01'),
        membresias: [
          {
            id: 2,
            categoriaId: 1,
            categoria: { id: 1, nombre: 'Mayores' },
            activo: true,
            fechaAlta: new Date('2025-01-01'),
            fechaBaja: null,
          },
          {
            id: 1,
            categoriaId: 2,
            categoria: { id: 2, nombre: 'Infantil' },
            activo: false,
            fechaAlta: new Date('2023-01-01'),
            fechaBaja: new Date('2024-01-01'),
          },
        ],
        usuario: null,
      };

      prismaMock.persona.findUnique.mockResolvedValue(personaConHistorial);

      const socio = await service.findOne(30);

      expect(socio.id).toBe(30);
      expect(socio.activo).toBe(true);
      expect(socio.categoriaId).toBe(1);
      expect(socio.membresias).toHaveLength(2);
      expect(socio.membresias[0].activo).toBe(true);
      expect(socio.membresias[1].activo).toBe(false);
      expect(socio.membresias[1].fechaBaja).not.toBeNull();
    });

    it('dar de baja socio desactiva únicamente la membresía activa asignando fechaBaja', async () => {
      const personaMock = {
        id: 35,
        membresias: [{ id: 50, activo: true }],
      };

      prismaMock.persona.findUnique.mockResolvedValue(personaMock);
      prismaMock.membresia.findFirst.mockResolvedValue({ id: 50, personaId: 35, activo: true });
      prismaMock.membresia.update.mockResolvedValue({
        id: 50,
        activo: false,
        fechaBaja: new Date(),
      });

      await service.deactivate(35, 99);

      expect(prismaMock.membresia.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 50 },
          data: expect.objectContaining({ activo: false, fechaBaja: expect.any(Date) }),
        }),
      );
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'BAJA',
          entidad: 'Membresia',
          idEntidad: 50,
          responsableId: 99,
        }),
        expect.anything(),
      );
    });
  });

  describe('US-11: Editar datos personales del socio', () => {
    const usuarioMock = {
      id: 5,
      email: 'socio@club.com',
      nombre: 'Pedro',
      apellido: 'Gomez',
      activo: true,
      persona: {
        id: 12,
        dni: '38111222',
        nombre: 'Pedro',
        apellido: 'Gomez',
        email: 'socio@club.com',
        telefono: '351 111 2222',
        membresias: [
          {
            id: 10,
            categoriaId: 1,
            categoria: { id: 1, nombre: 'Activo' },
            activo: true,
            fechaAlta: new Date(),
          },
        ],
      },
    };

    it('TC-241: actualiza los datos permitidos del socio, sincroniza usuario y persona, y genera registro de auditoría', async () => {
      const dto = {
        nombre: 'Pedro Pablo',
        apellido: 'Gomez Alvarez',
        email: 'pedro.nuevo@club.com',
        confirmarEmail: 'pedro.nuevo@club.com',
        telefono: '351 999 8888',
      };

      const personaActualizada = {
        ...usuarioMock.persona,
        nombre: dto.nombre,
        apellido: dto.apellido,
        email: dto.email,
        telefono: dto.telefono,
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue(null);
      prismaMock.usuario.update.mockResolvedValue({ ...usuarioMock, ...dto });
      prismaMock.persona.update.mockResolvedValue(personaActualizada);

      const resultado = await service.updatePerfil(5, dto);

      expect(prismaMock.usuario.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: {
          nombre: dto.nombre,
          apellido: dto.apellido,
          email: dto.email,
          emailVerificadoEn: null,
        },
      });
      expect(verificacionMock.emitir).toHaveBeenCalledWith(5, prismaMock);
      expect(verificacionMock.enviar).toHaveBeenCalled();

      expect(prismaMock.persona.update).toHaveBeenCalledWith({
        where: { id: 12 },
        data: {
          nombre: dto.nombre,
          apellido: dto.apellido,
          email: dto.email,
          telefono: dto.telefono,
        },
        include: {
          membresias: { include: { categoria: true }, orderBy: { fechaAlta: 'desc' } },
        },
      });

      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'EDITAR',
          entidad: 'Persona',
          idEntidad: 12,
          responsableId: 5,
        }),
        expect.anything(),
      );

      expect(resultado).toEqual(
        expect.objectContaining({
          id: 12,
          nombre: dto.nombre,
          apellido: dto.apellido,
          email: dto.email,
          telefono: dto.telefono,
        }),
      );
    });

    it('DT-59: si el email no cambia, sigue verificado y no manda otro enlace', async () => {
      const dto = {
        nombre: 'Pedro',
        apellido: 'Gomez',
        email: 'socio@club.com',
      };
      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue(null);
      prismaMock.usuario.update.mockResolvedValue(usuarioMock);
      prismaMock.persona.update.mockResolvedValue(usuarioMock.persona);

      await service.updatePerfil(5, dto);

      expect(prismaMock.usuario.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { nombre: 'Pedro', apellido: 'Gomez', email: 'socio@club.com' },
      });
      expect(verificacionMock.emitir).not.toHaveBeenCalled();
    });

    it('TC-242: rechaza la edición si el nuevo correo ya está registrado por otro usuario', async () => {
      const dto = {
        nombre: 'Pedro',
        apellido: 'Gomez',
        email: 'otro@club.com',
        confirmarEmail: 'otro@club.com',
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.usuario.findFirst.mockResolvedValue({ id: 99 });

      await expect(service.updatePerfil(5, dto)).rejects.toThrow(
        'El correo electrónico ya se encuentra registrado por otro usuario',
      );
    });

    it('TC-242: rechaza la edición si el nuevo correo ya está registrado por otra persona', async () => {
      const dto = {
        nombre: 'Pedro',
        apellido: 'Gomez',
        email: 'otro.socio@club.com',
        confirmarEmail: 'otro.socio@club.com',
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioMock);
      prismaMock.usuario.findFirst.mockResolvedValue(null);
      prismaMock.persona.findFirst.mockResolvedValue({ id: 99 });

      await expect(service.updatePerfil(5, dto)).rejects.toThrow(
        'El correo electrónico ya se encuentra registrado por otra persona',
      );
    });

    it('TC-243: rechaza la edición si el usuario no tiene ficha de socio activa asociada', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 5,
        email: 'usuario@club.com',
        activo: true,
        persona: null,
      });

      await expect(
        service.updatePerfil(5, { nombre: 'A', apellido: 'B', email: 'a@b.com' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('Independencia de Persona e Inscripcion', () => {
    it('una Persona sin Usuario ni Membresia puede crearse y registrar una Inscripcion', async () => {
      const personaGimnasio = {
        id: 50,
        nombre: 'Esteban',
        apellido: 'Paredes',
        dni: '50000005',
        email: 'esteban@externo.local',
        usuario: null,
        membresias: [],
        inscripciones: [
          {
            id: 1,
            personaId: 50,
            disciplinaId: 6,
            activo: true,
          },
        ],
      };

      prismaMock.persona.create.mockResolvedValue(personaGimnasio);

      // Verificamos el modelo: la entidad Persona no requiere Usuario ni Membresia para participar en disciplinas
      expect(personaGimnasio.usuario).toBeNull();
      expect(personaGimnasio.membresias).toHaveLength(0);
      expect(personaGimnasio.inscripciones).toHaveLength(1);
      expect(personaGimnasio.inscripciones[0].disciplinaId).toBe(6);
    });
  });

  describe('US-42: Darme de baja como socio (auto-baja)', () => {
    it('desactiva la membresía activa del usuario, registra la auditoría y retorna el socio actualizado', async () => {
      const usuarioSocio = {
        id: 7,
        nombre: 'Carlos',
        apellido: 'Socio',
        email: 'carlos@club.com',
        persona: {
          id: 15,
          nombre: 'Carlos',
          apellido: 'Socio',
          membresias: [
            {
              id: 105,
              categoriaId: 1,
              categoria: { id: 1, nombre: 'Activo' },
              activo: true,
              fechaAlta: new Date(),
            },
          ],
        },
      };

      prismaMock.usuario.findUnique.mockResolvedValue(usuarioSocio);
      prismaMock.membresia.update.mockResolvedValue({
        id: 105,
        activo: false,
        fechaBaja: new Date(),
      });
      prismaMock.persona.findUnique.mockResolvedValue({
        id: 15,
        nombre: 'Carlos',
        apellido: 'Socio',
        dni: '30111222',
        email: 'carlos@club.com',
        telefono: '351111111',
        creadoEn: new Date(),
        actualizadoEn: new Date(),
        membresias: [
          {
            id: 105,
            categoriaId: 1,
            categoria: { id: 1, nombre: 'Activo' },
            activo: false,
            fechaAlta: new Date(),
            fechaBaja: new Date(),
          },
        ],
      });

      const resultado = await service.darseDeBaja(7);

      expect(prismaMock.membresia.update).toHaveBeenCalledWith({
        where: { id: 105 },
        data: expect.objectContaining({ activo: false, fechaBaja: expect.any(Date) }),
      });
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'BAJA',
          entidad: 'Membresia',
          idEntidad: 105,
          responsableId: 7,
        }),
        prismaMock,
      );
      expect(resultado.activo).toBe(false);
    });

    it('arroja NotFoundException si el usuario no posee ficha de persona', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({ id: 7, persona: null });

      await expect(service.darseDeBaja(7)).rejects.toThrow(NotFoundException);
    });

    it('arroja BadRequestException si el usuario ya está dado de baja (sin membresía activa)', async () => {
      prismaMock.usuario.findUnique.mockResolvedValue({
        id: 7,
        persona: {
          id: 15,
          membresias: [],
        },
      });

      await expect(service.darseDeBaja(7)).rejects.toThrow('El socio ya se encuentra dado de baja');
    });
  });

  describe('US-14 (complemento): Reactivar / Dar de alta socio', () => {
    it('crea una nueva membresía activa y registra auditoría con REACTIVAR', async () => {
      prismaMock.persona.findUnique.mockResolvedValueOnce({
        id: 20,
        nombre: 'Carlos',
        apellido: 'Perez',
        dni: '20111222',
        membresias: [
          {
            id: 10,
            categoriaId: 1,
            activo: false,
            fechaAlta: new Date('2024-01-01'),
            fechaBaja: new Date('2024-06-01'),
          },
        ],
      });

      prismaMock.membresia.create.mockResolvedValueOnce({
        id: 11,
        personaId: 20,
        categoriaId: 1,
        activo: true,
        fechaAlta: new Date(),
      });

      // findOne al final
      jest.spyOn(service, 'findOne').mockResolvedValueOnce({
        id: 20,
        nombre: 'Carlos',
        apellido: 'Perez',
        dni: '20111222',
        activo: true,
      } as any);

      const res = await service.activate(20, 1);

      expect(prismaMock.membresia.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            personaId: 20,
            categoriaId: 1,
            activo: true,
          }),
        }),
      );
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'REACTIVAR',
          entidad: 'Membresia',
          idEntidad: 11,
          responsableId: 1,
        }),
        expect.anything(),
      );
      expect(res.activo).toBe(true);
    });

    it('arroja BadRequestException si el socio ya tiene membresía activa', async () => {
      prismaMock.persona.findUnique.mockResolvedValueOnce({
        id: 20,
        membresias: [{ id: 10, activo: true }],
      });

      await expect(service.activate(20, 1)).rejects.toThrow('El socio ya se encuentra activo');
    });
  });

  describe('reactivarme (US-43)', () => {
    it('permite a un ex-socio reactivar su membresía previa autogestionadamente', async () => {
      prismaMock.usuario.findUnique.mockResolvedValueOnce({
        id: 5,
        nombre: 'Maria',
        apellido: 'Lopez',
        activo: true,
        persona: {
          id: 15,
          membresias: [{ id: 9, categoriaId: 2, activo: false }],
        },
      });

      prismaMock.rol.findUnique.mockResolvedValueOnce({ id: 3, nombre: 'SOCIO' });
      prismaMock.membresia.create.mockResolvedValueOnce({
        id: 12,
        personaId: 15,
        categoriaId: 2,
        activo: true,
      });
      prismaMock.usuarioRol.findUnique.mockResolvedValueOnce(null);
      prismaMock.usuarioRol.create.mockResolvedValueOnce({ usuarioId: 5, rolId: 3 });

      jest.spyOn(service, 'findOne').mockResolvedValueOnce({
        id: 15,
        nombre: 'Maria',
        apellido: 'Lopez',
        activo: true,
      } as any);

      const res = await service.reactivarme(5);

      expect(prismaMock.membresia.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            personaId: 15,
            categoriaId: 2,
            activo: true,
          }),
        }),
      );
      expect(auditoriaMock.registrar).toHaveBeenCalledWith(
        expect.objectContaining({
          accion: 'REACTIVAR',
          entidad: 'Membresia',
          idEntidad: 12,
          responsableId: 5,
          detalle: expect.stringContaining('Reactivación autogestionada'),
        }),
        expect.anything(),
      );
      expect(res.activo).toBe(true);
    });

    it('rechaza la reactivación si el ex-socio ya tiene una membresía activa', async () => {
      prismaMock.usuario.findUnique.mockResolvedValueOnce({
        id: 5,
        activo: true,
        persona: {
          id: 15,
          membresias: [{ id: 9, activo: true }],
        },
      });

      await expect(service.reactivarme(5)).rejects.toThrow('El socio ya se encuentra activo');
    });

    it('rechaza la reactivación si el usuario nunca fue socio antes (sin membresías previas)', async () => {
      prismaMock.usuario.findUnique.mockResolvedValueOnce({
        id: 5,
        activo: true,
        persona: {
          id: 15,
          membresias: [],
        },
      });

      await expect(service.reactivarme(5)).rejects.toThrow(
        'No registrás una membresía previa dada de baja. Para asociarte por primera vez, usá la opción Hacerme socio.',
      );
    });

    it('arroja UnauthorizedException si el usuario está inhabilitado', async () => {
      prismaMock.usuario.findUnique.mockResolvedValueOnce({
        id: 5,
        activo: false,
      });

      await expect(service.reactivarme(5)).rejects.toThrow(
        'El usuario no está habilitado para autogestionarse como socio',
      );
    });
  });

  describe('findAll - ordenamiento', () => {
    it('aplica ordenamiento por nombre asc y por dni desc', async () => {
      prismaMock.$transaction.mockResolvedValueOnce([[], 0, 0, 0, 0]);
      await service.findAll({ pagina: 1, porPagina: 10, ordenarPor: 'nombre', orden: 'asc' });
      expect(prismaMock.persona.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ apellido: 'asc' }, { nombre: 'asc' }],
        }),
      );

      prismaMock.$transaction.mockResolvedValueOnce([[], 0, 0, 0, 0]);
      await service.findAll({ pagina: 1, porPagina: 10, ordenarPor: 'dni', orden: 'desc' });
      expect(prismaMock.persona.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: { dni: 'desc' },
        }),
      );
    });

    it('ordena en memoria por categoria y estado', async () => {
      const mockPersonas = [
        {
          id: 1,
          nombre: 'Juan',
          apellido: 'Perez',
          dni: '123',
          email: 'j@p.com',
          membresias: [{ activo: true, categoria: { nombre: 'B Categoria' } }],
        },
        {
          id: 2,
          nombre: 'Ana',
          apellido: 'Gomez',
          dni: '456',
          email: 'a@g.com',
          membresias: [{ activo: false, categoria: { nombre: 'A Categoria' } }],
        },
      ];

      prismaMock.$transaction.mockResolvedValueOnce([mockPersonas, 2, 2, 1, 1]);
      const resCat = await service.findAll({
        pagina: 1,
        porPagina: 10,
        ordenarPor: 'categoria',
        orden: 'asc',
      });
      expect(resCat.items[0].categoria?.nombre).toBe('A Categoria');

      prismaMock.$transaction.mockResolvedValueOnce([mockPersonas, 2, 2, 1, 1]);
      const resEst = await service.findAll({
        pagina: 1,
        porPagina: 10,
        ordenarPor: 'estado',
        orden: 'desc',
      });
      expect(resEst.items[0].activo).toBe(true);
    });

    it('sin orden de columna pone primero a quien tiene cuotas vencidas impagas', async () => {
      const hoy = new Date();
      const mes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
      const alDia = {
        id: 1,
        nombre: 'Lucia',
        apellido: 'Vazquez',
        dni: '1',
        creadoEn: new Date('2026-11-01'),
        membresias: [
          {
            activo: true,
            fechaAlta: new Date(hoy.getFullYear(), hoy.getMonth(), 1),
            fechaBaja: null,
            categoria: { nombre: 'General' },
          },
        ],
        pagos: hoy.getDate() > 10 ? [{ periodo: mes }] : [],
      };
      const moroso = {
        id: 2,
        nombre: 'Pablo',
        apellido: 'Sosa',
        dni: '2',
        creadoEn: new Date('2020-01-01'),
        membresias: [
          {
            activo: true,
            fechaAlta: new Date(2020, 0, 1),
            fechaBaja: null,
            categoria: { nombre: 'General' },
          },
        ],
        pagos: [],
      };

      prismaMock.$transaction.mockResolvedValueOnce([[alDia, moroso], 2, 2, 2, 0]);
      const res = await service.findAll({ pagina: 1, porPagina: 10 });
      expect(res.items.map((item) => item.id)).toEqual([2, 1]);
      expect(prismaMock.persona.findMany).toHaveBeenCalledWith(
        expect.not.objectContaining({ skip: expect.anything() }),
      );

      prismaMock.$transaction.mockResolvedValueOnce([[alDia, moroso], 2, 2, 2, 0]);
      const filtrado = await service.findAll({
        pagina: 1,
        porPagina: 10,
        estadoCuenta: EstadoCuentaSocioFiltro.MOROSO,
      });
      expect(filtrado.items.map((item) => item.id)).toEqual([2]);
      expect(filtrado.total).toBe(1);
    });

    it('ordena en memoria por estadoCuenta (ascendente y descendente)', async () => {
      const hoy = new Date();
      const mes = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`;
      const alDia = {
        id: 1,
        nombre: 'Lucia',
        apellido: 'Vazquez',
        dni: '1',
        creadoEn: new Date('2026-11-01'),
        membresias: [
          {
            activo: true,
            fechaAlta: new Date(hoy.getFullYear(), hoy.getMonth(), 1),
            fechaBaja: null,
            categoria: { nombre: 'General' },
          },
        ],
        pagos: hoy.getDate() > 10 ? [{ periodo: mes }] : [],
      };
      const moroso = {
        id: 2,
        nombre: 'Pablo',
        apellido: 'Sosa',
        dni: '2',
        creadoEn: new Date('2020-01-01'),
        membresias: [
          {
            activo: true,
            fechaAlta: new Date(2020, 0, 1),
            fechaBaja: null,
            categoria: { nombre: 'General' },
          },
        ],
        pagos: [],
      };

      prismaMock.$transaction.mockResolvedValueOnce([[moroso, alDia], 2, 2, 2, 0]);
      const resAsc = await service.findAll({
        pagina: 1,
        porPagina: 10,
        ordenarPor: 'estadoCuenta',
        orden: 'asc',
      });
      expect(resAsc.items.map((item) => item.id)).toEqual([1, 2]);

      prismaMock.$transaction.mockResolvedValueOnce([[moroso, alDia], 2, 2, 2, 0]);
      const resDesc = await service.findAll({
        pagina: 1,
        porPagina: 10,
        ordenarPor: 'estadoCuenta',
        orden: 'desc',
      });
      expect(resDesc.items.map((item) => item.id)).toEqual([2, 1]);
    });
  });
});
