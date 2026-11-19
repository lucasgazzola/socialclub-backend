import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ROLES_KEY } from '../decorators/roles.decorator';
import type { AuthenticatedUser } from '../../auth/types/authenticated-user';
import { PERMISOS_KEY } from '../../autorizacion/decorators/permisos.decorator';
import type { CodigoPermiso } from '../../autorizacion/catalogo-permisos';
import { AutorizacionService } from '../../autorizacion/autorizacion.service';

const MENSAJE_SIN_PERMISOS = 'No tenés permisos suficientes para esta operación';

/**
 * Guard de autorización unificado (RNF06 + Decisión 0011).
 *
 * - Si el endpoint o controlador declara `@Permisos(...)` y `AutorizacionService`
 *   está disponible en el contenedor DI (siempre en tiempo de ejecución vía
 *   `AutorizacionModule`), evalúa los permisos efectivos en vivo (roles +
 *   overrides `PERMITIR` / `DENEGAR`).
 * - En caso contrario, evalúa el decorador `@Roles(...)` de forma síncrona
 *   (rutas de autogestión de socios y tests unitarios de roles aislados).
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly autorizacion?: AutorizacionService,
  ) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const requiredPermisos = this.reflector.getAllAndOverride<CodigoPermiso[]>(PERMISOS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredPermisos && requiredPermisos.length > 0 && this.autorizacion) {
      return this.verificarPermisos(context, requiredPermisos, this.autorizacion);
    }

    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as AuthenticatedUser | undefined;

    const tienePermiso = !!user?.roles?.some((rol) => requiredRoles.includes(rol));
    if (!tienePermiso) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISOS);
    }

    return true;
  }

  private async verificarPermisos(
    context: ExecutionContext,
    requiredPermisos: CodigoPermiso[],
    autorizacion: AutorizacionService,
  ): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const user = request.user as AuthenticatedUser | undefined;

    if (!user?.id) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISOS);
    }

    const efectivos = await autorizacion.obtenerPermisosEfectivos(user.id);
    const autorizado = requiredPermisos.every((codigo) => efectivos.has(codigo));
    if (!autorizado) {
      throw new ForbiddenException(MENSAJE_SIN_PERMISOS);
    }

    return true;
  }
}
