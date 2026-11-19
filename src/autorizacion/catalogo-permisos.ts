/**
 * Decisión 0011: catálogo canónico de permisos granulares de SocialClub.
 *
 * Convención: `<recurso>:<accion>` en español, alineado con el dominio y los
 * controladores reales del backend.
 */
export interface DefinicionPermiso {
  readonly codigo: CodigoPermiso;
  readonly nombre: string;
  readonly modulo: string;
  readonly descripcion: string;
  readonly orden: number;
}

export const CATALOGO_PERMISOS = [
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
] as const;

export type CodigoPermiso = (typeof CATALOGO_PERMISOS)[number]['codigo'];

export const CODIGOS_PERMISOS: readonly CodigoPermiso[] = CATALOGO_PERMISOS.map((p) => p.codigo);

export const PERMISO_GESTION_USUARIOS: CodigoPermiso = 'usuarios:gestionar';

export const MATRIZ_ROL_PERMISOS: Readonly<Record<string, readonly CodigoPermiso[]>> = {
  ADMIN: CODIGOS_PERMISOS,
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
