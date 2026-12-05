# Fluxo — Manual de Usuario Completo y Actualizado

**Fluxo** es una plataforma integral de gestión financiera personal y familiar, diseñada con arquitectura multi-tenant, soporte bimonetario nativo (ARS / USD) y asistencia financiera inteligente impulsada por IA (FluxoAI / Gemini).

---

## 1. Visión General y Filosofía de Diseño

Fluxo organiza las finanzas a través de tres pilares fundamentales:
1. **Entornos Presupuestarios (Multi-Cuenta)**: Permite separar la contabilidad en cuentas lógicas independientes (ej. `Personal`, `Hogar`, `Negocio`) manteniendo trazabilidad completa en operaciones cruzadas (clearing y reintegros).
2. **Criterio de Devengamiento vs. Pago Diferido**:
   - Los gastos en efectivo o transferencia se imputan al día de la transacción.
   - **Regla de Oro en Tarjetas de Crédito**: Los consumos realizados con tarjeta de crédito se imputan **siempre a la fecha de vencimiento del resumen** (`stVto`), difiriendo el egreso de liquidez al período en que efectivamente se produce la salida de fondos.
3. **Control Dual de Pagos (Saldados vs. Pendientes)**: Visión clara entre los compromisos devengados y aquellos que ya fueron efectivamente cancelados en el mes.

---

## 2. Barra Superior (Topbar Global)

Accesible desde cualquier sección de la app:
- **Selector de Cuenta / Entorno**: Alterna entre cuentas principales (ej. `Personal`, `Hogar`). Todo el dashboard, movimientos, gráficos y KPIs se reconfiguran en tiempo real para la cuenta seleccionada.
- **Selector de Mes / Período**: Navega hacia meses pasados o proyecciones futuras (formato `Mes de AAAA`).
- **Switch Bimonetario (ARS / USD)**: Convierte todos los valores visibles de la aplicación utilizando la cotización del Dólar MEP en tiempo real (vía APIs de mercado).
- **Botón FluxoAI (`✨ FluxoAI` / `✦ FluxoAI`)**: Despliega el panel lateral de asistencia inteligente estilo WhatsApp.
- **Centro de Notificaciones (`🔔` con badge)**: Alertas automáticas de vencimientos de resúmenes de tarjeta, fechas de cierre y finalización de cuotas.
- **Acceso Rápido a Configuración (`⚙️` / `Ajustes` en header)**: Abre el panel de administración maestra del sistema.

---

## 3. Módulo Dashboard (Inicio)

Pantalla de inicio que consolida el estado patrimonial del mes seleccionado:
- **Tarjetas de Métricas Vitales (KPIs)**:
  - **Ingresos Totales**: Suma de sueldos, aportes y otros créditos del mes.
  - **Gastos Totales**: Suma de egresos, desagregados visualmente en **Saldados** y **Pendientes**.
  - **Balance / Resultado Neto**: Diferencia entre ingresos y gastos (`Ingresos - Gastos`).
- **Carrusel de Mercados en Vivo**: Cotizaciones instantáneas de Dólar MEP, CCL, Blue, Riesgo País e instrumentos financieros.
- **Accesos Rápidos a Módulos**: Botones a los módulos habilitados de la cuenta. Los movimientos se consultan y cargan desde Resumen.

---

## 4. Movimientos dentro de Resumen

Es el registro contable detallado de todos los ingresos y gastos de la cuenta activa.

### 4.1 Organización y estado
Los registros se organizan en Ingresos y Gastos; dentro de cada grupo aparecen las categorías y sus movimientos. Usá búsqueda o Filtros para acotar la lista. Cada fila abre su detalle con clic o Enter, y Nuevo movimiento abre el formulario de alta.

Para gastos por débito, transferencia o efectivo, presioná Pendiente para marcar Pagado, o Pagado para volver a Pendiente. Los consumos de tarjeta de crédito se saldan al registrar el pago de su resumen. El estado es un registro interno y no ejecuta pagos bancarios.

### 4.2 Carga de Movimientos (Modal de Alta)
- **Tipo de Movimiento**:
  - `Ingreso`: Ingreso de dinero. Admite **Split Multi-Cuenta (%)** para distribuir un salario entre Personal y Hogar de manera automática.
  - `Gasto`: Salida de fondos.
- **Modalidad de Cálculo de Monto**:
  - **Monto Fijo**: Carga tradicional de importe en moneda seleccionada.
  - **% sobre Ingresos de la Cuenta**: Calcula dinámicamente el monto en función de los ingresos percibidos en el mes de la cuenta destino.
    - Botones predeterminados:
      - `25% (Super)`: Presupuesto para supermercado (25% de los ingresos de la cuenta).
      - `÷ 5.5 (Verdu)`: Presupuesto para verdulería (supermercado / 5.5 = 4.55% de los ingresos).
      - `1%`, `5%`, `10%` y campo numérico libre para cualquier porcentaje.
    - Muestra en tiempo real el total de ingresos de la cuenta y el monto exacto calculado antes de guardar.
- **Frecuencia / Tipo de Egresos**:
  - `Simple / Contado`: Impacta exclusivamente en la fecha indicada.
  - `En Cuotas`: Solicita número de cuota actual y cuotas totales (ej. 1/6), proyectando automáticamente los meses subsiguientes.
  - `Recurrente`: Gastos fijos continuos (servicios, alquiler, cuotas de colegios) que se replican mensualmente.

### 4.3 Badges y detalle
La modalidad aparece en un único badge: Simple, Recurrente, Cuota x/y o Última cuota. La descripción no repite el número de cuota. Abrí el detalle desde la fila para editar o eliminar, con los alcances disponibles para series y distribuciones.

### 4.4 Gráficos con filtros cruzados
La dona y las barras mensuales se ven junto a los movimientos. Clic en una categoría, mes o leyenda filtra los gráficos y la lista; Ctrl+clic (Cmd en Mac) suma/quita selecciones. Categorías y meses se combinan. Quitá chips o usá Limpiar selección para restaurar la vista.

---

## 5. Módulo de Tarjetas de Crédito

Administra plásticos bancarios y compras financiadas como medio de pago transversal.

### 5.1 Bento Cards de Plásticos
- Despliegue visual de cada tarjeta (ej. Visa Santander, Amex) con estética de plástico bancario, últimos 4 dígitos, saldo en ARS y saldo en USD.
- Opción `CONSOLIDADO` para ver la deuda acumulada de todas las tarjetas.
- **KPIs del Resumen**: Deuda Total, Incidencia Personal (lo que gastaste vos) e Incidencia Externa (gastos imputados a otras cuentas como Hogar).

### 5.2 Regla de Imputación al Vencimiento
- Al cargar o importar consumos de tarjeta, la fecha del consumo se establece en la **fecha de vencimiento del resumen** (`stVto`), difiriendo el gasto al período en que efectivamente se liquida.

### 5.3 Botón "💳 Pagar Resumen"
- Cuando el resumen cuenta con saldo pendiente, se habilita el botón de pago.
- Al confirmar:
  1. Registra un **EGRESO** en la cuenta de la tarjeta (Personal) por el total liquidado (`Pago Resumen: Visa Santander`).
  2. Confirma los **INGRESOS** por reintegros provenientes de Hogar por consumos familiares pagados con la tarjeta.
  3. Asegura en Hogar los **EGRESOS** correspondientes a esos consumos imputados.
  4. Marca todos los consumos del período como **Saldados ✓**.

### 5.4 Importación Inteligente de Resúmenes en PDF
- Permite subir el archivo PDF oficial emitido por el banco (ej. Visa Santander).
- El motor de IA extrae automáticamente:
  - Fechas de cierre y vencimiento.
  - Saldo en ARS y USD, y pago mínimo.
  - Lista completa de consumos discriminando cuotas (X/Y), compras en un pago, impuestos asociados (IVA, Sellos, Percepciones) y débitos automáticos.
  - Recuerda reglas de imputación aprendidas (ej. seguros, combustible, streaming).

### 5.5 Gráficos por Categoría en Tarjetas
- Switch `[ Gráficos ]` que despliega el gráfico Doughnut de consumos por rubro y el desglose de incidencia personal vs externa.

---

## 6. Módulo de Gastos Compartidos (Cuentas Corrientes)

Controla los saldos a favor o en contra con terceros (pareja, familiares, socios):
- **Listado de Contactos**: Balance neto con cada persona (verde = te debe, rojo = le debés).
- **Registro de Consumos Compartidos**: Permite dividir gastos indicando porcentajes o montos directos.
- **Liquidación / Clearing**: Opción para saldar deudas registrando movimientos de compensación en cuenta.

---

## 7. Módulo de Ahorro (Chanchito Bimonetario)

Gestión de fondos de reserva y patrimonio líquido:
- **Bóvedas / Subcuentas**: Creación de alcancías en ARS o USD (ej. Fondo de Emergencia, Vacaciones, Ahorro Inmobiliario).
- **Ingreso y Retiro de Fondos**: Transferencia de saldos entre la cuenta principal y el chanchito.

---

## 8. Módulo de Inversiones

Seguimiento de cartera y cotizaciones financieras:
- **Cartera de Activos**: Tickers de acciones, CEDEARs, Bonos Soberanos, LECAPs y Obligaciones Negociables.
- **Monitor Global de Mercados**:
  - Dólar MEP, CCL, Blue y Riesgo País actualizados.
  - Cotizaciones en vivo de bonos argentinos (AL30, GD30, etc.), tasas de LECAPs y rendimientos de ONs en dólares.
  - Índices globales y commodities (S&P 500, Nasdaq, Petróleo, Oro, Cripto).

---

## 9. Asistente Inteligente (FluxoAI / Gemini 3.8 Flash)

Chatbot financiero inteligente integrado en panel lateral, potenciado por **Google Gemini 3.8 Flash** (el último modelo disponible de Google de ultra alta velocidad y comprensión multimodal):
- **Motor de Inteligencia de Última Generación**:
  - Utiliza de forma nativa **Gemini 3.8 Flash** como modelo primario con redundancia en cascada en la serie 3.x Flash (`3.8` → `3.6` → `3.5` → `3.0`), garantizando respuestas ultra rápidas (< 2s) y máxima precisión de análisis.
- **Experiencia de Conversación Progresiva (Estilo WhatsApp)**:
  - Al abrirse, la ventana se posiciona directamente en el último mensaje de la conversación.
  - Al deslizar hacia arriba (`scrollTop <= 40px`), carga de 10 en 10 los mensajes anteriores manteniendo fija la posición de pantalla.
- **Asesoría Financiera Personalizada**:
  - Analiza la salud financiera con la regla 50/30/20 evaluando los porcentajes de cada categoría sobre gastos y sobre ingresos.
  - Alertas sobre compromisos pendientes de pago antes de los vencimientos.
- **Extracción de Movimientos desde Archivos**:
  - Al adjuntar facturas, tickets o resúmenes bancarios (PDF/imágenes), extrae las transacciones y ofrece un botón directo para incorporar todos los movimientos a la cuenta en 1 clic.
- **Notificaciones Proactivas y Bot de Telegram**: Envío automático de alertas de cierres y vencimientos de resúmenes de tarjeta vía webhook con Gemini 3.8 Flash.

---

## 10. Panel de Configuración y Administración (⚙️)

Accesible desde el ícono de engranaje:
1. **Cuentas Principales**: Alta, edición y configuración de módulos activos por cuenta.
2. **Tarjetas de Crédito**: Gestión de plásticos, límites, fechas de cierre/vencimiento y cuenta vinculada.
3. **Categorías**: Catálogo personalizado de ingresos y gastos.
4. **Subcuentas de Ahorro**: Gestión de bolsas del chanchito.
5. **Contactos**: Directorio para cuentas corrientes compartidas.
6. **Recordatorios**: Configuración de alertas automáticas para Telegram y Web.

## Consistencia visual — 6.6.0, 6 de octubre de 2026

Resumen, Tarjetas, Gastos compartidos, Ahorro e Inversiones comparten el mismo componente de distribución: indicadores arriba, operaciones a la izquierda y Top Categorías y evolución a la derecha. Los paneles específicos, como el carrusel de tarjetas, continúan debajo. En escritorio (más de 1200 px), el alto del listado coincide con la columna de gráficos y las operaciones tienen scroll propio. En tablet y celular el contenido recupera el flujo de página; los gráficos pasan a dos columnas o una según el ancho.

Los importes de grupos, categorías y filas comparten el borde derecho; los indicadores y resúmenes usan cifras tabulares y alineación derecha. La tipografía se centraliza en Inter con respaldo del sistema, escala de 12/14/16/20/28 px para anotaciones, cuerpo, títulos, encabezados e indicadores. Los gráficos usan la misma familia y escala; se conservan los estilos de marca de los plásticos. Espaciado, radios, controles y tarjetas usan variables compartidas.

Se mantienen filtros cruzados, Ctrl/Cmd+clic, estados de pago, detalle de filas y habilitación por cuenta. Pruebas de navegador cubren las cinco secciones a cuatro anchos, coherencia de fuentes, igualdad de alturas, scroll de un listado de 40 gastos y alineación de importes. Esta actualización no cambia datos ni requiere migraciones.

## Planificación por ámbito y moneda — 6.7.0, 4 de diciembre de 2026

Los tres pilares siguen siendo control familiar, personal y tarjetas, con histórico y proyección. Se agrega Planificación en Resumen: ámbito actual o consolidado de ámbitos propios, horizonte móvil de 3/6/12 meses y modal por mes. Permite definir ingreso esperado, reserva y presupuestos por categoría. Las categorías consumen el presupuesto al registrar gastos; se proyecta solamente el remanente. La reserva usa el mayor entre lo planificado y los aportes netos ya registrados. Los ingresos usan el mayor entre el plan y los registros. Simulaciones se restan del margen, sin crear compras ni repetirse al copiar presupuestos a otros meses. Los planes se guardan en preferencias del usuario por ámbito/moneda/mes; escritura transaccional y validación de propietario/categorías.

El resultado operativo excluye pagos de resumen, compensaciones internas, aportes/retiros de ahorro e inversión. Resumen, evolución, plan y contexto de IA reutilizan el modelo compartido. La lista conserva ahorro/inversión/pagos en un bloque separado. La IA resta gastos variables y admite resultados negativos. Las consultas de proyección de Telegram usan las mismas reglas y separan monedas. El pago TC deja de crear automáticamente ingresos de reintegro; conserva los asientos históricos sin borrarlos.

La proyección TC suma vencimientos ya persistidos una sola vez, entrega detalle filtrable y agrega por moneda. El gráfico usa ese detalle para todas las selecciones, sin extrapolar de nuevo cuotas del mes. Incluye impuestos efectivamente registrados y deja de inventarlos por nombre de comercio o provincia supuesta. Informa que faltan compras nuevas e impuestos no cargados. Recurrentes de meses futuros se identifican como estimados; las cuotas conocidas como comprometidas. Al consultar Resumen se incluyen once meses anteriores y once posteriores, y el gráfico permite Próximos 12M, cruzando diciembre/enero.

Metas y límites guardados desde la interfaz se sincronizan en preferencias por ámbito y moneda; valores locales antiguos se leen como respaldo hasta el próximo guardado explícito. El objetivo puede vincularse a una alcancía y su progreso deja de sumar automáticamente toda la cartera de inversiones. Las propuestas de meta/límite del chat requieren Guardar en este ámbito; abrir mensajes históricos no vuelve a aplicarlas. Los escenarios del plan no equivalen a compromisos ni saldos bancarios.

Se corrige la unidad nativa de nuevas compras/ventas USD en el movimiento de inversión. Para lectura de movimientos USD anteriores con origen vinculado, se obtiene el importe nativo desde cantidad/precio de la inversión, sin modificar registros históricos. Las referencias de mercado y rendimientos no forman parte de este cálculo.

Validación: 31 pruebas Node, 32 aserciones PostgreSQL con rollback de fixtures. Navegador con API simulada: cinco secciones a cuatro anchos, formularios, filtros cruzados, monedas, scroll, plan con presupuestos/reserva/simulación, copia mensual y recuperación desde API. Se corrigen handlers inline de hover que violaban CSP, reemplazados por CSS. Los modales esperan el guardado, evitan confirmaciones duplicadas y muestran errores sin cerrar.

Límites: no se incorporan conciliación de saldos bancarios, financiación/intereses de tarjeta, resumen histórico formal ni colaboración entre identidades familiares. Los pagos parciales siguen siendo selección de consumos; no representan abonos arbitrarios de una deuda bancaria. Estimación recurrente se infiere de serie/mes y estado pagado, sin nuevo estado contable confirmado en base. No se borran ni reconstruyen automáticamente series antiguas. Planificar no ejecuta transferencias. El consolidado del plan agrega ámbitos propios; los gráficos/listas conservan el ámbito global seleccionado.

## Correcciones responsive — 6.7.1, 4 de diciembre de 2026

Menú móvil con un único logo, cierre propio, Escape, cierre por fondo y foco contenido en el drawer. El modo contraído de escritorio se conserva al cambiar de tamaño, pero no afecta el ancho ni los logos del móvil. El encabezado usa filas explícitas: navegación/acciones y contexto (mes compacto, ámbito y moneda), evitando que los controles empujen el contenido. Mantiene selector nativo de mes y nombres accesibles en acciones de icono.

Grillas de indicadores con columnas flexibles para tablet y una columna en celular; cifras grandes y descripciones extensas respetan los límites. Búsqueda y filtros reciben posiciones separadas; importes y estados conservan su alineación en filas. En móvil, flechas de carrusel debajo del plástico para que el conjunto no desborde los paneles. Las vistas y cálculos financieros no cambian.

Verificación: cinco módulos en 1440/1024/768/390 px; casos con montos familiares y textos largos en 320/360/390/412/600/768/820/1024/1440 px; emulación móvil táctil 412 px y DPR 3; prueba de un solo logo, foco, cierre y temas. Se conservan los checks funcionales de filtros cruzados, planificación, pagos y formularios. Las pruebas de navegador son emuladas, no una certificación en dispositivos físicos.


## Ahorro mensual y circuitos de inversiones (6.8.0)

En **Ahorro → Configurar ahorro mensual**, elegí cuánto querés apartar en la cuenta, mes y moneda actuales. El objetivo reduce el margen del mes, pero el dinero aparece en las alcancías recién cuando registrás el depósito. Cambiar este objetivo conserva los presupuestos y simulaciones del plan.

Para invertir dinero que ya estaba en una alcancía, registrá un **Retiro** en Ahorro y elegí **Inversiones (saldo del bróker)** como contraparte. En Inversiones, registrá la compra con origen **Saldo ya depositado en el bróker**. Así no se descuenta el mismo dinero dos veces. La operación inversa es un depósito en Ahorro desde Inversiones.

Si transferiste dinero directamente de cuenta al bróker, usá **Inversiones → Transferencias del bróker → Registrar fondeo o retiro**. Después registrá las compras con saldo del bróker. Usá **Directo desde cuenta corriente** solo para una compra cuyo fondeo no hayas registrado por separado.

Una venta deja dinero en el bróker. Para reflejar su retorno a la cuenta, registrá un **Retiro** del bróker. Esos retornos liberan margen y no se cuentan como sueldo ni como ingresos por ventas de servicios. Son registros de operaciones que ya hiciste; Fluxo no mueve dinero.

El neto mensual descuenta el flujo real a ahorro/inversiones y la parte del objetivo aún por aportar. Cada moneda tiene su propio cálculo. El acumulado de una alcancía depende de todos sus depósitos y retiros registrados hasta el mes seleccionado.


## Proyectar y confirmar un gasto (6.9.0)

Las cuotas y repeticiones ya cargadas se muestran automáticamente en los meses siguientes. Para esos gastos, revisá el movimiento del mes y corregí el importe si cambió. Un gasto que todavía no cargaste puede anotarse como gasto previsto.

Ejemplo ilustrativo: esperás un ajuste de matrícula de $100.000 en marzo.

1. En **Resumen → Planificación → Ver los próximos meses**, elegí marzo y abrí su plan.
2. Usá **Agregar gasto previsto**, escribí «Ajuste matrícula Adoratrices» e ingresá $100.000. Guardá el plan. La proyección de marzo ya descuenta ese monto.
3. Cuando llegue marzo y conozcas el importe, presioná **Confirmar gasto**. Si finalmente son $110.000, indicá ese importe, la fecha y la categoría. Si ya registraste el gasto, elegilo en **¿Ya está cargado?**.
4. Al confirmar, queda un solo movimiento y desaparece la previsión. La diferencia de $10.000 ajusta el cálculo, salvo que el gasto ya estuviera cubierto por un presupuesto de esa categoría. No se duplica el gasto al repetir la confirmación.
5. Si pagaste por transferencia, débito o efectivo, marcá el movimiento como pagado cuando corresponda. Si fue con tarjeta, cargá primero el consumo en Tarjetas, vinculalo al confirmar y registrá el pago del resumen desde Tarjetas.

**Te quedaría este mes** incluye ingresos esperados, gastos cargados, repeticiones estimadas, presupuesto restante, ahorro y gastos por confirmar. **Te queda según lo cargado**, en la tarjeta del resumen, usa los movimientos y el ahorro; el plan agrega además tus presupuestos y gastos previstos. Ninguno representa el saldo de tu banco.


## Ayudas «!» (6.10.0)

Buscá el **!** junto a los indicadores, gráficos y campos financieros. Explica qué estás viendo, cómo se calcula y qué datos incluye. Por ejemplo, la ayuda de «Te quedaría este mes» detalla qué gastos, presupuestos y ahorro se descuentan; la de Tarjetas aclara los vencimientos y los impuestos conocidos.

En PC, pasá el mouse o hacé clic. También podés llegar con Tab y abrir con Enter. En celular o tablet, tocá el **!**. Para cerrar, tocá otra vez, tocá afuera o presioná Escape. Si estás dentro de un formulario, el primer Escape cierra la ayuda y deja el formulario abierto.
