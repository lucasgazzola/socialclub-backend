import type { PrismaClient } from '@prisma/client';

/**
 * Decisión 0011: catálogo canónico de permisos y matriz inicial rol -> permisos.
 *
 * Copia autocontenida para los scripts de seed (porque `build:seed` precompila
 * `prisma/` de forma independiente sin importar desde `src/`). Su paridad con
 * `src/autorizacion/catalogo-permisos.ts` está verificada por test unitario.
 */
export interface DefinicionPermisoSeed {
  codigo: string;
  nombre: string;
  modulo: string;
  descripcion: string;
  orden: number;
}

export const CATALOGO_PERMISOS_SEED: readonly DefinicionPermisoSeed[] = [
  {
    codigo: 'dashboard:ver',
    nombre: 'Ver dashboard',
    modulo: 'General',
    descripcion: 'Acceder a las métricas y resumen del panel de inicio',
    orden: 10,
  },
  {
    codigo: 'usuarios:ver',
    nombre: 'Ver usuarios',
    modulo: 'Usuarios',
    descripcion: 'Consultar el listado, detalle y permisos de los usuarios',
    orden: 20,
  },
  {
    codigo: 'usuarios:gestionar',
    nombre: 'Gestionar usuarios',
    modulo: 'Usuarios',
    descripcion: 'Crear, editar, desactivar usuarios y administrar sus permisos',
    orden: 21,
  },
  {
    codigo: 'socios:ver',
    nombre: 'Ver socios',
    modulo: 'Socios',
    descripcion: 'Consultar el padrón y las fichas de socios del club',
    orden: 30,
  },
  {
    codigo: 'socios:crear',
    nombre: 'Registrar socios',
    modulo: 'Socios',
    descripcion: 'Dar de alta nuevos socios y asignar categoría de membresía',
    orden: 31,
  },
  {
    codigo: 'socios:gestionar',
    nombre: 'Editar y dar de baja socios',
    modulo: 'Socios',
    descripcion: 'Modificar datos, dar de baja y reactivar membresías de socios',
    orden: 32,
  },
  {
    codigo: 'cuotas:ver',
    nombre: 'Ver cuotas y tarifas',
    modulo: 'Cuotas',
    descripcion: 'Consultar tarifas vigentes e historial de configuraciones de cuotas',
    orden: 40,
  },
  {
    codigo: 'cuotas:cobrar',
    nombre: 'Cobrar cuotas y ver morosos',
    modulo: 'Cuotas',
    descripcion: 'Registrar pagos en secretaría y consultar listados de morosos',
    orden: 41,
  },
  {
    codigo: 'cuotas:configurar',
    nombre: 'Configurar tarifas de cuotas',
    modulo: 'Cuotas',
    descripcion: 'Crear, editar y sincronizar tarifas de cuota social y deportiva',
    orden: 42,
  },
  {
    codigo: 'disciplinas:ver',
    nombre: 'Ver disciplinas y categorías',
    modulo: 'Disciplinas',
    descripcion: 'Consultar disciplinas deportivas y sus categorías configuradas',
    orden: 50,
  },
  {
    codigo: 'disciplinas:gestionar',
    nombre: 'Gestionar disciplinas y categorías',
    modulo: 'Disciplinas',
    descripcion: 'Crear, editar, desactivar disciplinas, categorías y requisitos',
    orden: 51,
  },
  {
    codigo: 'inscripciones:ver',
    nombre: 'Ver participantes e inscripciones',
    modulo: 'Disciplinas',
    descripcion: 'Buscar participantes por DNI y consultar inscripciones activas',
    orden: 52,
  },
  {
    codigo: 'inscripciones:gestionar',
    nombre: 'Gestionar inscripciones y solicitudes',
    modulo: 'Disciplinas',
    descripcion: 'Inscribir, editar, dar de baja participantes y resolver solicitudes',
    orden: 53,
  },
  {
    codigo: 'inscripciones:habilitacion_excepcional',
    nombre: 'Otorgar habilitación excepcional',
    modulo: 'Disciplinas',
    descripcion: 'Emitir habilitaciones temporales ante documentación en trámite',
    orden: 54,
  },
  {
    codigo: 'documentacion:revisar',
    nombre: 'Revisar documentación y alertas',
    modulo: 'Disciplinas',
    descripcion: 'Cargar, aprobar o rechazar documentación y ver alertas de vencimiento',
    orden: 55,
  },
  {
    codigo: 'eventos:gestionar',
    nombre: 'Gestionar eventos y entradas',
    modulo: 'Eventos',
    descripcion: 'Crear y administrar eventos del club y generar lotes de entradas',
    orden: 60,
  },
  {
    codigo: 'entradas:validar',
    nombre: 'Validar accesos QR',
    modulo: 'Eventos',
    descripcion: 'Escanear entradas QR en puerta y consultar accesos por evento',
    orden: 61,
  },
  {
    codigo: 'espacios:gestionar',
    nombre: 'Gestionar espacios y bloqueos',
    modulo: 'Espacios',
    descripcion: 'Administrar instalaciones, tarifas de reserva y bloqueos de agenda',
    orden: 70,
  },
  {
    codigo: 'reservas:gestionar',
    nombre: 'Gestionar reservas',
    modulo: 'Espacios',
    descripcion: 'Aprobar, rechazar, cancelar y cobrar señas de reservas de espacios',
    orden: 71,
  },
  {
    codigo: 'reportes:ver',
    nombre: 'Ver reportes',
    modulo: 'Reportes',
    descripcion: 'Consultar reportes financieros y de asistencia a eventos',
    orden: 80,
  },
  {
    codigo: 'auditoria:ver',
    nombre: 'Ver auditoría',
    modulo: 'Sistema',
    descripcion: 'Consultar el registro inalterable de operaciones del sistema',
    orden: 90,
  },
  {
    codigo: 'tareas:ejecutar',
    nombre: 'Administrar tareas automáticas',
    modulo: 'Sistema',
    descripcion: 'Consultar historial y disparar manualmente tareas programadas',
    orden: 91,
  },
];

export const MATRIZ_ROL_PERMISOS_SEED: Readonly<Record<string, readonly string[]>> = {
  ADMIN: CATALOGO_PERMISOS_SEED.map((p) => p.codigo),
  COLABORADOR: [
    'dashboard:ver',
    'socios:ver',
    'socios:gestionar',
    'cuotas:ver',
    'cuotas:cobrar',
    'disciplinas:ver',
    'inscripciones:ver',
    'entradas:validar',
    'reservas:gestionar',
    'reportes:ver',
  ],
  DELEGADO: [
    'disciplinas:ver',
    'inscripciones:ver',
    'inscripciones:gestionar',
    'documentacion:revisar',
  ],
  SOCIO: [],
};

/**
 * Siembra de forma idempotente el catálogo de permisos y la matriz base
 * `roles_permisos`. Respeta siempre los overrides individuales en `usuarios_permisos`.
 */
export async function seedPermisos(prisma: PrismaClient): Promise<void> {
  const permisosPorCodigo = new Map<string, number>();

  for (const def of CATALOGO_PERMISOS_SEED) {
    const permiso = await prisma.permiso.upsert({
      where: { codigo: def.codigo },
      update: {
        nombre: def.nombre,
        modulo: def.modulo,
        descripcion: def.descripcion,
        orden: def.orden,
      },
      create: {
        codigo: def.codigo,
        nombre: def.nombre,
        modulo: def.modulo,
        descripcion: def.descripcion,
        orden: def.orden,
      },
    });
    permisosPorCodigo.set(permiso.codigo, permiso.id);
  }

  const roles = await prisma.rol.findMany({ select: { id: true, nombre: true } });

  for (const rol of roles) {
    const codigosEsperados = MATRIZ_ROL_PERMISOS_SEED[rol.nombre];
    if (!codigosEsperados) continue;

    const idsEsperados = codigosEsperados
      .map((codigo) => permisosPorCodigo.get(codigo))
      .filter((id): id is number => id !== undefined);

    for (const permisoId of idsEsperados) {
      await prisma.rolPermiso.upsert({
        where: { rolId_permisoId: { rolId: rol.id, permisoId } },
        update: {},
        create: { rolId: rol.id, permisoId },
      });
    }

    // Si en una actualización del catálogo se retiró un permiso base de un rol, sincronizar.
    await prisma.rolPermiso.deleteMany({
      where: {
        rolId: rol.id,
        ...(idsEsperados.length > 0 ? { permisoId: { notIn: idsEsperados } } : {}),
      },
    });
  }

  console.log(
    `  Permisos asegurados: ${CATALOGO_PERMISOS_SEED.length} permisos y matriz base de roles.`,
  );
}
