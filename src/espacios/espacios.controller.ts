import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import type { Response } from 'express';
import {
  ApiConsumes,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Permisos } from '../autorizacion/decorators/permisos.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/types/authenticated-user';
import { ApiErrores, VALIDACION } from '../common/swagger/respuestas';
import { EspaciosService } from './espacios.service';
import { CreateEspacioDto } from './dto/create-espacio.dto';
import { CreateBloqueoDto } from './dto/create-bloqueo.dto';
import { FindEspaciosQueryDto } from './dto/find-espacios-query.dto';
import { UpdateEspacioDto } from './dto/update-espacio.dto';
import { UpdateBloqueoDto } from './dto/update-bloqueo.dto';
import { espaciosImagenStorage, type ImagenEspacioSubida } from './storage.config';

const SIN_PERMISO = 'No tenés permisos suficientes para esta operación';
const NO_ENCONTRADO = 'Espacio no encontrado';

@ApiTags('espacios')
@ApiCookieAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('espacios')
export class EspaciosController {
  constructor(private readonly espaciosService: EspaciosService) {}

  @Post()
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary: 'US-55 — Registrar nuevo espacio físico con disciplinas compatibles y bloqueos',
  })
  @ApiCreatedResponse({ description: 'Espacio registrado exitosamente' })
  @ApiErrores({
    400: [
      VALIDACION,
      'Los espacios de tipo SOCIAL no pueden asociarse a disciplinas deportivas.',
      'El monto de la seña requerida no puede ser superior al precio total de alquiler.',
      'Los bloqueos recurrentes deben indicar al menos un día de la semana (0 a 6).',
    ],
    401: 'Unauthorized',
    403: SIN_PERMISO,
  })
  create(@Body() dto: CreateEspacioDto, @CurrentUser() user: AuthenticatedUser) {
    return this.espaciosService.create(dto, user.id);
  }

  @Get()
  @Roles('ADMIN', 'COLABORADOR', 'SOCIO', 'DELEGADO')
  @ApiOperation({ summary: 'Listar espacios físicos del club' })
  @ApiOkResponse({ description: 'Listado de espacios físicos' })
  @ApiErrores({ 401: 'Unauthorized', 403: SIN_PERMISO })
  findAll(@Query() query: FindEspaciosQueryDto, @CurrentUser() user: AuthenticatedUser) {
    const rolPrincipal = user?.roles?.[0] ?? (user as any)?.rol;
    return this.espaciosService.findAll(query, rolPrincipal);
  }

  @Get(':id')
  @Roles('ADMIN', 'COLABORADOR', 'SOCIO', 'DELEGADO')
  @ApiOperation({ summary: 'Consultar detalle de un espacio físico' })
  @ApiOkResponse({ description: 'Detalle del espacio y sus bloqueos activos' })
  @ApiErrores({ 401: 'Unauthorized', 403: SIN_PERMISO, 404: NO_ENCONTRADO })
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.espaciosService.findOne(id);
  }

  @Post(':id/bloqueos')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary: 'US-55 / US-56 — Configurar bloqueo de agenda para un espacio existente',
  })
  @ApiCreatedResponse({ description: 'Bloqueo configurado exitosamente' })
  @ApiErrores({
    400: [VALIDACION, 'La hora de fin del bloqueo debe ser posterior a la hora de inicio.'],
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: NO_ENCONTRADO,
    409: 'El bloqueo entra en conflicto con una reserva particular aprobada.',
  })
  agregarBloqueo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateBloqueoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.espaciosService.agregarBloqueo(id, dto, user.id);
  }

  @Patch(':id')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary:
      'US-56 — Modificar información, tarifas, capacidad, modalidades y disciplinas compatibles',
  })
  @ApiOkResponse({ description: 'Espacio modificado exitosamente' })
  @ApiErrores({
    400: [
      VALIDACION,
      'Los espacios de tipo SOCIAL no pueden asociarse a disciplinas deportivas.',
      'El monto de la seña requerida no puede ser superior al precio total de alquiler.',
    ],
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: NO_ENCONTRADO,
  })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEspacioDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.espaciosService.update(id, dto, user.id);
  }

  @Patch(':id/bloqueos/:bloqueoId')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary: 'US-56 — Modificar un bloqueo existente de agenda',
  })
  @ApiOkResponse({ description: 'Bloqueo modificado exitosamente' })
  @ApiErrores({
    400: [VALIDACION, 'La hora de fin del bloqueo debe ser posterior a la hora de inicio.'],
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: NO_ENCONTRADO,
    409: 'El bloqueo entra en conflicto con una reserva particular aprobada.',
  })
  updateBloqueo(
    @Param('id', ParseIntPipe) id: number,
    @Param('bloqueoId', ParseIntPipe) bloqueoId: number,
    @Body() dto: UpdateBloqueoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.espaciosService.updateBloqueo(id, bloqueoId, dto, user.id);
  }

  @Delete(':id/bloqueos/:bloqueoId')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary: 'US-56 — Eliminar un bloqueo de agenda',
  })
  @ApiOkResponse({ description: 'Bloqueo eliminado exitosamente' })
  @ApiErrores({
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: NO_ENCONTRADO,
  })
  deleteBloqueo(
    @Param('id', ParseIntPipe) id: number,
    @Param('bloqueoId', ParseIntPipe) bloqueoId: number,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.espaciosService.deleteBloqueo(id, bloqueoId, user.id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary: 'US-57 — Dar de baja un espacio físico (Baja lógica)',
  })
  @ApiOkResponse({ description: 'Espacio dado de baja exitosamente' })
  @ApiErrores({
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: 'Espacio no encontrado o ya dado de baja',
    409: 'No se puede dar de baja el espacio porque tiene reservas futuras activas o pendientes.',
  })
  remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.espaciosService.remove(id, user.id);
  }

  @Patch(':id/reactivar')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({
    summary: 'US-57 (complemento) — Reactivar un espacio físico dado de baja',
  })
  @ApiOkResponse({ description: 'Espacio reactivado exitosamente' })
  @ApiErrores({
    400: 'El espacio ya se encuentra activo',
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: NO_ENCONTRADO,
  })
  reactivate(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.espaciosService.reactivate(id, user.id);
  }

  @Post(':id/imagen')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('imagen', espaciosImagenStorage))
  @ApiOperation({ summary: 'Subir o reemplazar la imagen de portada de un espacio físico' })
  @ApiCreatedResponse({ description: 'Imagen de portada actualizada exitosamente' })
  @ApiErrores({
    400: [
      'Adjuntá una imagen de portada (JPG, PNG o WebP).',
      'Formato de imagen no permitido (solo JPG, PNG o WebP).',
    ],
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: 'Espacio no encontrado o inactivo',
    413: 'File too large',
  })
  subirImagen(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() archivo?: ImagenEspacioSubida,
  ) {
    return this.espaciosService.subirImagen(id, archivo, user.id);
  }

  @Get(':id/imagen')
  @Roles('ADMIN', 'COLABORADOR', 'SOCIO', 'DELEGADO')
  @ApiOperation({ summary: 'Obtener la imagen de portada almacenada de un espacio físico' })
  @ApiOkResponse({ description: 'Imagen de portada (JPG, PNG o WebP)' })
  @ApiErrores({
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: [
      NO_ENCONTRADO,
      'El espacio no tiene una imagen almacenada en el servidor',
      'El archivo de imagen no se encuentra en el servidor',
    ],
  })
  async obtenerImagen(
    @Param('id', ParseIntPipe) id: number,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { rutaAbsoluta, filename, mimeType } =
      await this.espaciosService.obtenerImagenArchivo(id);
    res.set({
      'Content-Type': mimeType,
      'Content-Disposition': `inline; filename="${encodeURIComponent(filename)}"`,
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=3600',
    });
    return new StreamableFile(createReadStream(rutaAbsoluta));
  }

  @Delete(':id/imagen')
  @Roles('ADMIN')
  @Permisos('espacios:gestionar')
  @ApiOperation({ summary: 'Eliminar la imagen de portada de un espacio físico' })
  @ApiOkResponse({ description: 'Imagen de portada eliminada exitosamente' })
  @ApiErrores({
    401: 'Unauthorized',
    403: SIN_PERMISO,
    404: 'Espacio no encontrado o inactivo',
  })
  eliminarImagen(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: AuthenticatedUser) {
    return this.espaciosService.eliminarImagen(id, user.id);
  }
}
