import { Global, Module } from '@nestjs/common';
import { AutorizacionService } from './autorizacion.service';
import { PermisosGuard } from './guards/permisos.guard';

@Global()
@Module({
  providers: [AutorizacionService, PermisosGuard],
  exports: [AutorizacionService, PermisosGuard],
})
export class AutorizacionModule {}
