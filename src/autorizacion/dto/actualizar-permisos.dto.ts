import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsIn, ValidateNested } from 'class-validator';
import { CODIGOS_PERMISOS, type CodigoPermiso } from '../catalogo-permisos';

export class CambioPermisoDto {
  @ApiProperty({
    example: 'reportes:ver',
    enum: CODIGOS_PERMISOS,
    description: 'Código canónico del permiso a modificar',
  })
  @IsIn(CODIGOS_PERMISOS, { message: 'El código de permiso indicado no es válido' })
  codigo: CodigoPermiso;

  @ApiProperty({
    example: true,
    description: 'Estado efectivo deseado (true = concedido, false = denegado)',
  })
  @IsBoolean({ message: 'El campo concedido debe ser un valor booleano' })
  concedido: boolean;
}

export class ActualizarPermisosUsuarioDto {
  @ApiProperty({
    type: [CambioPermisoDto],
    description: 'Lista de permisos a habilitar o deshabilitar para el usuario',
  })
  @IsArray({ message: 'cambios debe ser un arreglo' })
  @ArrayMinSize(1, { message: 'Debés indicar al menos un permiso a modificar' })
  @ValidateNested({ each: true })
  @Type(() => CambioPermisoDto)
  cambios: CambioPermisoDto[];
}
