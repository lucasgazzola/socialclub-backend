import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  PermisoUsuarioDto,
  ResumenPermisosDto,
} from '../../autorizacion/dto/permiso-respuesta.dto';

/** DT-26 — Respuestas de usuarios en Swagger (nunca incluyen el hash de la contraseña). */

class RolDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'ADMIN' })
  nombre: string;

  @ApiPropertyOptional({ nullable: true, example: 'Acceso completo al sistema' })
  descripcion?: string | null;
}

class RolAsignadoDto {
  @ApiProperty({ type: RolDto })
  rol: RolDto;
}

class DisciplinaACargoDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'Fútbol Mayor' })
  nombre: string;
}

export class MembresiaActivaResumenDto {
  @ApiProperty({ example: 14 })
  id: number;

  @ApiProperty({ example: 'Cuota General' })
  categoria: string;

  @ApiProperty({ type: String, format: 'date-time' })
  fechaAlta: Date;
}

export class ResponsableAuditoriaResumenDto {
  @ApiProperty({ example: 1 })
  id: number;

  @ApiProperty({ example: 'admin@socialclub.local' })
  email: string;

  @ApiProperty({ example: 'Administrador' })
  nombre: string;

  @ApiProperty({ example: 'Inicial' })
  apellido: string;
}

export class ActividadAuditoriaResumenDto {
  @ApiProperty({ example: 102 })
  id: number;

  @ApiProperty({ example: 'EDITAR' })
  accion: string;

  @ApiProperty({ nullable: true, example: 'Permisos actualizados: +reportes:ver' })
  detalle: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  fechaHora: Date;

  @ApiProperty({ type: ResponsableAuditoriaResumenDto, nullable: true })
  responsable: ResponsableAuditoriaResumenDto | null;
}

export class UsuarioRespuestaDto {
  @ApiProperty({ example: 5 })
  id: number;

  @ApiProperty({ example: 'coordinador@socialclub.local' })
  email: string;

  @ApiProperty({ example: 'Ana' })
  nombre: string;

  @ApiProperty({ example: 'Pérez' })
  apellido: string;

  @ApiProperty()
  activo: boolean;

  @ApiProperty({
    description:
      'DT-54: false mientras la persona no use el enlace del email (no puede iniciar sesión).',
  })
  emailVerificado: boolean;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  emailVerificadoEn: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  ultimoLogin: Date | null;

  @ApiProperty({ type: String, format: 'date-time' })
  creadoEn: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  actualizadoEn: Date;

  @ApiProperty({ example: 12 })
  personaId: number;

  @ApiProperty({ nullable: true, example: '30111222' })
  dni: string | null;

  @ApiProperty({ type: [RolAsignadoDto] })
  roles: RolAsignadoDto[];

  @ApiProperty({
    type: [DisciplinaACargoDto],
    description: 'DT-42: disciplinas a cargo (vacío si no es delegado)',
  })
  disciplinas: DisciplinaACargoDto[];
}

/** Decisión 0011: respuesta enriquecida para la vista de detalle del usuario (GET /usuarios/:id). */
export class UsuarioDetalleRespuestaDto extends UsuarioRespuestaDto {
  @ApiProperty({ nullable: true, example: '3534112233' })
  telefono: string | null;

  @ApiProperty({
    type: MembresiaActivaResumenDto,
    nullable: true,
    description: 'Resumen de membresía activa si la persona también es socia del club',
  })
  membresiaActiva: MembresiaActivaResumenDto | null;

  @ApiProperty({
    type: [PermisoUsuarioDto],
    description: 'Catálogo completo de permisos resueltos con su origen para este usuario',
  })
  permisos: PermisoUsuarioDto[];

  @ApiProperty({ type: ResumenPermisosDto })
  resumenPermisos: ResumenPermisosDto;

  @ApiProperty({
    type: [ActividadAuditoriaResumenDto],
    description: 'Últimos 5 registros inalterables de auditoría sobre la cuenta',
  })
  actividadReciente: ActividadAuditoriaResumenDto[];
}

class TotalesPorEstadoDto {
  @ApiProperty({ example: 6 })
  todos: number;

  @ApiProperty({ example: 5 })
  activos: number;

  @ApiProperty({ example: 1 })
  inactivos: number;
}

export class UsuariosPaginadosDto {
  @ApiProperty({ type: [UsuarioRespuestaDto] })
  items: UsuarioRespuestaDto[];

  @ApiProperty({ example: 6, description: 'Total con los filtros aplicados' })
  total: number;

  @ApiProperty({ example: 1 })
  pagina: number;

  @ApiProperty({ example: 10 })
  porPagina: number;

  @ApiProperty({ type: TotalesPorEstadoDto, description: 'Totales por estado, para las pestañas' })
  counts: TotalesPorEstadoDto;
}
