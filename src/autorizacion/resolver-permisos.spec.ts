import { CATALOGO_PERMISOS_SEED, MATRIZ_ROL_PERMISOS_SEED } from '../../prisma/seed-permisos';
import { CATALOGO_PERMISOS, MATRIZ_ROL_PERMISOS } from './catalogo-permisos';
import {
  calcularDeltaOverrides,
  formatearDetalleAuditoriaPermisos,
  resolverPermisosEfectivos,
  type PermisoCatalogoItem,
} from './resolver-permisos';

const CATALOGO_PRUEBA: PermisoCatalogoItem[] = [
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

describe('Autorización · resolución pura de permisos (Decisión 0011)', () => {
  describe('paridad entre catálogo de dominio y seed idempotente', () => {
    it('mantiene idénticos códigos, nombres, módulos y matriz rol -> permisos', () => {
      expect(CATALOGO_PERMISOS_SEED).toEqual(CATALOGO_PERMISOS);
      expect(MATRIZ_ROL_PERMISOS_SEED).toEqual(MATRIZ_ROL_PERMISOS);
    });
  });

  describe('resolverPermisosEfectivos', () => {
    it('resuelve la unión de múltiples roles sin overrides', () => {
      const resultado = resolverPermisosEfectivos(
        CATALOGO_PRUEBA,
        [
          { rolNombre: 'COLABORADOR', codigoPermiso: 'reportes:ver' },
          { rolNombre: 'DELEGADO', codigoPermiso: 'usuarios:ver' },
          { rolNombre: 'ADMIN', codigoPermiso: 'reportes:ver' },
        ],
        [],
      );

      expect(Array.from(resultado.efectivos).sort()).toEqual(['reportes:ver', 'usuarios:ver']);
      expect(resultado.resumen).toEqual({ total: 4, concedidos: 2, personalizados: 0 });

      const reportes = resultado.permisos.find((p) => p.codigo === 'reportes:ver')!;
      expect(reportes.concedido).toBe(true);
      expect(reportes.origen).toBe('ROL');
      expect(reportes.heredadoDeRoles).toEqual(['ADMIN', 'COLABORADOR']);

      const auditoria = resultado.permisos.find((p) => p.codigo === 'auditoria:ver')!;
      expect(auditoria.concedido).toBe(false);
      expect(auditoria.origen).toBe('NINGUNO');
      expect(auditoria.heredadoDeRoles).toEqual([]);
    });

    it('aplica precedencia DENEGAR > PERMITIR > ROL y contabiliza personalizaciones reales', () => {
      const resultado = resolverPermisosEfectivos(
        CATALOGO_PRUEBA,
        [
          { rolNombre: 'COLABORADOR', codigoPermiso: 'reportes:ver' },
          { rolNombre: 'COLABORADOR', codigoPermiso: 'usuarios:ver' },
        ],
        [
          { codigoPermiso: 'reportes:ver', efecto: 'DENEGAR' },
          { codigoPermiso: 'auditoria:ver', efecto: 'PERMITIR' },
          // Override redundante sobre permiso ya heredado: no debe contar como personalizado
          { codigoPermiso: 'usuarios:ver', efecto: 'PERMITIR' },
        ],
      );

      expect(Array.from(resultado.efectivos).sort()).toEqual(['auditoria:ver', 'usuarios:ver']);
      expect(resultado.resumen).toEqual({ total: 4, concedidos: 2, personalizados: 2 });

      expect(resultado.permisos.find((p) => p.codigo === 'reportes:ver')?.origen).toBe('DENEGADO');
      expect(resultado.permisos.find((p) => p.codigo === 'auditoria:ver')?.origen).toBe('CONCEDIDO');
      expect(resultado.permisos.find((p) => p.codigo === 'usuarios:ver')?.origen).toBe('ROL');
    });
  });

  describe('calcularDeltaOverrides', () => {
    it('persiste solo diferencias respecto a roles y elimina overrides redundantes', () => {
      const heredados = new Set(['reportes:ver', 'usuarios:ver']);
      const delta = calcularDeltaOverrides(heredados, [
        { codigo: 'reportes:ver', concedido: false }, // difiere -> DENEGAR
        { codigo: 'auditoria:ver', concedido: true }, // difiere -> PERMITIR
        { codigo: 'usuarios:ver', concedido: true }, // igual al rol -> eliminar override
        { codigo: 'usuarios:gestionar', concedido: false }, // igual al rol -> eliminar override
      ]);

      expect(delta.upserts).toEqual([
        { codigo: 'reportes:ver', efecto: 'DENEGAR' },
        { codigo: 'auditoria:ver', efecto: 'PERMITIR' },
      ]);
      expect(delta.eliminaciones).toEqual(['usuarios:ver', 'usuarios:gestionar']);
    });
  });

  describe('formatearDetalleAuditoriaPermisos', () => {
    it('formatea de manera ordenada los permisos agregados y quitados', () => {
      const antes = new Set(['reportes:ver', 'cuotas:cobrar']);
      const despues = new Set(['reportes:ver', 'auditoria:ver', 'usuarios:ver']);

      expect(formatearDetalleAuditoriaPermisos(antes, despues)).toBe(
        'Permisos actualizados: +auditoria:ver, +usuarios:ver, -cuotas:cobrar',
      );
    });

    it('devuelve null cuando no hubo cambios efectivos', () => {
      const set = new Set(['reportes:ver']);
      expect(formatearDetalleAuditoriaPermisos(set, new Set(['reportes:ver']))).toBeNull();
    });
  });
});
