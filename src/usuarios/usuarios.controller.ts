import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
  ApiCreatedResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { MensajeVerificacionDto } from '../verificacion-email/dto/verificacion-email.dto';
import { UsuariosService } from './usuarios.service';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { GetUsuariosQueryDto } from './dto/get-usuarios-query.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';
import { ApiErrores, VALIDACION } from '../common/swagger/respuestas';
import { Permisos } from '../autorizacion/decorators/permisos.decorator';
import { ActualizarPermisosUsuarioDto } from '../autorizacion/dto/actualizar-permisos.dto';
import {
  PermisoCatalogoDto,
  PermisosUsuarioRespuestaDto,
} from '../autorizacion/dto/permiso-respuesta.dto';
import {
  UsuarioDetalleRespuestaDto,
  UsuarioRespuestaDto,
  UsuariosPaginadosDto,
} from './dto/usuario-respuesta.dto';

@ApiTags('usuarios')
@ApiCookieAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN') // rol base por defecto; en tiempo de ejecución rigen los permisos efectivos (Decisión 0011)
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Post()
  @Permisos('usuarios:gestionar')
  @ApiOperation({
    summary: 'US-01 — Registrar usuario administrativo',
    description:
      'DT-54: el usuario queda pendiente de verificación y recibe por email un enlace (24 h) para elegir su contraseña.',
  })
  @ApiCreatedResponse({ description: 'Usuario creado', type: UsuarioRespuestaDto })
  @ApiErrores({
    400: [VALIDACION, 'Solo los usuarios con rol DELEGADO pueden tener disciplinas a cargo.'],
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: [
      'Una o más disciplinas indicadas no existen o están inactivas',
      'Uno o más roles indicados no existen',
    ],
    409: [
      'Ya existe otra persona con ese DNI',
      'Ya existe otro usuario con ese email',
      'Ya existe otro usuario o persona con ese DNI o correo',
      'Ya existe un usuario administrativo asociado a esa persona (mismo DNI).',
      'Ya existe una persona con ese email',
    ],
  })
  create(@Body() dto: CreateUsuarioDto, @CurrentUser() user: AuthenticatedUser) {
    return this.usuariosService.create(dto, user.id);
  }

  @Get()
  @Permisos('usuarios:ver')
  @ApiOperation({ summary: 'Listar usuarios administrativos' })
  @ApiOkResponse({
    description: 'Página de usuarios con los totales por estado',
    type: UsuariosPaginadosDto,
  })
  @ApiErrores({
    400: VALIDACION,
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
  })
  findAll(@Query() query: GetUsuariosQueryDto) {
    return this.usuariosService.findAll(query);
  }

  @Get('permisos/catalogo')
  @Permisos('usuarios:ver')
  @ApiOperation({ summary: 'Listar catálogo canónico de permisos del sistema' })
  @ApiOkResponse({
    description: 'Catálogo de permisos agrupables por módulo',
    type: [PermisoCatalogoDto],
  })
  @ApiErrores({
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
  })
  listarCatalogoPermisos() {
    return this.usuariosService.listarCatalogoPermisos();
  }

  @Get(':id')
  @Permisos('usuarios:ver')
  @ApiOperation({
    summary:
      'Obtener el detalle completo de un usuario por id (perfil, cuenta, permisos y actividad)',
  })
  @ApiOkResponse({ description: 'Detalle del usuario', type: UsuarioDetalleRespuestaDto })
  @ApiErrores({
    400: VALIDACION,
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: 'Usuario no encontrado',
  })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.usuariosService.findOne(id);
  }

  @Patch(':id')
  @Permisos('usuarios:gestionar')
  @ApiOperation({ summary: 'US-02 — Editar usuario administrativo' })
  @ApiOkResponse({ description: 'Usuario actualizado', type: UsuarioRespuestaDto })
  @ApiErrores({
    400: [
      VALIDACION,
      'Debes indicar la contraseña actual para cambiar la contraseña.',
      'La contraseña nueva es obligatoria si ingresas la contraseña actual.',
      'Solo los usuarios con rol DELEGADO pueden tener disciplinas a cargo.',
    ],
    401: ['La contraseña actual es incorrecta', 'Unauthorized'],
    403: 'No tenés permisos suficientes para esta operación',
    404: [
      'Una o más disciplinas indicadas no existen o están inactivas',
      'Uno o más roles indicados no existen',
      'Usuario no encontrado',
    ],
    409: [
      'Ya existe otra persona con ese DNI',
      'Ya existe otro usuario con ese email',
      'Ya existe una persona con ese email',
    ],
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUsuarioDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usuariosService.update(id, dto, user.id);
  }

  @Patch(':id/permisos')
  @Permisos('usuarios:gestionar')
  @ApiOperation({
    summary: 'Actualizar permisos efectivos de un usuario (overrides PERMITIR/DENEGAR)',
    description:
      'Decisión 0011: guarda solo el delta mínimo respecto a los roles del usuario, aplica protección anti-bloqueo y registra el diff en auditoría.',
  })
  @ApiOkResponse({
    description: 'Permisos efectivos actualizados',
    type: PermisosUsuarioRespuestaDto,
  })
  @ApiErrores({
    400: [
      VALIDACION,
      'No podés repetir el mismo código de permiso en la solicitud',
      'No podés revocarte el permiso de gestionar usuarios a vos mismo',
    ],
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: 'Usuario no encontrado',
    409: 'Debe permanecer al menos un usuario activo con permiso para gestionar usuarios',
  })
  actualizarPermisos(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarPermisosUsuarioDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usuariosService.actualizarPermisos(id, dto, user.id);
  }

  @Delete(':id/permisos')
  @Permisos('usuarios:gestionar')
  @ApiOperation({
    summary: 'Restablecer los permisos de un usuario a los predeterminados de sus roles',
    description: 'Elimina todos los overrides personalizados (PERMITIR/DENEGAR) de la cuenta.',
  })
  @ApiOkResponse({
    description: 'Permisos restablecidos a los valores del rol',
    type: PermisosUsuarioRespuestaDto,
  })
  @ApiErrores({
    400: [VALIDACION, 'No podés revocarte el permiso de gestionar usuarios a vos mismo'],
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: 'Usuario no encontrado',
    409: 'Debe permanecer al menos un usuario activo con permiso para gestionar usuarios',
  })
  restablecerPermisos(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usuariosService.restablecerPermisos(id, user.id);
  }

  @Delete(':id')
  @Permisos('usuarios:gestionar')
  @ApiOperation({ summary: 'US-03 — Dar de baja usuario administrativo (baja lógica)' })
  @ApiOkResponse({ description: 'Usuario dado de baja', type: UsuarioRespuestaDto })
  @ApiErrores({
    400: [VALIDACION, 'El usuario ya está inactivo'],
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: 'Usuario no encontrado',
  })
  deactivate(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.usuariosService.deactivate(id, user.id);
  }

  @Patch(':id/activar')
  @Permisos('usuarios:gestionar')
  @ApiOperation({ summary: 'US-03 (complemento) — Reactivar usuario dado de baja' })
  @ApiOkResponse({ description: 'Usuario reactivado', type: UsuarioRespuestaDto })
  @ApiErrores({
    400: [VALIDACION, 'El usuario ya está activo'],
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: 'Usuario no encontrado',
  })
  activate(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.usuariosService.activate(id, user.id);
  }

  @Post(':id/reenviar-verificacion')
  @Permisos('usuarios:gestionar')
  @HttpCode(200)
  @ApiOperation({
    summary: 'DT-54 — Reenviar el enlace de verificación a un usuario pendiente',
    description: 'Anula el enlace anterior. Máximo 5 enlaces por usuario cada 24 horas.',
  })
  @ApiOkResponse({ description: 'Enlace nuevo enviado', type: MensajeVerificacionDto })
  @ApiErrores({
    400: [
      VALIDACION,
      'El email de este usuario ya está verificado',
      'El usuario está dado de baja',
      'Ya se enviaron 5 enlaces en las últimas 24 horas. Probá más tarde.',
    ],
    401: 'Unauthorized',
    403: 'No tenés permisos suficientes para esta operación',
    404: 'Usuario no encontrado',
  })
  reenviarVerificacion(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.usuariosService.reenviarVerificacion(id, user.id);
  }
}
