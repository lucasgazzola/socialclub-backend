# 0011 · Autorización híbrida RBAC con overrides granulares por usuario

- **Estado:** Aceptada
- **Fecha:** 19/11/2026 · Rama `feature/detalle-usuario` (US-04 / RF02 / RNF06)

## Contexto

Hasta esta decisión, el control de acceso del backend se basaba únicamente en el decorador `@Roles(...)` y `RolesGuard`, que verificaba si alguno de los roles embebidos en el JWT del usuario coincidía con los roles permitidos en el controlador.

Este modelo presentaba tres limitaciones ante la incorporación de la vista de detalle y gestión de permisos de usuario:

1. **Falta de granularidad:** No permitía otorgar o revocar una capacidad puntual a una persona (por ejemplo, permitir que un `DELEGADO` consulte reportes o revocar el acceso a cobros de un `COLABORADOR` específico) sin crear roles artificiales.
2. **Desfasaje con el JWT (staleness):** Como los roles se leían exclusivamente del payload firmado del JWT, cualquier cambio de privilegios o revocación podía quedar desactualizado hasta el vencimiento del token.
3. **Ausencia de catálogo auditable:** El frontend no contaba con una fuente de verdad única desde la API para mostrar qué capacidades reales tiene cada usuario, por qué las tiene (heredadas por rol vs. personalizadas) ni para operar con consistencia contra los endpoints.

## Decisión

Implementar un modelo de **RBAC híbrido con overrides por usuario (`PERMITIR` / `DENEGAR`)** encapsulado en un módulo profundo `AutorizacionModule` (`src/autorizacion/`):

1. **Modelo relacional en PostgreSQL (`Prisma v6.19`):**
   - `permisos`: catálogo canónico con `codigo` (`<recurso>:<accion>`, ej. `usuarios:gestionar`, `cuotas:cobrar`), `nombre`, `modulo`, `descripcion` y `orden`.
   - `roles_permisos` (N:N): matriz base de capacidades que hereda cada rol (`ADMIN`, `COLABORADOR`, `DELEGADO`, `SOCIO`).
   - `usuarios_permisos` (N:N con `efecto: EfectoPermiso`): excepciones explícitas (`PERMITIR` o `DENEGAR`) por usuario, registrando `asignadoPorId` y marcas de tiempo.
2. **Algoritmo determinístico de resolución:**
   - `PermisosEfectivos(u) = (⋃ Permisos(Roles(u)) ∪ Overrides(PERMITIR)) \ Overrides(DENEGAR)`.
   - `DENEGAR` explícito siempre prevalece sobre cualquier rol (principio de mínimo privilegio).
3. **Almacenamiento por delta mínimo (Normalized Overrides):**
   - Al guardar cambios de permisos para un usuario, solo se persiste una fila en `usuarios_permisos` cuando el estado deseado difiere de la línea base heredada por sus roles. Si vuelve a coincidir con sus roles, la fila de override se elimina para evitar permisos fantasma en futuros cambios de rol.
4. **Evaluación en tiempo real sin desfasaje de JWT:**
   - `PermisosGuard` (usado con `@Permisos(...)`) consulta los permisos efectivos en `AutorizacionService`, que mantiene una caché en memoria de TTL corto (30 segundos) con invalidación inmediata ante cualquier cambio de roles, permisos o estado activo del usuario.
   - `GET /api/v1/auth/me` devuelve `permisos: string[]` calculados en vivo para que la SPA adapte la interfaz sin depender solo de nombres de rol.
5. **Invariantes de seguridad y auditoría inalterable (RN14 / RF12 / RNF03):**
   - Un administrador no puede revocarse a sí mismo `usuarios:gestionar`.
   - No se puede dejar al club sin al menos un usuario activo con `usuarios:gestionar` efectivo.
   - Toda modificación o restablecimiento de permisos se ejecuta dentro de `prisma.$transaction` junto con `AuditoriaService.registrar(...)` (acción `EDITAR`, entidad `'Usuario'`, detalle con el diff exacto `+permiso` / `-permiso`).
6. **Compatibilidad progresiva:**
   - `RolesGuard` permanece intacto y síncrono para conservar compatibilidad con suites existentes, mientras los controladores del panel adoptan `@Permisos(...)` + `PermisosGuard`.

## Alternativas descartadas

- **Permisos solo visuales en frontend (mapa estático por rol):** Descartado porque no permite personalización por usuario ni aplica seguridad real en la API.
- **Embeber todos los permisos en el JWT:** Descartado porque las revocaciones no surtirían efecto inmediato (riesgo de seguridad) e inflaría el tamaño de la cookie `httpOnly`.
- **Reemplazar roles por ABAC puro:** Descartado por sobre-ingeniería para el dominio del club; los roles siguen siendo la unidad natural de operación y onboarding.

## Consecuencias

- **Ganamos:** Seguridad real a nivel de capacidad, vista de detalle de usuario con origen claro de cada permiso (`ROL`, `CONCEDIDO`, `DENEGADO`, `NINGUNO`), revocación inmediata, auditoría atómica y trazabilidad completa.
- **Costo:** Una consulta liviana a PostgreSQL por usuario cada 30 segundos (o ante invalidación), compensada por la caché en memoria e índices en `usuarios_permisos(usuarioId)` y `usuarios_roles(usuarioId)`.
- **Pendiente / evolución futura:** Si el backend escala horizontalmente a múltiples réplicas simultáneas, reemplazar la caché local en memoria de `AutorizacionService` por un adaptador distribuido (p. ej. Redis) manteniendo intacta la interfaz del módulo.
