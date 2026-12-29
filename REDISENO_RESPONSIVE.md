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
