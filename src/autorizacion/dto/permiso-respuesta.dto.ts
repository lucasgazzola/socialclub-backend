import { ApiProperty } from '@nestjs/swagger';
import type { OrigenPermiso } from '../resolver-permisos';

export class PermisoCatalogoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'usuarios:gestionar' })
  codigo: string;

  @ApiProperty({ example: 'Gestionar usuarios' })
  nombre: string;

  @ApiProperty({ example: 'Usuarios' })
  modulo: string;

  @ApiProperty({
    example: 'Crear, editar, desactivar usuarios y administrar sus permisos',
    nullable: true,
  })
  descripcion: string | null;

  @ApiProperty({ example: 21 })
  orden: number;
}

export class PermisoUsuarioDto {
  @ApiProperty({ example: 'usuarios:gestionar' })
  codigo: string;

  @ApiProperty({ example: 'Gestionar usuarios' })
  nombre: string;

  @ApiProperty({ example: 'Usuarios' })
  modulo: string;

  @ApiProperty({
    example: 'Crear, editar, desactivar usuarios y administrar sus permisos',
    nullable: true,
  })
  descripcion: string | null;

  @ApiProperty({ example: true })
  concedido: boolean;

  @ApiProperty({
    enum: ['ROL', 'CONCEDIDO', 'DENEGADO', 'NINGUNO'],
    example: 'ROL',
    description: 'Origen del estado efectivo del permiso',
  })
  origen: OrigenPermiso;

  @ApiProperty({
    type: [String],
    example: ['ADMIN'],
    description: 'Roles del usuario que otorgan este permiso por defecto',
  })
  heredadoDeRoles: string[];
}

export class ResumenPermisosDto {
  @ApiProperty({ example: 22 })
  total: number;

  @ApiProperty({ example: 10 })
  concedidos: number;

  @ApiProperty({
    example: 1,
    description: 'Cantidad de overrides activos que difieren de los roles base',
  })
  personalizados: number;
}

export class PermisosUsuarioRespuestaDto {
  @ApiProperty({ type: [PermisoUsuarioDto] })
  permisos: PermisoUsuarioDto[];

  @ApiProperty({ type: ResumenPermisosDto })
  resumenPermisos: ResumenPermisosDto;
}
