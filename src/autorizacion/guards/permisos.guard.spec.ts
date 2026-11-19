import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Permisos } from '../decorators/permisos.decorator';
import type { AutorizacionService } from '../autorizacion.service';
import { PermisosGuard } from './permisos.guard';

class ControladorDemo {
  @Roles('ADMIN', 'COLABORADOR')
  @Permisos('reportes:ver')
  conPermiso() {}

  @Roles('SOCIO')
  soloRol() {}

  publico() {}
}

function crearContexto(
  handler: (...args: any[]) => unknown,
  user?: { id?: number; roles?: string[] },
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => ControladorDemo,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('PermisosGuard y RolesGuard (Decisión 0011)', () => {
  const reflector = new Reflector();
  const autorizacionMock = {
    obtenerPermisosEfectivos: jest.fn(),
  } as unknown as jest.Mocked<Pick<AutorizacionService, 'obtenerPermisosEfectivos'>>;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('PermisosGuard', () => {
    const guard = new PermisosGuard(reflector, autorizacionMock as unknown as AutorizacionService);

    it('autoriza cuando el usuario posee el permiso efectivo (por rol u override PERMITIR)', async () => {
      autorizacionMock.obtenerPermisosEfectivos.mockResolvedValue(new Set(['reportes:ver']));

      const ok = await guard.canActivate(
        crearContexto(ControladorDemo.prototype.conPermiso, { id: 7, roles: ['DELEGADO'] }),
      );

      expect(ok).toBe(true);
      expect(autorizacionMock.obtenerPermisosEfectivos).toHaveBeenCalledWith(7);
    });

    it('rechaza con 403 cuando el permiso fue denegado por override aunque tenga rol base', async () => {
      autorizacionMock.obtenerPermisosEfectivos.mockResolvedValue(new Set(['dashboard:ver']));

      await expect(
        guard.canActivate(
          crearContexto(ControladorDemo.prototype.conPermiso, { id: 7, roles: ['COLABORADOR'] }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rechaza con 403 si no hay usuario autenticado', async () => {
      await expect(
        guard.canActivate(crearContexto(ControladorDemo.prototype.conPermiso, undefined)),
      ).rejects.toThrow(ForbiddenException);
    });

    it('usa fallback a @Roles cuando el endpoint no declara @Permisos', async () => {
      const ok = await guard.canActivate(
        crearContexto(ControladorDemo.prototype.soloRol, { id: 9, roles: ['SOCIO'] }),
      );
      expect(ok).toBe(true);
      expect(autorizacionMock.obtenerPermisosEfectivos).not.toHaveBeenCalled();

      await expect(
        guard.canActivate(
          crearContexto(ControladorDemo.prototype.soloRol, { id: 9, roles: ['DELEGADO'] }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('permite pasar si no hay ni @Permisos ni @Roles', async () => {
      const ok = await guard.canActivate(crearContexto(ControladorDemo.prototype.publico));
      expect(ok).toBe(true);
    });
  });

  describe('RolesGuard unificado', () => {
    it('evalúa @Permisos en vivo cuando AutorizacionService está inyectado', async () => {
      const guard = new RolesGuard(reflector, autorizacionMock as unknown as AutorizacionService);
      autorizacionMock.obtenerPermisosEfectivos.mockResolvedValue(new Set(['reportes:ver']));

      const ok = await guard.canActivate(
        crearContexto(ControladorDemo.prototype.conPermiso, { id: 12, roles: ['DELEGADO'] }),
      );

      expect(ok).toBe(true);
    });

    it('mantiene comportamiento síncrono por @Roles cuando se instancia sin AutorizacionService', () => {
      const guard = new RolesGuard(reflector);

      expect(
        guard.canActivate(
          crearContexto(ControladorDemo.prototype.conPermiso, { id: 12, roles: ['ADMIN'] }),
        ),
      ).toBe(true);
      expect(() =>
        guard.canActivate(
          crearContexto(ControladorDemo.prototype.conPermiso, { id: 12, roles: ['DELEGADO'] }),
        ),
      ).toThrow(ForbiddenException);
    });
  });
});
