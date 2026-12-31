const entry=(title,text)=>({title,text});
const common={
  'impacto virtual':entry('Cambio respecto de los registros','Diferencia entre el resultado del escenario y la base registrada del mes. Incluye ingresos adicionales, compras virtuales, presupuestos restantes y el cambio de reserva para ahorro.'),
  'simulador':entry('Planificación virtual','Probá gastos, compras en cuotas e ingresos futuros. Guardar, editar o quitar un escenario solo cambia esta herramienta; nunca crea movimientos, consumos ni depósitos.'),
  'con este escenario':entry('Resultado simulado','El mayor entre ingresos registrados y el ingreso total estimado, más ingresos virtuales adicionales, menos gastos registrados, presupuesto restante, ahorro previsto y compras virtuales. No equivale al saldo bancario.'),
  'segun registros existentes':entry('Punto de partida','Ingresos menos gastos registrados, flujo neto hacia ahorro o inversión y aporte pendiente al objetivo de ahorro real. No incluye los importes virtuales de este simulador.'),
  'ingresos virtuales adicionales':entry('Ingresos hipotéticos','Se suman solo al escenario. Si luego cargás el ingreso real, quitá la previsión correspondiente para evitar contar ambos.'),
  'gastos y compras virtuales':entry('Pago único o cuotas','El importe total se divide en cuotas sin interés desde este mes; la última absorbe el redondeo. Editar o quitar la compra en su mes de origen afecta todas sus cuotas virtuales. No crea consumos de tarjeta.'),
  'ingreso total estimado (opcional)':entry('Ingreso base del escenario','Se usa el mayor entre este valor y los ingresos registrados. Se suman aparte los ingresos adicionales virtuales. Cero mantiene el ingreso registrado.'),
  'ahorro virtual a reservar':entry('Reserva hipotética','Reduce el resultado simulado sin modificar el objetivo del módulo Ahorro ni crear depósitos.'),
  'pagos pendientes':entry('Pagos pendientes','Suma de los gastos registrados del período que todavía no están marcados como pagados. No se vuelve a sumar al gasto: es una parte del total, no un gasto adicional.'),
  'presupuesto todavia sin gastar':entry('Presupuesto restante','Por cada categoría: máximo entre presupuesto menos gastos cargados y cero. Ejemplo: presupuestaste $100.000 y cargaste $30.000; la proyección reserva los $70.000 restantes.'),
  'presupuesto restante':entry('Presupuesto restante','Es la parte de tus presupuestos que todavía no consumieron los movimientos de esa categoría. Se agrega para prever lo que falta gastar y evitar sumar dos veces las compras ya cargadas.'),
  'gastos ya cargados':entry('Gastos con importe definido','Suma de gastos y cuotas cargados para ese mes, sin las repeticiones futuras que se muestran como estimadas. Los pagos del resumen y transferencias de ahorro o inversión no se cuentan otra vez como consumo.'),
  'repeticiones estimadas':entry('Repeticiones estimadas','Gastos recurrentes cargados en meses futuros, como servicios y suscripciones. Se proyecta el importe que registraste; no se calcula un aumento automático por inflación.'),
  'para ahorro':entry('Ahorro que se descuenta del plan','Flujo neto registrado hacia ahorro o inversión, más lo que falta aportar al objetivo del mes. Los aportes ya realizados cubren el objetivo; pasar una alcancía al bróker no vuelve a descontar ese dinero.'),
  'cuanto esperas cobrar':entry('Ingreso previsto','Estimación de ingresos del mes para esta cuenta y moneda. La planificación usa el mayor entre este valor y los ingresos registrados; no suma ambos. No crea un sueldo ni otro movimiento.'),
  'cuanto queres ahorrar':entry('Objetivo de ahorro del mes','Importe que querés apartar en esta cuenta, mes y moneda. Reduce el margen del plan. El dinero aparece en las alcancías cuando registrás el aporte, no al guardar el objetivo.'),
  'repetir estos valores':entry('A qué meses se aplica','Copia ingresos previstos, ahorro y presupuestos a la cantidad de meses elegida, incluido este. Las compras e ingresos adicionales se guardan solo en su mes de origen. Revisá los meses siguientes antes de guardar.'),
  'cuenta':entry('Cuenta seleccionada','Separa Personal, Hogar y los demás ámbitos que creaste. La planificación puede sumar tus cuentas con «Todos los ámbitos»; para editar un escenario, seleccioná una cuenta.'),
  'meses a mostrar':entry('Período de la proyección','Muestra 3, 6 o 12 meses desde el mes seleccionado. Cambia lo que ves, sin crear ni repetir movimientos por sí solo.'),
  'cuenta asociada':entry('Cuenta asociada','Determina a qué cuenta pertenece esta tarjeta, alcancía o contacto. Elegí Hogar o Personal según dónde quieras organizar y consultar sus registros.'),
  'meta de ahorro en ars':entry('Meta mensual en pesos','Es una referencia para organizar tu ahorro. Se guarda por cuenta y mes, sin crear depósitos ni reducir el disponible.'),
  'meta de ahorro en usd':entry('Meta mensual en dólares','Se guarda en dólares para esta cuenta y mes. No se convierte a pesos ni reduce el disponible del Resumen.'),
  'moneda':entry('Moneda del registro','ARS y USD se guardan y calculan por separado. Una equivalencia informativa no cambia la moneda de la operación ni crea una compra o venta de dólares.'),
  'tipo de movimiento':entry('Ingreso o gasto','Ingreso es dinero que recibís; gasto es un consumo. Los aportes y retiros de ahorro, inversiones y pagos de tarjeta tienen reglas propias para no contarse como sueldo ni duplicar consumos.'),
  'categoria':entry('Categoría del gasto','Agrupa movimientos del mismo rubro y permite filtrarlos. Los gastos cargados en una categoría consumen el presupuesto que le asignaste.'),
  'frecuencia':entry('Cada cuánto se repite','Define la separación entre registros de una serie. La cantidad de períodos determina hasta dónde se crea la repetición; no se prolonga indefinidamente por sí sola.'),
  'periodos':entry('Cantidad de repeticiones','Número de períodos que se crean, incluido el primero, según la frecuencia elegida. Revisá la fecha inicial para no duplicar una serie existente.'),
  'cuota actual':entry('Cuota de este período','Posición de la cuota que estás cargando dentro del total. Si cargás 3 de 6, se incluye esa cuota y se proyectan las tres restantes.'),
  'cuotas totales':entry('Cantidad total de cuotas','Número total de cuotas de la compra, no las que faltan. Revisá la modalidad del monto: el formulario puede permitir ingresar el total de la compra o el valor de una cuota.'),
  'total de cuotas':entry('Cantidad total de cuotas','Cantidad total de cuotas de la compra. Al cargar una cuota intermedia solo se incluyen esa cuota y las restantes. Revisá la modalidad del monto para distinguir total de compra y valor de cuota.'),
  'modalidad del monto':entry('Total de compra o valor de cuota','Indica qué importe estás ingresando: el total de la compra o el valor de una cuota. Fluxo muestra el cálculo antes de guardar. Elegir una modalidad incorrecta puede multiplicar o dividir indebidamente el gasto.'),
  'porcentaje (%)':entry('Porcentaje de distribución','Parte del importe que se asigna al destino elegido. El resto queda en la cuenta de origen. Las partes conservan el importe total, con ajuste de redondeo a centavos.'),
  'fluxoai':entry('Qué hace FluxoAI','Responde usando el contexto financiero disponible y puede proponer registros o metas para que los revises. Las propuestas no son movimientos hasta confirmarlas. No ejecuta transferencias bancarias ni conoce fechas de cobro que no estén informadas.'),
  'medio de pago':entry('Cómo se paga','Transferencia, débito y efectivo permiten marcar el movimiento como pagado manualmente. Los consumos con tarjeta de crédito se saldan al registrar el pago del resumen.'),
  'contraparte de la transferencia':entry('De dónde viene o a dónde va','Cuenta corriente afecta el margen de esa cuenta. Inversiones mueve el registro entre una alcancía y el bróker, sin descontar nuevamente dinero que ya habías apartado.'),
  'origen de fondos de la compra':entry('Evitar descontar dos veces','Elegí saldo del bróker si ya registraste un fondeo o el dinero estaba allí. Elegí cuenta corriente solo si la compra salió directamente de la cuenta y no registraste su fondeo aparte.'),
  'direccion':entry('Fondeo o retiro','Cuenta corriente → Bróker registra dinero que apartaste para invertir. Bróker → Cuenta corriente registra su retorno. Una venta dentro del bróker no equivale a este retiro.'),
  'importe real (usd)':entry('Importe definitivo en dólares','Reemplaza el importe estimado en USD, sin convertirlo a pesos. Si ya cargaste el gasto, vinculá ese movimiento para no duplicarlo.'),
  'ya esta cargado?':entry('Usar un movimiento existente','Elegí el gasto del mismo mes, cuenta y moneda si ya lo registraste. Se retira la previsión sin crear otro gasto ni cambiar el pago del movimiento elegido.'),
  'modulos activos':entry('Qué se muestra en esta cuenta','Habilita las secciones que querés usar en esta cuenta. Ocultar un módulo no elimina sus registros; cada cuenta puede mostrar módulos diferentes.'),
  'jerarquia / grupo (opcional)':entry('Agrupar categorías','Permite organizar categorías bajo un grupo para leer sus totales. No crea movimientos ni cambia el importe de los que ya existen.'),
  'cuentas principales':entry('Personal y Hogar separados','Organizá movimientos y módulos en cuentas distintas. Son ámbitos dentro de Fluxo; no son conexiones automáticas con cuentas bancarias.'),
  'categorias':entry('Organizar tus gastos e ingresos','Clasifican los movimientos para consultar gráficos y presupuestos. Usar siempre la misma categoría para un rubro mejora las comparaciones entre meses.'),
  'alcancias':entry('Dinero apartado por objetivo','Cada alcancía agrupa depósitos y retiros registrados en una moneda. Configurar un objetivo de ahorro no agrega dinero a su saldo.'),
  'top categorias':entry('Cómo leer la distribución','Agrupa los importes por categoría para el período y moneda de la vista. En gráficos con filtro cruzado, seleccioná un segmento o etiqueta; Ctrl o Cmd + clic permite sumar selecciones.'),
  'monto objetivo':entry('Meta total','Importe que querés alcanzar para un objetivo. Es distinto del aporte mensual que planeás hacer; el avance depende de los registros vinculados al objetivo.'),
};

const scopes={
  dashboard:{
    'te queda segun lo cargado':entry('Cómo se calcula lo que te queda','Ingresos menos gastos cargados del mes, menos el flujo neto hacia ahorro o inversión y, si hay una reserva activa, su aporte pendiente. En pesos incluye los consumos de tarjeta en USD al último dólar oficial de venta disponible, como estimación. No cambia la moneda del consumo ni duplica el pago del resumen. Las metas de ahorro informativas no se descuentan.'),
    'ingresos totales':entry('Ingresos del mes','Suma de ingresos registrados en esta cuenta, mes y moneda. Incluye la parte del sueldo asignada a esta cuenta. No suma retiros de ahorro, ventas de inversiones ni compensaciones de tarjeta como ingresos corrientes.'),
    'gastos totales':entry('Gastos del mes','Suma de consumos cargados del mes y moneda, tanto pagados como pendientes. Excluye pagos de resumen y transferencias a ahorro o inversión para no descontarlos dos veces.'),
    'flujo de fondos':entry('Ingresos y gastos por mes','Compara los movimientos registrados en cada mes. Balance es ingresos menos consumo, antes del ahorro y los presupuestos. Las repeticiones futuras son estimaciones y solo se incluyen los datos cargados.'),
    'modulos financieros':entry('Resumen por sección','Accesos a tarjetas, gastos compartidos, ahorro e inversiones habilitados para esta cuenta. Cada sección explica sus propios saldos; no todos deben sumarse como gastos.'),
    'balance':entry('Balance operativo','Ingresos menos gastos registrados. No descuenta por sí solo presupuestos futuros ni representa el saldo bancario.'),
  },
  tarjetas:{
    'consumos del mes':entry('Resumen en pesos','Importes de tarjetas del período. Si hay un resumen oficial asociado al período, puede usarse su total, que incluye impuestos y ajustes del banco. Los consumos en USD se muestran por separado.'),
    'consumos en dolares':entry('Resumen en dólares','Suma de consumos en USD o total oficial en dólares del período, si está disponible. La equivalencia en pesos es informativa; no cambia ni cancela la deuda en dólares.'),
    'tope tarjetas':entry('Tu límite de referencia','Preferencia que compara consumos con el ingreso y porcentaje que configuraste. Puede medir el total o solo tus consumos personales. No es el límite de compra del banco ni una regla universal de salud financiera.'),
    'flujo de fondos':entry('Próximos vencimientos de tarjeta','Suma de las cuotas y repeticiones registradas para cada mes de pago. No repite cuotas ya generadas ni agrega compras nuevas o impuestos desconocidos. Los servicios recurrentes futuros mantienen el importe cargado como estimación.'),
    'mis tarjetas':entry('Plásticos y resumen del mes','Elegí la tarjeta desde el carrusel. Los consumos se organizan en el período de vencimiento. El total oficial del banco puede diferir de la suma de compras por impuestos, créditos o ajustes.'),
    'gastos personales':entry('Consumos propios','Consumos de la tarjeta asignados a su cuenta o sin imputación externa. Se separan de los que asignaste a Hogar u otra cuenta. Los impuestos se presentan aparte.'),
    'gastos imputados':entry('Consumos asignados a otra cuenta','Parte de los consumos que asignaste a Hogar u otra cuenta. La compra se refleja allí para organizar el gasto, pero el resumen se sigue pagando desde la tarjeta. No demuestra que otra persona te haya reintegrado el dinero.'),
    'total tarjeta':entry('Total del período','Usa el total oficial del resumen cuando corresponde; si no lo hay, suma consumos e impuestos registrados. Separa pesos y dólares. Registrar un pago no vuelve a crear el consumo.'),
    'impuestos resumen':entry('Cargos y ajustes del banco','Suma de impuestos y percepciones identificados en el resumen; los créditos registrados pueden reducirla. No se inventan impuestos para meses futuros. Abrí el desglose para revisar cada concepto.'),
  },
  ahorro:{
    'ahorro en pesos':entry('Saldo acumulado en ARS','Todos los depósitos menos los retiros registrados en pesos hasta el fin del mes seleccionado. No es solo el ahorro de ese mes. El objetivo mensual no se suma al saldo.'),
    'ahorro en dolares':entry('Saldo acumulado en USD','Todos los depósitos menos los retiros registrados en dólares hasta el fin del mes seleccionado. Las equivalencias en pesos son informativas y dependen de una cotización disponible.'),
    'total consolidado':entry('Consolidación de alcancías','No se suman directamente pesos con dólares. Si hay ahorro en ambas monedas sin una conversión verificada, consultá los saldos separados en lugar de interpretar este indicador como un total convertido.'),
    'ahorro del mes':entry('Objetivo mensual','Lo que falta apartar de tu objetivo se descuenta del disponible proyectado. El avance muestra los aportes ya registrados hacia ahorro o inversión sin duplicar transferencias internas. Las alcancías solo cambian con movimientos registrados.'),
    'flujo de ahorro':entry('Aportes y retiros por mes','Agrupa depósitos y retiros registrados para ver cómo cambia tu ahorro. El saldo acumulado de las alcancías usa también movimientos de meses anteriores.'),
    'distribucion por alcancias':entry('Dónde está tu ahorro','Compara los saldos registrados de tus alcancías. Cada saldo resulta de sus depósitos menos retiros hasta el período seleccionado; los objetivos previstos no se incluyen como dinero depositado.'),
    'mis alcancias':entry('Ahorro por objetivo','Cada alcancía tiene su moneda y sus aportes y retiros. Pasar dinero al bróker reduce la alcancía y se registra desde Ahorro con Inversiones como contraparte.'),
  },
  inversiones:{
    'valor actual':entry('Valor de las tenencias','Cantidad que conservás de cada activo × cotización verificable. El total se expresa en pesos y necesita conversión disponible para activos en USD. Si faltan precios, se informa «Sin cotización» en vez de inventar un valor.'),
    'costo invertido':entry('Costo de lo que conservás','Costo de las posiciones todavía en cartera, calculado con promedio móvil y descontando el costo de las unidades vendidas. No es la suma histórica de todas tus compras ni el saldo de efectivo del bróker.'),
    'ganancia (p&l)':entry('Diferencia sobre la cartera actual','Valor actual menos costo de las posiciones que conservás. El porcentaje es esa diferencia dividida por su costo × 100. Depende de cotizaciones disponibles; no significa dinero ya retirado ni incluye por sí solo todo el resultado histórico de ventas.'),
    'flujo de inversiones':entry('Compras y ventas registradas','Agrupa las operaciones de inversión por período. Una venta deja fondos dentro del bróker. Para reflejar su retorno a la cuenta, registrá un retiro por separado.'),
    'distribucion de cartera':entry('Composición de tus posiciones','Muestra la participación de los activos en tu cartera según los datos de las posiciones. Su valoración depende de las cotizaciones disponibles. Los fondeos y retiros no son compras ni ventas de activos.'),
    'cartera':entry('Operaciones y tenencias','Las compras aumentan unidades y las ventas las reducen. Los fondeos y retiros se registran aparte. Al comprar, elegí de dónde salieron los fondos para evitar descontar dos veces el mismo dinero.'),
  },
  cc:{
    'mis gastos':entry('Gastos que pagaste vos','Suma del importe total de los consumos compartidos registrados con vos como pagador en el período. No equivale necesariamente a tu parte: el porcentaje de reparto determina cuánto corresponde a cada uno.'),
    'sus gastos':entry('Gastos que pagó la otra persona','Suma del importe total de los consumos registrados con la otra persona como pagadora en el período. Tu parte se determina con el porcentaje de reparto.'),
    'saldo neto':entry('Quién le debe a quién','Lo que te corresponde cobrar de gastos que pagaste, menos lo que debés de gastos pagados por la otra persona, según el reparto cargado. Positivo: te deben. Negativo: debés. No prueba que el reintegro se haya realizado.'),
    'flujo de fondos compartidos':entry('Quién pagó cada mes','Compara los importes registrados según quién pagó. El reparto de cada gasto determina las partes y el saldo entre las personas; no se reemplaza por dividir siempre por la mitad.'),
    'liquidacion & contactos':entry('Reparto con cada contacto','Permite consultar gastos y saldos con la otra persona. Los registros organizan lo que corresponde a cada uno, sin ejecutar transferencias bancarias.'),
  },
};

scopes.movimientos={
  ingresos:scopes.dashboard['ingresos totales'],gastos:scopes.dashboard['gastos totales'],
  'neto del mes':scopes.dashboard.balance,
  'evolucion mensual':scopes.dashboard['flujo de fondos'],
};
scopes.dashboard.ingresos=scopes.dashboard['ingresos totales'];
scopes.dashboard.gastos=scopes.dashboard['gastos totales'];
scopes.tarjetas['total en pesos']=entry('Resumen en pesos','Combina por tarjeta el resumen bancario guardado para el vencimiento seleccionado y, si falta, los consumos registrados. No mezcla pesos con dólares; los filtros de la lista no cambian el total de la factura.');
scopes.tarjetas['total en dolares']=entry('Resumen en dólares','Total nativo por tarjeta y mes de vencimiento. Sin resumen guardado se usa el detalle cargado. La equivalencia al dólar oficial de venta es informativa.');
scopes.tarjetas['objetivo mensual']=scopes.tarjetas['limite mensual']=entry('Objetivo mensual','Compara todas las tarjetas de esta cuenta con el ingreso del mes y moneda seleccionados. Podés medir todos los consumos o solo los propios y usar como base ingresos o sueldo. No es el límite de crédito del banco.');
scopes.tarjetas['detalle de facturacion']=entry('Detalle de facturación','El selector superior cambia tarjeta o consolidado. Los consumos propios e imputados muestran los registros; el total oficial puede diferir de ese detalle.');
scopes.tarjetas['consumos propios']=scopes.tarjetas['gastos personales'];

export const helpTopics={common,scopes};
export const normalizeHelpLabel=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[*!¿¡]/g,'').replace(/\s+/g,' ').trim().toLowerCase();
export function resolveHelp(scope,label) {
  const key=normalizeHelpLabel(label);
  return scopes[scope]?.[key] || common[key] || null;
}
