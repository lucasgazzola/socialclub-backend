import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';
import { PrismaService } from '../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { AutorizacionService } from '../autorizacion/autorizacion.service';
import type { ActualizarPermisosUsuarioDto } from '../autorizacion/dto/actualizar-permisos.dto';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { GetUsuariosQueryDto } from './dto/get-usuarios-query.dto';
import {
  EnlaceEmitido,
  VerificacionEmailService,
} from '../verificacion-email/verificacion-email.service';

/** DT-42: único rol que puede tener disciplinas a cargo. */
const ROL_DELEGADO = 'DELEGADO';

/** Campos que se exponen del usuario (nunca el passwordHash). */
const SELECT_PUBLICO = {
  id: true,
  email: true,
  nombre: true,
  apellido: true,
  activo: true,
  emailVerificadoEn: true,
  ultimoLogin: true,
  creadoEn: true,
  actualizadoEn: true,
  personaId: true,
  persona: { select: { dni: true } },
  roles: { select: { rol: { select: { id: true, nombre: true } } } },
  disciplinasDelegadas: {
    select: { disciplina: { select: { id: true, nombre: true } } },
    orderBy: { disciplina: { nombre: 'asc' } },
  },
} satisfies Prisma.UsuarioSelect;

type UsuarioPublico = Prisma.UsuarioGetPayload<{ select: typeof SELECT_PUBLICO }>;

/** Selección enriquecida para la vista de detalle de usuario (`GET /usuarios/:id`). */
const SELECT_DETALLE = {
  ...SELECT_PUBLICO,
  persona: {
    select: {
      dni: true,
      telefono: true,
      membresias: {
        where: { activo: true },
        orderBy: { fechaAlta: 'desc' as const },
        take: 1,
        select: {
          id: true,
          fechaAlta: true,
          categoria: { select: { nombre: true } },
        },
      },
    },
  },
  roles: { select: { rol: { select: { id: true, nombre: true, descripcion: true } } } },
} satisfies Prisma.UsuarioSelect;

type UsuarioDetalle = Prisma.UsuarioGetPayload<{ select: typeof SELECT_DETALLE }>;

@Injectable()
export class UsuariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly verificacion: VerificacionEmailService,
    private readonly autorizacion: AutorizacionService,
  ) {}

  private aUsuarioDto(usuario: UsuarioPublico | null) {
    if (!usuario) return null;
    const { persona, disciplinasDelegadas, ...resto } = usuario;
    return {
      ...resto,
      // DT-54: pendiente hasta que la persona use el enlace del email.
      emailVerificado: !!resto.emailVerificadoEn,
      dni: persona?.dni ?? null,
      disciplinas: (disciplinasDelegadas ?? []).map((d) => d.disciplina),
    };
  }

  /**
   * US-01: Registrar usuario administrativo.
   *
   * Puede pasar que el DNI ya corresponda a una Persona existente en el
   * sistema (por ejemplo, alguien cargado antes como socio o participante de
   * una inscripción, que todavía no tiene cuenta de acceso). En ese caso no
   * hay que rechazar el alta: hay que reutilizar esa Persona y solo crear el
   * Usuario nuevo sobre ella. Únicamente se rechaza si esa Persona YA tiene
   * un Usuario asociado (ahí sí sería un usuario duplicado).
   *
   * DT-54: el usuario nace sin contraseña y pendiente de verificación. Le
   * llega un enlace por email para elegir su contraseña (vence en 24 h).
   */
  async create(dto: CreateUsuarioDto, responsableId: number) {
    const email = dto.email.trim().toLowerCase();
    const dni = dto.dni.trim();

    const personaExistente = await this.prisma.persona.findUnique({ where: { dni } });

    if (personaExistente) {
      const usuarioExistente = await this.prisma.usuario.findUnique({
        where: { personaId: personaExistente.id },
      });
      if (usuarioExistente) {
        throw new ConflictException(
          'Ya existe un usuario administrativo asociado a esa persona (mismo DNI).',
        );
      }
    }

    // Si vamos a reutilizar una Persona existente, la excluimos de la
    // validación de unicidad: no tiene sentido que choque contra sí misma.
    await this.validarUnicidad({ email, dni }, undefined, personaExistente?.id);

    const rolesIds = await this.resolverRoles(dto.roles);
    const disciplinasIds = await this.resolverDisciplinas(dto.roles, dto.disciplinasIds);
    let usuario;
    let enlace: EnlaceEmitido;
    try {
      usuario = await this.prisma.$transaction(async (tx) => {
        let persona;

        if (personaExistente) {
          // Reutilizamos la Persona y actualizamos sus datos de contacto con
          // lo que acaba de cargar el administrador, para no dejar el
          // registro desactualizado respecto del alta anterior.
          persona = await tx.persona.update({
            where: { id: personaExistente.id },
            data: {
              nombre: dto.nombre,
              apellido: dto.apellido,
              email,
            },
          });
        } else {
          persona = await tx.persona.create({
            data: {
              nombre: dto.nombre,
              apellido: dto.apellido,
              dni,
              email,
            },
          });
        }

        const creado = await tx.usuario.create({
          data: {
            email,
            nombre: dto.nombre,
            apellido: dto.apellido,
            personaId: persona.id,
            roles: { create: rolesIds.map((rolId) => ({ rolId })) },
            disciplinasDelegadas: {
              create: disciplinasIds.map((disciplinaId) => ({ disciplinaId })),
            },
          },
          select: SELECT_PUBLICO,
        });
        enlace = await this.verificacion.emitir(creado.id, tx);
        return creado;
      });
    } catch (error) {
      // Defensa ante una condición de carrera: dos altas simultáneas con el
      // mismo DNI/email podrían pasar ambas la validación previa.
      if (error instanceof PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya existe otro usuario o persona con ese DNI o correo');
      }
      throw error;
    }

    await this.auditoria.registrar({
      accion: 'CREAR',
      entidad: 'Usuario',
      idEntidad: usuario.id,
      responsableId,
    });

    await this.verificacion.enviar(enlace!, responsableId);

    return this.aUsuarioDto(usuario);
  }

  /** DT-54: el administrador reenvía el enlace a un usuario pendiente. */
  reenviarVerificacion(id: number, responsableId: number) {
    return this.verificacion.reenviar(id, responsableId);
  }

  async findAll(query: GetUsuariosQueryDto = new GetUsuariosQueryDto()) {
    const {
      busqueda,
      rolId,
      estado,
      pagina = 1,
      porPagina = 10,
      ordenarPor,
      orden = 'asc',
    } = query;
    const whereBase: Prisma.UsuarioWhereInput = {};

    if (busqueda) {
      const terminos = busqueda.trim().split(/\s+/);
      whereBase.AND = terminos.map((t) => ({
        OR: [
          { nombre: { contains: t, mode: 'insensitive' } },
          { apellido: { contains: t, mode: 'insensitive' } },
          // El buscador promete DNI; el email ayuda a ubicar una cuenta puntual.
          { persona: { dni: { contains: t } } },
          { email: { contains: t, mode: 'insensitive' } },
        ],
      }));
    }

    if (rolId) {
      whereBase.roles = {
        some: {
          rolId,
        },
      };
    }

    const whereActivos: Prisma.UsuarioWhereInput = { ...whereBase, activo: true };
    const whereInactivos: Prisma.UsuarioWhereInput = { ...whereBase, activo: false };

    let where: Prisma.UsuarioWhereInput = whereBase;
    if (estado === 'activos') {
      where = whereActivos;
    } else if (estado === 'inactivos') {
      where = whereInactivos;
    }

    const direccion: 'asc' | 'desc' = orden?.toLowerCase() === 'desc' ? 'desc' : 'asc';
    let orderBy: Prisma.UsuarioOrderByWithRelationInput | Prisma.UsuarioOrderByWithRelationInput[];

    if (!ordenarPor) {
      orderBy = [{ apellido: 'asc' }, { nombre: 'asc' }];
    } else {
      switch (ordenarPor.toLowerCase()) {
        case 'dni':
          orderBy = { persona: { dni: direccion } };
          break;
        case 'email':
          orderBy = { email: direccion };
          break;
        case 'estado':
        case 'activo':
          orderBy = { activo: direccion };
          break;
        case 'fecha':
        case 'creadoen':
          orderBy = { creadoEn: direccion };
          break;
        case 'roles':
          orderBy = { roles: { _count: direccion } };
          break;
        case 'nombre':
        case 'usuario':
        default:
          orderBy = [{ nombre: direccion }, { apellido: direccion }];
          break;
      }
    }

    const [items, total, totalTodos, totalActivos, totalInactivos] = await this.prisma.$transaction(
      [
        this.prisma.usuario.findMany({
          where,
          select: SELECT_PUBLICO,
          orderBy,
          skip: (pagina - 1) * porPagina,
          take: porPagina,
        }),
        this.prisma.usuario.count({ where }),
        this.prisma.usuario.count({ where: whereBase }),
        this.prisma.usuario.count({ where: whereActivos }),
        this.prisma.usuario.count({ where: whereInactivos }),
      ],
    );

    let resultadoItems = items.map((u) => this.aUsuarioDto(u as UsuarioPublico));

    if (ordenarPor?.toLowerCase() === 'roles') {
      resultadoItems = resultadoItems.sort((a, b) => {
        const rolA = (a?.roles ?? [])
          .map((r: { rol?: { nombre?: string } }) => r.rol?.nombre ?? '')
          .sort()
          .join(', ');
        const rolB = (b?.roles ?? [])
          .map((r: { rol?: { nombre?: string } }) => r.rol?.nombre ?? '')
          .sort()
          .join(', ');
        return direccion === 'asc' ? rolA.localeCompare(rolB) : rolB.localeCompare(rolA);
      });
    }

    return {
      items: resultadoItems,
      total,
      pagina,
      porPagina,
      counts: {
        todos: totalTodos,
        activos: totalActivos,
        inactivos: totalInactivos,
      },
    };
  }

  async findOne(id: number) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: SELECT_DETALLE,
    });
    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const [{ permisos, resumenPermisos }, registrosAuditoria] = await Promise.all([
      this.autorizacion.obtenerPermisosDetallados(id),
      this.auditoria.listarPorEntidad('Usuario', id, 5),
    ]);

    const { persona, disciplinasDelegadas, ...resto } = usuario as UsuarioDetalle;
    const membresia = persona?.membresias?.[0] ?? null;

    return {
      ...resto,
      emailVerificado: !!resto.emailVerificadoEn,
      dni: persona?.dni ?? null,
      telefono: persona?.telefono ?? null,
      membresiaActiva: membresia
        ? {
            id: membresia.id,
            categoria: membresia.categoria.nombre,
            fechaAlta: membresia.fechaAlta,
          }
        : null,
      disciplinas: (disciplinasDelegadas ?? []).map((d) => d.disciplina),
      permisos,
      resumenPermisos,
      actividadReciente: (registrosAuditoria ?? []).map((r) => ({
        id: r.id,
        accion: r.accion,
        detalle: r.detalle ?? null,
        fechaHora: r.fechaHora,
        responsable: r.responsable ?? null,
      })),
    };
  }

  /** Decisión 0011: catálogo completo de permisos configurables. */
  listarCatalogoPermisos() {
    return this.autorizacion.listarCatalogo();
  }

  /** Decisión 0011: actualiza overrides de permisos efectivos del usuario. */
  actualizarPermisos(id: number, dto: ActualizarPermisosUsuarioDto, responsableId: number) {
    return this.autorizacion.actualizarPermisosUsuario(id, dto, responsableId);
  }

  /** Decisión 0011: elimina todos los overrides del usuario para volver a su rol base. */
  restablecerPermisos(id: number, responsableId: number) {
    return this.autorizacion.restablecerPermisosDeRol(id, responsableId);
  }

  /** US-02: Editar usuario administrativo */
  async update(id: number, dto: UpdateUsuarioDto, responsableId: number) {
    const usuarioExistente = await this.prisma.usuario.findUnique({
      where: { id },
      include: {
        persona: true,
        roles: { select: { rol: { select: { nombre: true } } } },
        _count: { select: { disciplinasDelegadas: true } },
      },
    });
    if (!usuarioExistente) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const email = dto.email?.trim().toLowerCase();
    const dni = dto.dni?.trim();
    const emailCambio = Boolean(email) && email !== usuarioExistente.email.trim().toLowerCase();
    if (emailCambio) {
      const confirmado = dto.confirmarEmail?.trim().toLowerCase();
      if (!confirmado) throw new BadRequestException('Confirmá el email.');
      if (confirmado !== email) throw new BadRequestException('Los emails no coinciden.');
    }

    // Nota: acá SÍ se mantiene la validación estricta de DNI/email (sin
    // excepción para personas sin usuario). Editar el DNI de un usuario
    // existente para que coincida con el de otra Persona huérfana implicaría
    // "adoptar" esa identidad en silencio, algo que merece un flujo explícito
    // de vinculación y no un efecto secundario de esta edición.
    if (email || dni) {
      await this.validarUnicidad({ email, dni }, id, usuarioExistente.personaId);
    }

    const data: Prisma.UsuarioUpdateInput = {};
    if (dto.nombre) data.nombre = dto.nombre;
    if (dto.apellido) data.apellido = dto.apellido;
    if (email) data.email = email;
    if (emailCambio) data.emailVerificadoEn = null;
    // DT-42: las disciplinas se validan contra los roles con los que queda el
    // usuario. Si deja de ser delegado, pierde las disciplinas a cargo.
    const rolesFinales = dto.roles ?? usuarioExistente.roles.map((r) => r.rol.nombre);
    if (dto.disciplinasIds !== undefined) {
      const disciplinasIds = await this.resolverDisciplinas(rolesFinales, dto.disciplinasIds);
      data.disciplinasDelegadas = {
        deleteMany: {},
        create: disciplinasIds.map((disciplinaId) => ({ disciplinaId })),
      };
    } else if (
      !rolesFinales.includes(ROL_DELEGADO) &&
      usuarioExistente._count.disciplinasDelegadas > 0
    ) {
      data.disciplinasDelegadas = { deleteMany: {} };
    }

    if (dto.roles) {
      const rolesIds = await this.resolverRoles(dto.roles);
      await this.prisma.usuarioRol.deleteMany({ where: { usuarioId: id } });
      data.roles = { create: rolesIds.map((rolId) => ({ rolId })) };
    }

    const { usuario, enlace } = await this.prisma.$transaction(async (tx) => {
      if (dni || dto.nombre || dto.apellido || email) {
        await tx.persona.update({
          where: { id: usuarioExistente.personaId },
          data: {
            ...(dni ? { dni } : {}),
            ...(dto.nombre ? { nombre: dto.nombre } : {}),
            ...(dto.apellido ? { apellido: dto.apellido } : {}),
            ...(email ? { email } : {}),
          },
        });
      }

      const actualizado = await tx.usuario.update({
        where: { id },
        data,
        select: SELECT_PUBLICO,
      });
      const enlaceEmitido = emailCambio ? await this.verificacion.emitir(id, tx) : null;
      return { usuario: actualizado, enlace: enlaceEmitido };
    });

    if (enlace) await this.verificacion.enviar(enlace, responsableId);

    await this.auditoria.registrar({
      accion: 'EDITAR',
      entidad: 'Usuario',
      idEntidad: id,
      responsableId,
    });

    this.autorizacion.invalidarCacheUsuario(id);

    return this.aUsuarioDto(usuario);
  }

  /** US-03: Dar de baja (baja lógica; nunca se elimina físicamente). */
  async deactivate(id: number, responsableId: number) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: { id: true, activo: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (!usuario.activo) {
      throw new BadRequestException('El usuario ya está inactivo');
    }

    const actualizado = await this.prisma.usuario.update({
      where: { id },
      data: { activo: false },
      select: SELECT_PUBLICO,
    });

    await this.auditoria.registrar({
      accion: 'BAJA',
      entidad: 'Usuario',
      idEntidad: id,
      responsableId,
    });

    this.autorizacion.invalidarCacheUsuario(id);

    return this.aUsuarioDto(actualizado);
  }

  /** US-03 (complemento): Reactivar un usuario previamente dado de baja. */
  async activate(id: number, responsableId: number) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id },
      select: { id: true, activo: true },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    if (usuario.activo) {
      throw new BadRequestException('El usuario ya está activo');
    }

    const actualizado = await this.prisma.usuario.update({
      where: { id },
      data: { activo: true },
      select: SELECT_PUBLICO,
    });

    await this.auditoria.registrar({
      accion: 'REACTIVAR',
      entidad: 'Usuario',
      idEntidad: id,
      responsableId,
    });

    this.autorizacion.invalidarCacheUsuario(id);

    return this.aUsuarioDto(actualizado);
  }

  /** Traduce nombres de rol a sus ids, validando que todos existan. */
  private async resolverRoles(nombres: string[]): Promise<number[]> {
    const roles = await this.prisma.rol.findMany({ where: { nombre: { in: nombres } } });
    if (roles.length !== nombres.length) {
      throw new NotFoundException('Uno o más roles indicados no existen');
    }
    return roles.map((rol) => rol.id);
  }

  /**
   * DT-42: valida las disciplinas a cargo. Solo un delegado puede tenerlas, y
   * tienen que existir y estar activas.
   */
  private async resolverDisciplinas(roles: string[], ids: number[] = []): Promise<number[]> {
    if (!ids.length) return [];
    if (!roles.includes(ROL_DELEGADO)) {
      throw new BadRequestException(
        'Solo los usuarios con rol DELEGADO pueden tener disciplinas a cargo.',
      );
    }
    const disciplinas = await this.prisma.disciplina.findMany({
      where: { id: { in: ids }, activo: true },
      select: { id: true },
    });
    if (disciplinas.length !== new Set(ids).size) {
      throw new NotFoundException('Una o más disciplinas indicadas no existen o están inactivas');
    }
    return disciplinas.map((d) => d.id);
  }

  private async validarUnicidad(
    datos: { email?: string; dni?: string },
    excluirUsuarioId?: number,
    excluirPersonaId?: number,
  ) {
    if (datos.email) {
      const existenteUsuario = await this.prisma.usuario.findFirst({
        where: {
          email: datos.email,
          ...(excluirUsuarioId ? { id: { not: excluirUsuarioId } } : {}),
        },
        select: { id: true },
      });

      if (existenteUsuario) {
        throw new ConflictException('Ya existe otro usuario con ese email');
      }

      const existentePersona = await this.prisma.persona.findFirst({
        where: {
          email: datos.email,
          ...(excluirPersonaId ? { id: { not: excluirPersonaId } } : {}),
        },
        select: { id: true },
      });

      if (existentePersona) {
        throw new ConflictException('Ya existe una persona con ese email');
      }
    }

    if (datos.dni) {
      const existentePersona = await this.prisma.persona.findFirst({
        where: {
          dni: datos.dni,
          ...(excluirPersonaId ? { id: { not: excluirPersonaId } } : {}),
        },
        select: { id: true },
      });

      if (existentePersona) {
        throw new ConflictException('Ya existe otra persona con ese DNI');
      }
    }
  }
}
