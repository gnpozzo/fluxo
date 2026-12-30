# Fluxo · Rediseño responsive (rama de evaluación)

Referencia: proyecto Stitch «Fintech UX/UI Benchmark». No se sustituye la aplicación por HTML estático del prototipo.

## Entrega de esta etapa
- Identidad índigo, fondo claro, Instrument Sans/Mulish (fallback local) y contraste de importes.
- Navegación inferior <768 px, rail con nombres de los módulos 768–1100 px y sidebar de escritorio; se conservan módulos y permisos de cuenta.
- Resumen: disponible después del ahorro, detalle desplegable, ayudas de primer uso descartables, tarjetas compactas y lista antes de gráficos en pantallas estrechas.
- Comparar cuentas en el mes y moneda seleccionados: usa la misma proyección del Resumen, no un saldo bancario. Un simulador muestra ambos disponibles tras una transferencia sin modificar registros.
- Límites de gastos del mes y por categoría: preferencias por cuenta/moneda/mes, no movimientos adicionales. Las barras incluyen consumos registrados y previstos y excluyen pagos de resumen y ahorro. Tarjetas conserva su límite configurable.
- Ningún dato real de prueba ni cambios de esquema.

## Pendiente de etapas siguientes
- Validar la vista previa con datos del titular antes de fusionar a producción.
- Rediseño específico de Tarjetas: selector inequívoco consolidado/por tarjeta, distinción resumen/consumos previstos, moneda y denominador coherentes.
- Transferencia registrada (no transferencia bancaria): requiere dos registros atómicos, identificador común, autorización de ambas cuentas; reversión/edición conjunta, idempotencia y exclusión de ingresos/gastos consolidados. No se habilita escritura de transferencias en esta etapa para no introducir registros que la versión publicada interprete de forma incorrecta.
- Consolidado transversal de todos los módulos, y ajustes del resto de pantallas.

## Comprobación
`npm run check`, `npm test`, `npm run build`, `BROWSER_PATH=/ruta/chromium npm run test:browser`. Las pruebas de interfaz usan identidad y movimientos sintéticos, no credenciales reales. Prueba de vista previa separada de producción mediante PR #6.

## Etapa 2 — Tarjetas y navegación móvil
- Única entrada a navegación móvil: Resumen, Tarjetas, Ahorro y Módulos según habilitación. Módulos abre un panel inferior, nunca barra lateral; escritorio/tablet mantienen sidebar/rail. Controles de Resumen más compactos, instrucciones apropiadas para toque.
- Selector explícito de tarjeta o todas, totales en moneda nativa, desglose y fuente del importe: resumen confirmado según vencimiento (no cierre); en ausencia de resumen, consumos cargados de esa tarjeta. No se suma dos veces ni se mezclan monedas.
- Límite real mensual desde ingresos de cuenta/mes, categoría Sueldo si se configura, total o titular según imputación. ARS puede incluir USD convertido solo con cotización oficial; USD usa importes nativos, sin inventar tipo de cambio. Margen y exceso explícitos. Las categorías y filtros actúan sobre consumos, no cambian el total del banco.
- No se alteran movimientos, preferencias ni esquema de datos por publicar la vista previa. Las acciones ya existentes mantienen confirmaciones.

## Etapa 3 — Corrección de arquitectura contextual
- Resumen sin controles de simulación ni panel independiente de presupuestos: disponible y ahorro previsto; el botón de información abre el cálculo real del período. Objetivos dentro de Gastos (total y categorías); porcentaje del ingreso o monto fijo, con opción de repetir meses. No son restricciones ni gastos nuevos.
- Ahorro del mes muestra un único objetivo, lo apartado y el avance usando el mismo cálculo de aportes que Resumen. Los saldos de alcancías son otro concepto, debajo.
- Se retira de la interfaz el simulador financiero (incluidas comparaciones y transferencias hipotéticas). Se conserva únicamente Aumentos salariales, abierto directamente. No se eliminan escenarios ni registros guardados.

### Etapa 4: transferencias entre cuentas (testing)

- Desde Movimientos → **Transferir**: origen, destino, ARS/USD, importe, fecha del mes y concepto opcional. Se puede editar o eliminar desde cualquiera de las dos cuentas. No se ejecuta una operación bancaria.
- Una transferencia se registra una sola vez: la vista del origen resta y la del destino suma. No altera ingresos, gastos, objetivos por categoría, ahorro, cuotas ni tarjetas; el saldo consolidado no cambia. El cálculo del disponible muestra el flujo de transferencias si existe.
- Producción requiere aplicar la migración versionada de `account_transfers` antes de publicar. La tabla restringe acceso por propietario, referencias a dos cuentas propias activas y evita importes inválidos; las escrituras pasan por la transacción/idempotencia del router. No se aplicó la migración al proyecto compartido.
- En Vercel Preview se usan registros locales de prueba aislados por usuario/pestaña (sessionStorage), sin escribir a Supabase. El formulario informa claramente este modo; al cerrar la pestaña se descartan las pruebas. No promover estos registros a producción. Después de obtener aprobación, aplicar la migración en un entorno de prueba separado y verificar RLS/CRUD reales antes de habilitar datos reales.
- SQL validado con una instancia PostgreSQL aislada (PGlite, dos identidades sintéticas): alta, edición, eliminación, importe cero rechazado y destino/lectura/eliminación ajenos bloqueados. No sustituye la verificación final de la migración en el proyecto de despliegue.

### Etapa 5: Resumen móvil de primer ingreso
- Basado en el prototipo HTML de Resumen móvil aprobado por Gastón, adaptado a la aplicación existente y sus datos dinámicos; no se incluyen cifras ni recursos remotos del prototipo.
- El disponible es protagonista, con etiqueta de déficit cuando corresponde, desglose contextual y ahorro previsto opcional; ingresos y gastos debajo. La guía inicial se muestra una vez por usuario y navegador.
- En teléfono se muestran los cuatro movimientos recientes, con acceso al listado completo agrupado por categoría y al registro de transferencias. Los filtros manuales o de gráficos muestran el resultado completo y permiten quitar las selecciones. El botón Nuevo del encabezado reemplaza la acción duplicada dentro de Movimientos.
- Categorías con barras de participación, filtro táctil y gráfico circular desplegable; flujo de fondos después. Los objetivos de gasto siguen siendo opcionales, asociados a sus categorías, y las tarjetas con resúmenes de otros módulos se mantienen en escritorio, mientras que en teléfono se accede directamente desde la navegación inferior.
- Funciones, modos de cuenta/moneda, privacidad, tema oscuro, objetivos y simulador salarial existentes se conservan. Producción no se modifica.
