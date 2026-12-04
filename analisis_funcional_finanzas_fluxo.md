# Fluxo: evaluación del modelo de finanzas personales y familiares

Fecha: 4 de diciembre de 2026. Código revisado: `69d7d6c` (versión 6.6.0).

## Dictamen

Fluxo tiene una base valiosa para sus tres pilares: controlar gastos familiares, controlar gastos personales y controlar consumos de tarjetas de crédito. La lectura histórica y la proyección futura son capacidades centrales de los tres, no funciones accesorias.

La solución actual puede simplificarse. La prioridad no es quitar gráficos o módulos: es que cada hecho financiero se registre una sola vez y se pueda observar por ámbito, categoría, medio de pago y período. Hoy esas dimensiones se resuelven con registros y reglas distribuidas que obligan a distinguir imputaciones, movimientos, pagos y reintegros.

Recomiendo una evolución gradual sobre la aplicación existente. No hace falta reemplazar el stack ni perder el detalle que el usuario utiliza.

## Alcance y límites

Revisión de documentación, navegación, los siete módulos de frontend, cálculos de Resumen, creación y consulta de movimientos, tarjetas, proyecciones, pagos, gastos compartidos, ahorro, inversiones y contexto del asistente. Se contrastaron las definiciones del manual con el código: el manual contiene descripciones históricas y no debe usarse como única evidencia.

Este análisis es de producto y modelo financiero. No incluye una nueva auditoría de seguridad, una revisión de saldos particulares ni una comprobación de la producción actual. No se modificaron código de negocio, registros, credenciales ni despliegues. Los hallazgos de código indican condiciones reproducibles o riesgos de diseño; no prueban que hayan afectado un saldo real del usuario.

## Lo que funciona y debe conservarse

- Separación Personal/Hogar: permite decidir qué gastos pertenecen a cada ámbito aunque se paguen con la misma tarjeta.
- Categorías y movimientos agrupados: útiles para localizar desvíos sin recorrer cada operación.
- Tarjetas como perspectiva propia: su cierre, vencimiento, cuotas y saldo pendiente justifican una sección específica.
- Históricos y proyección de cuotas/recurrencias: permiten anticipar compromisos, no solo registrar el pasado.
- Importación y clasificación de resúmenes: reduce el trabajo de carga; debe mantener revisión y corrección humana.
- Gráficos con filtros cruzados y selección múltiple: permiten explorar causas y no solo observar totales.
- Estados de pago, ARS/USD y edición de series: resuelven necesidades reales, aunque requieren definiciones uniformes.
- Telegram: es una vía útil para registrar una compra o consultar vencimientos sin abrir la aplicación completa.

## El problema conceptual principal

Fluxo combina tres preguntas diferentes:

1. ¿Cuánto consumimos y en qué?
2. ¿Qué dinero entra o sale, y cuándo hay que pagar?
3. ¿Cuánto tenemos acumulado y cuánto debemos?

Son perspectivas compatibles, pero sus totales no son intercambiables. Un resultado mensual positivo no demuestra que haya ese importe disponible en el banco. Pasar dinero a una alcancía reduce la caja operativa, pero no es consumo familiar. Vender una inversión recupera capital y puede generar una ganancia; el total cobrado no es automáticamente un ingreso ganado.

La aplicación debe identificar si muestra consumo, caja, presupuesto o patrimonio. Esto también vale para el futuro: una cuota comprometida y una estimación de supermercado no tienen el mismo grado de certeza.

## Modelo recomendado para los tres pilares

### Separar ámbito y medio de pago

Personal/Hogar deben mantenerse como ámbitos presupuestarios. Banco, billetera, efectivo y tarjeta identifican dónde está el dinero o cómo se financia la compra. El titular/pagador es una dimensión adicional cuando interesa controlar aportes o deudas entre personas.

No son tres libros desconectados. Son vistas coordinadas de las mismas operaciones. La representación física puede conservar varias tablas relacionadas; lo esencial es una identidad de origen y reglas únicas que eviten cargar o contar el mismo hecho dos veces.

Ejemplo: compra de heladera para Hogar, $600.000, en seis cuotas de $100.000 con una tarjeta personal.

| Perspectiva | Información que corresponde mostrar |
| --- | --- |
| Hogar | Compra familiar y compromiso de seis cuotas; $100.000 en cada período de vencimiento |
| Personal | Medio de pago/titular que financia la compra; no un segundo gasto de consumo personal |
| Tarjetas | Seis cuotas, resumen de cada período y saldo aún comprometido |
| Total consolidado | Una compra, no la suma del gasto familiar y del pago del resumen |

Si se desea analizar compras por fecha de adquisición, se puede mostrar el total de $600.000 en esa vista. Si se analiza presupuesto de pagos, se muestran $100.000 por mes. Son dos métricas distintas y no deben sumarse entre sí.

### Diferenciar asignación, aporte y reintegro

Distribuir un sueldo entre Personal y Hogar puede ser una asignación presupuestaria, sin transferencia bancaria. Debe llamarse asignación, no sugerir que el dinero cambió de cuenta real.

Pagar la tarjeta personal no demuestra que Hogar haya reintegrado dinero al titular. El código genera un ingreso de reintegro al registrar ese pago (`togglePago.js`). Puede representar una compensación interna, pero no debe presentarse como dinero efectivamente cobrado sin confirmación.

Si Personal y Hogar son bolsillos de una misma economía, las compensaciones internas se neutralizan al consolidar. Si representan patrimonios separados de personas, hay que conservar deudas, aportes y reintegros reales, con su propio estado. Simplificar no debe borrar esa diferencia.

## La proyección debe ser un motor central

Hoy las cuotas y recurrencias generan filas futuras. Esto permite anticipar pagos, pero la fila no distingue por sí sola cuánto de ese futuro está confirmado, cuánto es una repetición estimada y cuánto es solo presupuesto.

Propongo cuatro componentes visibles dentro de una única proyección:

| Componente | Ejemplo | Tratamiento |
| --- | --- | --- |
| Comprometido | Cuota 4/6 de una compra ya hecha | Importe y vencimiento conocidos, sujeto a ajustes explícitos |
| Recurrente estimado | Internet del próximo trimestre | Último importe o ajuste configurado; no confirmado |
| Variable presupuestado | Alimentos del mes próximo | Sobre mensual o estimación ajustable |
| Escenario | Compra que estamos evaluando | Simulación que no modifica el registro real |

La proyección debe conservar Personal, Hogar y Tarjetas como filtros, además de categoría y moneda. Los gráficos y las etiquetas deben operar sobre la misma base de detalle, incluso al aplicar Ctrl/Cmd+clic.

Un futuro sin compras cargadas no equivale a un futuro sin gastos. Una proyección que incluye cuotas e internet pero omite alimentos, transporte y gastos anuales debe informar que está incompleta. Conviene mostrar cobertura y supuestos, no inventar importes.

El horizonte debe ser móvil: 3, 6 o 12 meses, más la posibilidad de consultar el final de compromisos de mayor duración. Resumen calcula actualmente desde meses anteriores hasta diciembre del año seleccionado; eso limita la continuidad de planificación entre diciembre y enero (`getDashboardData.js`).

Al llegar el consumo real, la estimación debe quedar conciliada o reemplazada para evitar sumar ambas. Para cuotas, el compromiso nace de una compra; para recurrencias, una regla produce estimaciones que luego se confirman. No es necesario cambiar todas las tablas de una vez para introducir esa distinción.

## Hallazgos que conviene resolver antes de ampliar la confianza en los indicadores

### 1. Resumen y asistente calculan gastos de forma diferente

`getDashboardData.js` excluye `CAT_PAGO_TC` de los gastos operativos para no duplicar compras. `aiAdvisor.js` agrega los egresos del mes sin esa exclusión. En un mes con compra imputada y pago de resumen, el asistente puede contar ambos aunque Resumen no lo haga.

Además, `margenAhorroReal` se calcula como ingresos menos gastos fijos, sin restar variables, y se limita a cero. Es un margen antes de variables, no ahorro real; tampoco muestra el déficit. La IA debería recibir métricas ya calculadas por el mismo servicio que alimenta la interfaz.

### 2. Ahorro e inversión se incluyen como ingresos/egresos ordinarios

`createAhorro.js` registra un depósito como egreso y un retiro como ingreso. `createInversion.js` hace algo equivalente para compra/venta. Resumen no los separa sistemáticamente del consumo.

Puede mantenerse una vista de salidas incluyendo ahorro, pero debe distinguir consumo, dinero reservado y transferencias de patrimonio. Retirar ahorros no debe mejorar artificialmente el indicador de ingresos ganados.

Hay también una inconsistencia de unidades a revisar: `createInversion.js` convierte a ARS una operación USD y guarda ese importe convertido en el movimiento junto con `moneda: 'USD'`. Debe conservarse por separado importe nativo y contravalor; de otro modo el agregador puede tratar pesos como dólares.

### 3. La proyección TC no tiene una única definición

`getProyeccionTC.js` suma registros futuros por su mes y agrega estimaciones de impuestos. `TarjetasModule.js` también dispone de una proyección local que extrapola cuotas/recurrencias desde los consumos del mes. El uso del resultado remoto depende de selección de tarjeta y filtros.

Por lo tanto, filtrar puede cambiar la base y la metodología, además del subconjunto. La proyección filtrada puede desconocer operaciones futuras que no aparecen en el mes seleccionado. La solución es obtener un detalle futuro común y agregarlo con las mismas reglas para todas las vistas.

El endpoint de proyección agrega importes sin separarlos por moneda. No corresponde sumar $100.000 y US$100 como 100.100 de una misma unidad. Las estimaciones de impuestos usan porcentajes y clasificación de comercios codificados: deben ser configurables, trazables y validados para el caso aplicable. Este análisis no valida su vigencia tributaria.

### 4. Historial de resúmenes y pagos insuficientemente explícito

La tarjeta conserva totales/cierre/vencimiento actuales, en vez de un resumen histórico completo por período. Los estados de pago se guardan en un mapa de logs. Eso complica responder qué informó el banco en cada mes y qué parte se abonó.

Seleccionar compras y marcarlas pagadas no equivale a registrar un abono parcial arbitrario del resumen. Si se quiere controlar financiación o pago mínimo, se necesita resumen, abonos, saldo remanente, intereses y ajustes; si no se admite, debe quedar claro el alcance del registro.

### 5. Metas y presupuestos necesitan una definición más concreta

Las categorías admiten `presupuesto_mensual`, pero no encontré un flujo central completo de plan mensual por ámbito, período y moneda con comparación real/proyectado. Calcular un gasto como porcentaje del sueldo tampoco equivale a reservar un presupuesto: si se carga como movimiento puede confundirse con consumo efectivo.

El progreso de meta suma ahorro e inversiones de la cuenta, sin vincular necesariamente esos fondos a esa meta. Metas y topes se guardan en localStorage por usuario: no asegura continuidad PC/celular ni separación de objetivos por ámbito. Conviene persistir objetivos y reservas compartidos entre dispositivos.

Un tope de TC del 25% puede ser una preferencia, pero no define por sí solo salud financiera. Pagar compras habituales con tarjeta y cancelar el resumen completo es distinto de financiar deuda. Deben pesar los compromisos totales y la capacidad de pago.

### 6. Gastos compartidos y uso familiar no son sinónimos

El módulo CC registra por separado quién pagó y qué parte corresponde a cada uno; su alta no genera automáticamente un movimiento de gasto del libro principal. La documentación menciona liquidación/clearing, pero no encontré un flujo completo de liquidación en la interfaz/controladores revisados. Hace falta precisar si informa reparto, deuda acumulada o deuda del mes.

Para una economía familiar común, no obligaría a usar CC: alcanzan ámbito Hogar y, si se necesita, aportes por persona. Para patrimonios separados o terceros, se mantiene como herramienta de deuda y reintegro vinculada al gasto original.

El modelo de propiedad revisado está centrado en un usuario: una cuenta Hogar y un contacto no equivalen a acceso compartido con permisos para integrantes. Eso solo debe ampliarse si se requiere que varias personas carguen o consulten con sus propias identidades.

## Una interfaz más simple sin perder funciones

Recomiendo conservar Resumen como entrada y organizar el uso principal en tres perspectivas: Familia, Personal y Tarjetas. Familia/Personal pueden ser filtros del mismo Resumen, sin duplicar pantallas. El selector de período y los gráficos históricos/proyectados siguen presentes.

En cada ámbito mostraría primero:

- Resultado previsto del mes, con desglose de confirmado/estimado.
- Compromisos pendientes y próximos vencimientos.
- Presupuesto restante para variables, indicando si incluye dinero reservado.

Debajo: evolución histórica/futura, distribución por categorías y listado actual. No reemplazaría los gráficos por una única cifra. Deben responder cuánto, cuándo y por qué.

Formulario inicial: descripción, importe, fecha, ámbito, categoría y medio de pago. Tarjeta y cuotas solo se solicitan cuando corresponden; recurrencia, reparto y anticipación aparecen como opciones contextuales. Pagar con débito/efectivo al registrar una compra puede proponer Pagado, con posibilidad de dejar Pendiente para obligaciones futuras.

Ahorro, inversiones, mercado y deudas con terceros se mantienen como herramientas complementarias. No deben dominar la pantalla principal de los tres pilares ni ser requisitos para registrar una compra.

## Criterios de aceptación para una mejora gradual

1. Una compra familiar con TC aparece en Hogar y Tarjetas, pero se cuenta una sola vez en el gasto consolidado.
2. El pago del resumen modifica caja/deuda y estados, sin generar otro consumo ni un reintegro ficticiamente cobrado.
3. Web, Telegram y gráficos muestran las mismas métricas para el mismo ámbito, mes y moneda.
4. Una cuota conocida aparece en los meses correctos hasta finalizar; no vuelve a proyectarse encima de otra cuota ya generada.
5. Los filtros cambian las operaciones incluidas, no el método de proyección ni los impuestos aplicados.
6. La confirmación real de una recurrencia reemplaza su estimación; no la duplica.
7. Diciembre permite consultar los doce meses siguientes sin perder compromisos en enero.
8. Un objetivo reservado para vacaciones no cuenta simultáneamente como disponible para una compra y para emergencias.
9. Ningún gráfico mezcla importes ARS/USD sin conversión identificada y fechada.
10. Una transferencia entre fondos propios no aumenta ingresos ganados ni consumo familiar.

## Orden recomendado

Primero: acordar y unificar gasto, caja, ámbito, transferencia, saldo y proyección; corregir divergencias de cálculos y monedas. Después: separar confirmado/estimado/presupuestado y usar un motor común con horizonte móvil. Finalmente: simplificar formularios y vistas, sincronizar metas y, si hace falta, ampliar aportes familiares, conciliación y pagos parciales.

No recomiendo una reescritura completa ni reducir Fluxo a un anotador de gastos. La mejora buscada es conservar la potencia de análisis con menos carga y menos interpretaciones posibles de un mismo número.

## Referencias de criterio

La propuesta de producto es una evaluación del código y del objetivo declarado por el usuario. Como respaldo general de planificación familiar, CFPB distingue seguimiento de ingresos/gastos, calendario de facturas, presupuesto de caja y ahorro; su guía también destaca gastos poco frecuentes al construir un presupuesto realista:

- [Your Money, Your Goals: herramientas de presupuesto y flujo de caja](https://www.consumerfinance.gov/consumer-tools/educator-tools/your-money-your-goals/toolkit/).
- [Evaluar gastos, ahorros habituales y gastos menos frecuentes](https://www.consumerfinance.gov/owning-a-home/prepare/assess-your-spending/).

Son referencias de organización financiera general; no acreditan reglas tributarias argentinas ni constituyen una recomendación de inversión.

## Implementación posterior al diagnóstico

La versión 6.7.0 implementa el modelo compartido de métricas, planificación mensual con presupuestos/reservas/simulaciones, consolidación de ámbitos propios dentro del plan, proyección TC desde vencimientos persistidos con detalle filtrable y monedas separadas, horizonte móvil, metas/límites sincronizados y eliminación del reintegro automático al pagar TC. El detalle de cambios y límites vigentes está en documentacion_maestra_fluxo.md. Las afirmaciones de este diagnóstico corresponden al código base 69d7d6c; no describen como pendientes las correcciones posteriores.
