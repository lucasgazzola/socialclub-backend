import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import type { AuthenticatedUser } from '../../auth/types/authenticated-user';
import { PERMISOS_KEY } from '../decorators/permisos.decorator';
import type { CodigoPermiso } from '../catalogo-permisos';
import { AutorizacionService } from '../autorizacion.service';

const MENSAJE_SIN_PERMISOS = 'No tenés permisos suficientes para esta operación';

/**
 * Guard de autorización basado en permisos efectivos (Decisión 0011).
 *
 * - Si el endpoint o controlador declara `@Permisos(...)`, consulta en tiempo
 *   real los permisos efectivos del usuario (roles + overrides PERMITIR/DENEGAR).
 * - Si no declara `@Permisos(...)` pero sí `@Roles(...)`, aplica el chequeo
 *   clásico por rol (compatibilidad para rutas de autogestión de socios).
 */
@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly autorizacion: AutorizacionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermisos = this.reflector.getAllAndOverride<CodigoPermiso[]>(PERMISOS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as AuthenticatedUser | undefined;

    if (requiredPermisos && requiredPermisos.length > 0) {
      if (!user?.id) {
        throw new ForbiddenException(MENSAJE_SIN_PERMISOS);
      }

      const efectivos = await this.autorizacion.obtenerPermisosEfectivos(user.id);
      const autorizado = requiredPermisos.every((codigo) => efectivos.has(codigo));
      if (!autorizado) {
        throw new ForbiddenException(MENSAJE_SIN_PERMISOS);
      }
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const tieneRol = !!user?.roles?.some((rol) => requiredRoles.includes(rol));
    if (!tieneRol) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISOS);
    }

    return true;
  }
}
