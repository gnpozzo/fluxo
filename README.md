# Fluxo — Gestión de finanzas personales

Fluxo organiza movimientos, tarjetas, gastos compartidos, ahorro e inversiones en ARS/USD. Incluye importación asistida de resúmenes y Gemini en la web y Telegram. Las marcas de pago son registros internos; no ejecutan transferencias bancarias.

## Estado de esta versión

Versión **6.11.2**, consumos de tarjeta y metas de ahorro informativas, del 6 de diciembre de 2026.

- Corregidos aislamiento por usuario, referencias cruzadas y permisos/RPC de Supabase.
- Escrituras web transaccionales, rollback e idempotencia; cuotas y pagos separados por moneda.
- Eliminadas reparaciones automáticas al consultar datos y cotizaciones ficticias.
- Caché y contexto de IA por usuario, HTML sanitizado y módulos cargados bajo demanda.
- Migraciones **20261005192629** y **20261006120000** aplicadas a Supabase. La segunda agrega metadatos de cuotas y conserva descripciones/importes existentes.
- 45 pruebas automatizadas. Integración PostgreSQL con fixtures descartadas por rollback; ver evidencia de la versión al final de la documentación maestra.
- 10 comprobaciones HTTP en producción aprobadas: autenticación, alta, replay, conflicto, consulta y borrado. Cuenta QA y registros eliminados.
- Navegador: login, siete módulos y CSP; cinco secciones a 1440, 1024, 768 y 390 px; cinco formularios móviles; monedas y cálculo por porcentaje con API simulada.
- Build correcto; JavaScript principal **185 kB**, antes 585 kB. Vendors y módulos se descargan por separado.
- `npm audit`: **0 vulnerabilidades reportadas**. CI configurado para sintaxis, pruebas, build y audit; los checks locales y el build Vercel de la versión anterior aprobaron; verificar los runs del commit actual al publicar.

La conexión restringida, CRON_SECRET y SUPABASE_URL están configurados como secretos en Vercel para producción y previews. GitHub está integrado: main publica en https://fluxo-delta.vercel.app. Verificar READY y el commit desplegado después de cada push. El bot tiene configurado el vínculo numérico del usuario; recepción y conversación básica confirmadas por las capturas aportadas.

## Planificación personal y familiar

- El menú Simulador está disponible en todas las cuentas principales. Permite probar ingresos y gastos futuros sin modificar movimientos, tarjetas ni objetivos reales de ahorro.
- Simulaciones separadas del gasto real. Horizonte 3/6/12 meses, ámbito actual o consolidado de ámbitos propios, ARS/USD separados.
- Resultado operativo sin duplicar pagos de tarjeta ni sumar transferencias como ingresos/consumo. La IA usa las mismas reglas.
- Tarjetas proyecta vencimientos registrados; cuotas una sola vez y recurrentes futuros estimados, con filtros sobre el detalle completo. No inventa impuestos.
- Metas y límites guardados por ámbito/moneda en servidor, recuperables en PC/celular. El margen del plan no representa saldo bancario disponible.

## Ayudas junto a indicadores y campos

Los botones **!** explican qué muestra un indicador, cómo se calcula y qué incluye. Están disponibles en Resumen, planificación, movimientos, Tarjetas, gastos compartidos, Ahorro, Inversiones, configuración y campos de formularios. Los textos se adaptan a la sección: un gráfico de vencimientos de tarjeta no usa la explicación del flujo general.

En PC se abren al pasar el mouse, enfocar con teclado o hacer clic; en celular/tablet, con un toque. Se cierran con otro toque, clic fuera o Escape. El primer Escape cierra la ayuda sin cerrar el formulario. No ejecutan la acción de la tarjeta que las contiene. Se usa un único componente y un catálogo compartido para evitar explicaciones y estilos diferentes entre módulos.

## Cómo usar el simulador

Elegí Simulador, cuenta, moneda y mes. «Editar escenario del mes» permite agregar ingresos extraordinarios, presupuestos, ahorro virtual y gastos de pago único o compras en cuotas sin interés. Presupuestos, ingreso base y ahorro virtual están agrupados en «Opciones adicionales». El importe de una compra es el total; se distribuye desde ese mes y la última cuota conserva los centavos del redondeo. «Con este escenario» compara el resultado simulado con la base registrada. No es el saldo de tu banco.

Las previsiones se guardan en `preferencias.virtual_financial_plans`. Nunca se insertan en `movimientos` ni `consumos_tc`. Podés guardarlas, editarlas o quitarlas. «Quitar escenario de este mes» vacía sus importes virtuales al guardar; las cuotas de compras originadas en otros meses se eliminan editando su origen. Si después cargás un gasto o ingreso real, quitá su previsión para evitar contarlo dos veces en el simulador.

Los objetivos reales de Ahorro conservan su almacenamiento independiente (`financial_plans`). El endpoint anterior de confirmación devuelve HTTP 410 para impedir que clientes antiguos conviertan escenarios en movimientos. Los registros reales se cargan desde sus módulos habituales.

Un gasto pagado por vos y reintegrado íntegramente por otra persona se distribuye en Gastos compartidos con pagador «Yo» y participación propia 0%. El importe queda a cobrar a esa persona; no se registra como sueldo ni se presume que ya fue reintegrado.

## Ahorro mensual y fondos del bróker

- Ahorro permite configurar una meta mensual informativa para la cuenta y moneda seleccionadas. No crea depósitos ni reduce el disponible del Resumen; se muestra junto al botón de configuración.
- Neto del mes muestra ingresos menos consumo y el flujo neto registrado hacia ahorro/inversiones. Las metas informativas no se descuentan. Para reservas activas anteriores se conserva el aporte pendiente hasta su modificación. Los depósitos ya registrados cubren el objetivo; los retiros a cuenta corriente liberan margen sin volver a exigir el aporte realizado.
- En Ahorro, la contraparte puede ser cuenta corriente o Inversiones. Transferir una alcancía al bróker reduce la alcancía, sin descontar otra vez del margen de cuenta.
- En Inversiones, separar fondeos/retiros de compras/ventas. Las compras permiten elegir fondos ya depositados o salida directa de cuenta. Vender deja el dinero dentro del bróker; solo registrar el retiro lo devuelve al margen corriente.
- ARS y USD se calculan por separado. Los ahorros nuevos guardan importe y moneda nativos; los antiguos se normalizan al consultar su operación de origen, sin reescribirlos.
- No hay migración ni ajuste automático de movimientos históricos. Las compras antiguas sin origen indicado conservan su salida de cuenta; las ventas antiguas ya no se interpretan como retiros hacia cuenta corriente. Los registros no verifican el saldo bancario o de caja del bróker ni ejecutan órdenes o transferencias.

## Interfaz multiplataforma

- Menú móvil con un solo logo y cierre propio; encabezado compacto con mes, ámbito y moneda. Grillas, buscador, filtros, cifras grandes y carruseles adaptados a celular y tablet.

- Resumen integra los movimientos: Ingresos/Gastos → categorías → registros. Nuevo movimiento y edición de series siguen disponibles; los demás módulos y accesos rápidos respetan la habilitación de cada cuenta. Al cambiar a una cuenta que deshabilita la sección abierta, se vuelve a Resumen.
- Dona y evolución mensual junto a los movimientos en Resumen, con filtros cruzados: clic en dona, barra, etiqueta de mes o leyenda; Ctrl/Cmd+clic para sumar/quitar selecciones. Categorías, meses y tipos se combinan y actualizan las listas y gráficos del módulo. Limpiar selección restaura el contexto. Botón compacto de filtros con icono de embudo y modal con Aplicar/Cancelar y limpieza. Vaciar consumos tiene un botón directo y conserva su confirmación.
- Tarjetas seleccionadas desde el carrusel del plástico, sin dropdown duplicado; origen del total explicado, pago interno explícito y sin indicador de salud cuando faltan ingresos.
- Un único badge por modalidad: Simple, Recurrente, Cuota x/y o Última cuota. Las cuotas dejan de duplicarse en la descripción. Clic o Enter sobre una fila abre el detalle en toda la app.
- Débito, transferencia y efectivo: tocar Pendiente/Pagado cambia el estado manualmente. Los consumos de TC y sus movimientos vinculados se saldan al registrar el pago del resumen; ese pago no cambia otros gastos.
- Movimientos ARS/USD separados, moneda explícita y distribución/compartidos desplegables en el formulario.
- Escritorio como diseño principal; tablet y celular con columnas adaptativas, menú lateral y formularios contenidos en la pantalla.
- Asociaciones de etiquetas, foco de teclado visible y menor movimiento cuando el sistema lo solicita. No implica certificación WCAG ni pruebas en dispositivos físicos.

## Documentación

- [Documentación maestra](documentacion_maestra_fluxo.md): producto, arquitectura, correcciones, evidencia, operación y auditoría original.
- [Documentación anterior](DOCUMENTACION_SISTEMA.md): contexto histórico; contrastar con el código y la documentación maestra.
- [Manual de usuario](manual_de_usuario.md).

## Arquitectura

| Capa | Implementación |
| --- | --- |
| Frontend | SPA ES Modules, Vite 7, Chart.js y DOMPurify |
| Backend | Función Node.js de Vercel, router `api/index.js` |
| Identidad y datos | Supabase Auth/PostgreSQL; JWT+RLS para lecturas |
| Escrituras | Pooler PostgreSQL, rol limitado, transacción y claims del usuario |
| Integraciones | Gemini, Telegram y proveedores externos de precios |

Las lecturas usan mayormente POST por compatibilidad con la API histórica. Las operaciones contables reciben `Idempotency-Key`; la misma clave y payload devuelven el resultado confirmado, y un payload distinto produce 409.

## Desarrollo y comprobaciones

Node.js **24.x** y npm:

```powershell
npm ci
Copy-Item .env.example .env
# Completar las variables locales.
npm run dev
```

Vite sirve frontend y `/api/*` en `http://localhost:3000`. Carga `.env`, `.env.service` y `.env.db` para el servidor; solo `VITE_` puede exponerse al frontend. No usar ese prefijo para secretos.

```powershell
npm run check
npm test
npm run build
npm audit
npm run preview
```

`preview` sirve únicamente assets compilados. Para la prueba de navegador con API simulada, después del build:

```powershell
npm run test:browser
```

Requiere Chrome/Edge local o `BROWSER_PATH`. Las capturas quedan en `.audit.local/`, ignorado por Git.

La verificación PostgreSQL requiere un token administrativo en `.env.supabase`, como `SUPABASE_ACCESS_TOKEN=...`, y el esquema migrado:

```powershell
npm run test:integration
```

Crea una identidad CLI temporal y fixtures dentro de una transacción que revierte al terminar, incluso ante fallos. No ejecutarla de forma automática en CI ni contra otro proyecto sin revisar `scripts/supabase-management.js`.

## Variables del servidor

| Variable | Uso |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Auth y configuración pública del cliente |
| `DATABASE_URL` | Pooler y login restringido `fluxo_app`; obligatorio para escrituras |
| `SUPABASE_SERVICE_ROLE_KEY` | Sesiones del bot y recordatorios; exclusivamente servidor |
| `GEMINI_API_KEY` | IA; selección automática desde el catálogo de Gemini |
| `FMP_API_KEY` | Búsqueda de activos cuando corresponde |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_SECRET_TOKEN` | Bot y validación del webhook |
| `TELEGRAM_USER_LINKS` | JSON: ID numérico Telegram → UUID Supabase; sin vínculo no procesa operaciones |
| `CRON_SECRET` | Autoriza `/api/sendReminders` con Bearer |

`.env.example` contiene placeholders. Tokens de acceso a Supabase/Vercel son herramientas locales de administración, no variables públicas ni credenciales a incluir en el bundle. Todos los archivos `.env.*` reales están ignorados por Git.

## Migraciones y despliegue

La migración de esta revisión está en `supabase/migrations/20261005192629_fluxo_isolation_transactions_20261005.sql`. Fue instalada mediante Supabase Management y registrada en su historial. No borra los registros financieros existentes.

Los bootstrap SQL antiguos y `run_migration.js` están retirados y fallan explícitamente. La migración nueva presupone el esquema existente: todavía no constituye una instalación completa de una base vacía.

El login restringido tiene una contraseña local en `.env.db`. **Antes de promover código a producción**, cargar su `DATABASE_URL` en Vercel junto con `CRON_SECRET` y las credenciales de integraciones. No usar un login administrador como runtime de la aplicación.

Vercel compila `dist`, redirige `/api/*` al router y ejecuta el cron a las **09:00 UTC / 06:00 Argentina**. Confirmar estado READY, SHA desplegado, login y un flujo financiero tras publicar. Volver a un commit anterior no deshace una migración.

## Límites documentados

Los resúmenes aún usan totales actuales de la tarjeta; los históricos usan los consumos del período. Los días hábiles excluyen fines de semana, sin calendario de feriados. Las valuaciones sin precio/moneda/tasa confiable se muestran como no disponibles. Los timeouts de Telegram dejan entregas pendientes para conciliación; no se repiten ciegamente.

Las pruebas no equivalen a un pentest, una certificación bancaria ni una restauración de backups verificada. Consultar la documentación maestra antes de extender reglas contables o adoptar Fluxo para operación regulada.

## Revisión de experiencia de uso

Consultar [Análisis UX/UI](analisis_ux_ui_fluxo.md) para el inventario de controles, la propuesta de simplificación y criterios para preservar funcionalidades. El rediseño responsive está implementado, con ajustes del 6 de octubre a las preferencias de uso. La corrección del reinicio de totales de tarjetas ya se aplicó en producción.

Corrección 6.3.1: getAhorros evita una relación opcional inexistente en PostgREST; resuelve nombres con subcuentas de la cuenta autenticada. Consulta real verificada con HTTP 200, sin cambios de datos ni permisos.

Las compras con tarjeta cuentan como consumo aunque estén categorizadas como Ahorro o Inversión. Un depósito o una inversión real se reconoce por el vínculo con su operación de origen; el pago del resumen conserva su tratamiento separado para no duplicar gastos.
