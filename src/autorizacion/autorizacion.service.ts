import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { EfectoPermiso } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { PERMISO_GESTION_USUARIOS, type CodigoPermiso } from './catalogo-permisos';
import {
  calcularDeltaOverrides,
  formatearDetalleAuditoriaPermisos,
  resolverPermisosEfectivos,
  type OverrideUsuarioInput,
  type PermisoCatalogoItem,
  type PermisoPorRolInput,
  type PermisoResuelto,
  type ResumenPermisos,
} from './resolver-permisos';
import type { ActualizarPermisosUsuarioDto } from './dto/actualizar-permisos.dto';

const CACHE_TTL_MS = 30_000;

interface EntradaCachePermisos {
  efectivos: Set<CodigoPermiso>;
  expiraEn: number;
}

export interface PermisosUsuarioDetallados {
  permisos: PermisoResuelto[];
  resumenPermisos: ResumenPermisos;
}

/**
 * Módulo profundo de autorización (Decisión 0011).
 *
 * Encapsula la resolución determinística de permisos efectivos (roles + overrides
 * PERMITIR/DENEGAR), caché de TTL corto con invalidación explícita, invariantes
 * anti-bloqueo institucional y auditoría atómica.
 */
@Injectable()
export class AutorizacionService {
  private readonly cache = new Map<number, EntradaCachePermisos>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Devuelve el catálogo completo de permisos ordenados por módulo y orden. */
  async listarCatalogo(): Promise<PermisoCatalogoItem[]> {
    return this.prisma.permiso.findMany({
      select: {
        id: true,
        codigo: true,
        nombre: true,
        modulo: true,
        descripcion: true,
        orden: true,
      },
      orderBy: [{ orden: 'asc' }, { codigo: 'asc' }],
    });
  }

  /**
   * Resuelve los códigos de permiso efectivos de un usuario para verificación en
   * guards y `/auth/me`. Si el usuario no existe o está inactivo, devuelve vacío.
   */
  async obtenerPermisosEfectivos(usuarioId: number): Promise<Set<CodigoPermiso>> {
    const ahora = Date.now();
    const enCache = this.cache.get(usuarioId);
    if (enCache && enCache.expiraEn > ahora) {
      return new Set(enCache.efectivos);
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: {
        activo: true,
        roles: {
          select: {
            rol: {
              select: {
                nombre: true,
                permisos: { select: { permiso: { select: { codigo: true } } } },
              },
            },
          },
        },
        permisos: {
          select: {
            efecto: true,
            permiso: { select: { codigo: true } },
          },
        },
      },
    });

    const efectivos = new Set<CodigoPermiso>();
    if (usuario?.activo) {
      for (const ur of usuario.roles) {
        for (const rp of ur.rol.permisos) {
          efectivos.add(rp.permiso.codigo as CodigoPermiso);
        }
      }
      for (const ov of usuario.permisos) {
        if (ov.efecto === 'PERMITIR') {
          efectivos.add(ov.permiso.codigo as CodigoPermiso);
        }
      }
      for (const ov of usuario.permisos) {
        if (ov.efecto === 'DENEGAR') {
          efectivos.delete(ov.permiso.codigo as CodigoPermiso);
        }
      }
    }

    this.cache.set(usuarioId, {
      efectivos,
      expiraEn: ahora + CACHE_TTL_MS,
    });

    return new Set(efectivos);
  }

  /**
   * Resuelve el catálogo completo para un usuario con estado efectivo, origen
   * (`ROL`, `CONCEDIDO`, `DENEGADO`, `NINGUNO`) y resumen de personalizaciones.
   */
  async obtenerPermisosDetallados(usuarioId: number): Promise<PermisosUsuarioDetallados> {
    const { resultado } = await this.cargarEstadoPermisosUsuario(usuarioId);
    return {
      permisos: resultado.permisos,
      resumenPermisos: resultado.resumen,
    };
  }

  /**
   * Actualiza los permisos efectivos de un usuario almacenando solo el delta
   * mínimo respecto a sus roles, validando invariantes anti-bloqueo y dejando
   * constancia atómica en la auditoría inalterable.
   */
  async actualizarPermisosUsuario(
    usuarioId: number,
    dto: ActualizarPermisosUsuarioDto,
    responsableId: number,
  ): Promise<PermisosUsuarioDetallados> {
    const codigosSolicitados = dto.cambios.map((c) => c.codigo);
    if (new Set(codigosSolicitados).size !== codigosSolicitados.length) {
      throw new BadRequestException('No podés repetir el mismo código de permiso en la solicitud');
    }

    const { usuarioActivo, catalogo, permisosPorRol, overrides, resultado } =
      await this.cargarEstadoPermisosUsuario(usuarioId);

    const catalogoPorCodigo = new Map(catalogo.map((p) => [p.codigo, p]));
    for (const cambio of dto.cambios) {
      if (!catalogoPorCodigo.has(cambio.codigo)) {
        throw new BadRequestException(`El permiso "${cambio.codigo}" no existe en el catálogo`);
      }
    }

    const heredadosSet = new Set(permisosPorRol.map((p) => p.codigoPermiso));
    const delta = calcularDeltaOverrides(heredadosSet, dto.cambios);

    // Simular el estado resultante para validar invariantes y armar el diff de auditoría.
    const overridesSimulados = new Map<string, EfectoPermiso>(
      overrides.map((o) => [o.codigoPermiso, o.efecto]),
    );
    for (const codigo of delta.eliminaciones) {
      overridesSimulados.delete(codigo);
    }
    for (const { codigo, efecto } of delta.upserts) {
      overridesSimulados.set(codigo, efecto);
    }

    const resultadoDespues = resolverPermisosEfectivos(
      catalogo,
      permisosPorRol,
      Array.from(overridesSimulados.entries()).map(([codigoPermiso, efecto]) => ({
        codigoPermiso,
        efecto,
      })),
    );

    const teniaGestion = resultado.efectivos.has(PERMISO_GESTION_USUARIOS);
    const mantieneGestion = resultadoDespues.efectivos.has(PERMISO_GESTION_USUARIOS);

    if (teniaGestion && !mantieneGestion) {
      await this.validarNoBloqueoInstitucional(usuarioId, responsableId, usuarioActivo);
    }

    const detalleAuditoria = formatearDetalleAuditoriaPermisos(
      resultado.efectivos,
      resultadoDespues.efectivos,
    );

    const idsAEliminar = delta.eliminaciones
      .map((codigo) => catalogoPorCodigo.get(codigo)?.id)
      .filter((id): id is number => id !== undefined);

    await this.prisma.$transaction(async (tx) => {
      if (idsAEliminar.length > 0) {
        await tx.usuarioPermiso.deleteMany({
          where: {
            usuarioId,
            permisoId: { in: idsAEliminar },
          },
        });
      }

      for (const { codigo, efecto } of delta.upserts) {
        const permisoId = catalogoPorCodigo.get(codigo)!.id;
        await tx.usuarioPermiso.upsert({
          where: { usuarioId_permisoId: { usuarioId, permisoId } },
          update: { efecto, asignadoPorId: responsableId },
          create: { usuarioId, permisoId, efecto, asignadoPorId: responsableId },
        });
      }

      if (detalleAuditoria) {
        await this.auditoria.registrar(
          {
            accion: 'EDITAR',
            entidad: 'Usuario',
            idEntidad: usuarioId,
            responsableId,
            detalle: detalleAuditoria,
          },
          tx,
        );
      }
    });

    this.invalidarCacheUsuario(usuarioId);

    return {
      permisos: resultadoDespues.permisos,
      resumenPermisos: resultadoDespues.resumen,
    };
  }

  /**
   * Elimina todos los overrides personalizados de un usuario para que vuelva a
   * heredar exactamente los permisos definidos por sus roles.
   */
  async restablecerPermisosDeRol(
    usuarioId: number,
    responsableId: number,
  ): Promise<PermisosUsuarioDetallados> {
    const { usuarioActivo, catalogo, permisosPorRol, overrides, resultado } =
      await this.cargarEstadoPermisosUsuario(usuarioId);

    const resultadoBase = resolverPermisosEfectivos(catalogo, permisosPorRol, []);

    const teniaGestion = resultado.efectivos.has(PERMISO_GESTION_USUARIOS);
    const mantieneGestion = resultadoBase.efectivos.has(PERMISO_GESTION_USUARIOS);

    if (teniaGestion && !mantieneGestion) {
      await this.validarNoBloqueoInstitucional(usuarioId, responsableId, usuarioActivo);
    }

    if (overrides.length > 0) {
      await this.prisma.$transaction(async (tx) => {
        await tx.usuarioPermiso.deleteMany({ where: { usuarioId } });
        await this.auditoria.registrar(
          {
            accion: 'EDITAR',
            entidad: 'Usuario',
            idEntidad: usuarioId,
            responsableId,
            detalle: 'Permisos restablecidos a los valores predeterminados de sus roles',
          },
          tx,
        );
      });
    }

    this.invalidarCacheUsuario(usuarioId);

    return {
      permisos: resultadoBase.permisos,
      resumenPermisos: resultadoBase.resumen,
    };
  }

  /** Invalida la caché de permisos efectivos de un usuario puntual. */
  invalidarCacheUsuario(usuarioId: number): void {
    this.cache.delete(usuarioId);
  }

  /** Invalida la caché de todos los usuarios (útil en tests o cambios masivos). */
  invalidarCacheGlobal(): void {
    this.cache.clear();
  }

  private async cargarEstadoPermisosUsuario(usuarioId: number) {
    const [usuario, catalogo] = await Promise.all([
      this.prisma.usuario.findUnique({
        where: { id: usuarioId },
        select: {
          id: true,
          activo: true,
          roles: {
            select: {
              rol: {
                select: {
                  nombre: true,
                  permisos: { select: { permiso: { select: { codigo: true } } } },
                },
              },
            },
          },
          permisos: {
            select: {
              efecto: true,
              permiso: { select: { codigo: true } },
            },
          },
        },
      }),
      this.listarCatalogo(),
    ]);

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const permisosPorRol: PermisoPorRolInput[] = [];
    for (const ur of usuario.roles) {
      for (const rp of ur.rol.permisos) {
        permisosPorRol.push({
          rolNombre: ur.rol.nombre,
          codigoPermiso: rp.permiso.codigo,
        });
      }
    }

    const overrides: OverrideUsuarioInput[] = usuario.permisos.map((ov) => ({
      codigoPermiso: ov.permiso.codigo,
      efecto: ov.efecto,
    }));

    const resultado = resolverPermisosEfectivos(catalogo, permisosPorRol, overrides);

    return {
      usuarioActivo: usuario.activo,
      catalogo,
      permisosPorRol,
      overrides,
      resultado,
    };
  }

  private async validarNoBloqueoInstitucional(
    usuarioId: number,
    responsableId: number,
    usuarioActivo: boolean,
  ): Promise<void> {
    if (usuarioId === responsableId) {
      throw new BadRequestException(
        'No podés revocarte el permiso de gestionar usuarios a vos mismo',
      );
    }

    if (!usuarioActivo) return;

    const otrosGestoresActivos = await this.prisma.usuario.count({
      where: {
        id: { not: usuarioId },
        activo: true,
        OR: [
          {
            permisos: {
              some: {
                efecto: 'PERMITIR',
                permiso: { codigo: PERMISO_GESTION_USUARIOS },
              },
            },
          },
          {
            roles: {
              some: {
                rol: {
                  permisos: {
                    some: { permiso: { codigo: PERMISO_GESTION_USUARIOS } },
                  },
                },
              },
            },
            NOT: {
              permisos: {
                some: {
                  efecto: 'DENEGAR',
                  permiso: { codigo: PERMISO_GESTION_USUARIOS },
                },
              },
            },
          },
        ],
      },
    });

    if (otrosGestoresActivos === 0) {
      throw new ConflictException(
        'Debe permanecer al menos un usuario activo con permiso para gestionar usuarios',
      );
    }
  }
}
