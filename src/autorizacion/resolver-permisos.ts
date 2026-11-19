import type { EfectoPermiso } from '@prisma/client';
import type { CodigoPermiso } from './catalogo-permisos';

export type OrigenPermiso = 'ROL' | 'CONCEDIDO' | 'DENEGADO' | 'NINGUNO';

export interface PermisoCatalogoItem {
  id: number;
  codigo: string;
  nombre: string;
  modulo: string;
  descripcion: string | null;
  orden: number;
}

export interface PermisoPorRolInput {
  rolNombre: string;
  codigoPermiso: string;
}

export interface OverrideUsuarioInput {
  codigoPermiso: string;
  efecto: EfectoPermiso;
}

export interface PermisoResuelto {
  codigo: string;
  nombre: string;
  modulo: string;
  descripcion: string | null;
  concedido: boolean;
  origen: OrigenPermiso;
  heredadoDeRoles: string[];
}

export interface ResumenPermisos {
  total: number;
  concedidos: number;
  personalizados: number;
}

export interface ResultadoResolucionPermisos {
  efectivos: Set<CodigoPermiso>;
  permisos: PermisoResuelto[];
  resumen: ResumenPermisos;
}

/**
 * Núcleo puro de resolución RBAC + Overrides (Decisión 0011).
 *
 * Precedencia determinística:
 *   DENEGAR explícito > PERMITIR explícito > heredado por Rol > no concedido.
 */
export function resolverPermisosEfectivos(
  catalogo: readonly PermisoCatalogoItem[],
  permisosPorRol: readonly PermisoPorRolInput[],
  overrides: readonly OverrideUsuarioInput[],
): ResultadoResolucionPermisos {
  const rolesPorCodigo = new Map<string, Set<string>>();
  for (const item of permisosPorRol) {
    const set = rolesPorCodigo.get(item.codigoPermiso) ?? new Set<string>();
    set.add(item.rolNombre);
    rolesPorCodigo.set(item.codigoPermiso, set);
  }

  const overridesPorCodigo = new Map<string, EfectoPermiso>();
  for (const ov of overrides) {
    overridesPorCodigo.set(ov.codigoPermiso, ov.efecto);
  }

  const efectivos = new Set<CodigoPermiso>();
  const permisos: PermisoResuelto[] = [];
  let personalizados = 0;

  for (const item of catalogo) {
    const heredadoDeRoles = Array.from(rolesPorCodigo.get(item.codigo) ?? []).sort();
    const heredado = heredadoDeRoles.length > 0;
    const override = overridesPorCodigo.get(item.codigo);

    let concedido: boolean;
    let origen: OrigenPermiso;

    if (override === 'DENEGAR') {
      concedido = false;
      origen = 'DENEGADO';
      if (heredado) personalizados += 1;
    } else if (override === 'PERMITIR') {
      concedido = true;
      origen = heredado ? 'ROL' : 'CONCEDIDO';
      if (!heredado) personalizados += 1;
    } else if (heredado) {
      concedido = true;
      origen = 'ROL';
    } else {
      concedido = false;
      origen = 'NINGUNO';
    }

    if (concedido) {
      efectivos.add(item.codigo as CodigoPermiso);
    }

    permisos.push({
      codigo: item.codigo,
      nombre: item.nombre,
      modulo: item.modulo,
      descripcion: item.descripcion,
      concedido,
      origen,
      heredadoDeRoles,
    });
  }

  return {
    efectivos,
    permisos,
    resumen: {
      total: permisos.length,
      concedidos: efectivos.size,
      personalizados,
    },
  };
}

export interface CambioSolicitado {
  codigo: CodigoPermiso;
  concedido: boolean;
}

export interface DeltaOverrides {
  upserts: Array<{ codigo: CodigoPermiso; efecto: EfectoPermiso }>;
  eliminaciones: CodigoPermiso[];
}

/**
 * Calcula el delta mínimo a persistir en `usuarios_permisos`:
 * - Si el valor deseado coincide con el heredado por rol → eliminar override.
 * - Si difiere → guardar PERMITIR (si no heredado) o DENEGAR (si heredado).
 */
export function calcularDeltaOverrides(
  heredadosPorRol: ReadonlySet<string>,
  cambios: readonly CambioSolicitado[],
): DeltaOverrides {
  const upserts: Array<{ codigo: CodigoPermiso; efecto: EfectoPermiso }> = [];
  const eliminaciones: CodigoPermiso[] = [];

  for (const { codigo, concedido } of cambios) {
    const heredado = heredadosPorRol.has(codigo);
    if (concedido === heredado) {
      eliminaciones.push(codigo);
    } else {
      upserts.push({
        codigo,
        efecto: concedido ? 'PERMITIR' : 'DENEGAR',
      });
    }
  }

  return { upserts, eliminaciones };
}

/** Genera un resumen legible y determinístico para la auditoría inalterable. */
export function formatearDetalleAuditoriaPermisos(
  antes: ReadonlySet<string>,
  despues: ReadonlySet<string>,
): string | null {
  const agregados = Array.from(despues)
    .filter((c) => !antes.has(c))
    .sort()
    .map((c) => `+${c}`);
  const quitados = Array.from(antes)
    .filter((c) => !despues.has(c))
    .sort()
    .map((c) => `-${c}`);

  const partes = [...agregados, ...quitados];
  if (partes.length === 0) return null;
  return `Permisos actualizados: ${partes.join(', ')}`;
}
