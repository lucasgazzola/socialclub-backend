import { SetMetadata } from '@nestjs/common';
import type { CodigoPermiso } from '../catalogo-permisos';

export const PERMISOS_KEY = 'permisos';

/**
 * Declara los permisos efectivos requeridos para acceder al endpoint o controlador.
 * Se evalúa junto con `PermisosGuard` (Decisión 0011).
 */
export const Permisos = (...permisos: CodigoPermiso[]) => SetMetadata(PERMISOS_KEY, permisos);
