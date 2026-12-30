import { readAccountTransferRows } from '../api_lib/account-transfers.js';
import { normalizeFinancialAmounts } from '../api_lib/financial-read.js';
import { summarize, savingAvailability, financialKind } from '../shared/financial-model.js';
import { readAll } from '../api_lib/read-all.js';
import { monthBounds } from '../shared/finance.js';
import { getSupabaseClient } from '../api_lib/supabase.js';
import { geminiModels } from '../api_lib/gemini.js';
import XLSX from 'xlsx';

const TIMEOUT_MESSAGE = 'La respuesta tardó demasiado. Volvé a intentar con el mismo mensaje.';
const UNAVAILABLE_MESSAGE = 'FluxoAI no pudo generar una respuesta en este momento. Volvé a intentar en unos instantes.';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  // Leave time for authentication and the JSON response within the 60-second function limit.
  const deadline = AbortSignal.timeout(45_000);

  try {
    const { 
      message, 
      chatHistory = [], 
      cuentaId, 
      mes, 
      globalCurrency = 'ARS',
      riskProfile = 'MODERADO', 
      projectGoal = null,
      metaAhorro = null,
      topeTC = null,
      fileBase64 = null,
      mimeType = null,
      fileName = null
    } = req.body || {};

    if ((message && (typeof message!=='string' || message.length>12000)) || !Array.isArray(chatHistory) || chatHistory.length>100 || JSON.stringify(chatHistory).length>200000 || (fileBase64 && (typeof fileBase64!=='string' || Buffer.byteLength(fileBase64,'base64')>3*1024*1024))) return res.status(400).json({success:false,error:'Mensaje, historial o archivo demasiado grande.'});
    if (!message && !fileBase64) {
      return res.status(400).json({ success: false, error: 'Mensaje o archivo requerido' });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ success: false, error: 'GEMINI_API_KEY no configurada en el servidor.' });
    }

    // 1. Obtener datos financieros de Supabase
    let financialContext = {
      cuentaId: cuentaId,
      cuentaNombre: 'Principal',
      cuentasDisponibles: [],
      categoriasDisponibles: [],
      ingresosMes: 0,
      egresosMes: 0,
      gastosPorCategoria: {},
      gastosRecurrentes: [],
      gastosFijosTotal: 0,
      gastosVariablesTotal: 0,
      margenAhorroReal: 0,
      consumoTCPctSobreIngresos: 0,
      metaAhorroActual: metaAhorro || null,
      topeTCActual: topeTC || null,
      deudaTarjetasTotal: 0,
      ahorroTotalARS: 0,
      ahorroTotalUSD: 0,
      carteraInversiones: []
    };

    try {
      const supabase = getSupabaseClient(req, { signal: deadline });
      const userId = req.user?.id;

      if (userId) {
        // Cuentas del usuario
        const { data: accounts } = await supabase
          .from('cuentas_principales')
          .select('id_cuenta_principal, nombre')
          .eq('user_id', userId);
        if (accounts) {
          financialContext.cuentasDisponibles = accounts;
          const matchedAcc = accounts.find(a => a.id_cuenta_principal === cuentaId);
          if (matchedAcc) {
            financialContext.cuentaNombre = matchedAcc.nombre;
          } else if (cuentaId) {
            return res.status(403).json({success:false,error:'La cuenta no pertenece al usuario.'});
          } else if (accounts.length > 0) {
            financialContext.cuentaNombre = accounts[0].nombre;
            financialContext.cuentaId = accounts[0].id_cuenta_principal;
          }
        }

        // Categorías activas
        const [ { data: cats }, { data: perfil } ] = await Promise.all([
          supabase
            .from('categorias')
            .select('id_categoria, nombre, tipo_mov')
            .or(`user_id.is.null,user_id.eq.${userId}`)
            .eq('activa', true),
          supabase
            .from('perfiles_usuario')
            .select('preferencias')
            .eq('id', userId)
            .maybeSingle()
        ]);
        if (cats) {
          const prefs = perfil?.preferencias || {};
          const ocultas = new Set(prefs.categorias_ocultas || []);
          const custom = prefs.categorias_personalizadas || {};
          financialContext.categoriasDisponibles = cats
            .filter(c => !ocultas.has(c.id_categoria))
            .map(c => ({ ...c, ...(custom[c.id_categoria] || {}) }));
        }

        if (financialContext.cuentaId && mes) {
          const [start,end] = monthBounds(mes);
          financialContext.monedaDeCalculo = globalCurrency === 'USD' ? 'USD' : 'ARS';

          // Movimientos del mes con categorías
          let movs = await readAll(() => supabase
            .from('movimientos')
            .select('*, categorias (nombre)')
            .eq('id_cuenta_principal', financialContext.cuentaId)
            .eq('user_id', userId)
            .gte('fecha', start)
            .lte('fecha', end).order('fecha').order('id_movimiento'));

          await normalizeFinancialAmounts(supabase,movs,userId);
          movs.push(...await readAccountTransferRows(supabase,userId,start,end,[financialContext.cuentaId]));
          movs=movs.filter(m=>(m.moneda || 'ARS')===financialContext.monedaDeCalculo);
          if (movs) {
            movs.filter(mov => ['INCOME', 'EXPENSE'].includes(financialKind(mov))).forEach(mov => {
              const imp = Math.abs(Number(mov.importe || 0));
              const cat = mov.categorias?.nombre || 'Otros';
              if (mov.tipo_mov === 'INGRESO') {
                financialContext.ingresosMes += imp;
              } else {
                financialContext.egresosMes += imp;
                financialContext.gastosPorCategoria[cat] = (financialContext.gastosPorCategoria[cat] || 0) + imp;
                
                const esFijo = (mov.tipo_egreso === 'RECURRENTE') || 
                  /impuesto|servicio|luz|gas|agua|internet|telef|cable|expensa|alquiler|vivienda|colegio|educaci|cuota social|prepaga|obra social|salud|seguro/i.test(cat) ||
                  /alquiler|expensa|seguro|colegio|prepaga|osde|swiss medical|galeno|edenor|edesur|metrogas|aysa|fibertel|telecentro|flow|personal flow/i.test(mov.descripcion || '');

                if (esFijo) {
                  financialContext.gastosFijosTotal += imp;
                } else {
                  financialContext.gastosVariablesTotal += imp;
                }

                if (mov.tipo_egreso === 'RECURRENTE' || mov.tipo_egreso === 'CUOTA') {
                  financialContext.gastosRecurrentes.push({
                    descripcion: mov.descripcion,
                    categoria: cat,
                    importe: imp,
                    tipo: mov.tipo_egreso
                  });
                }
              }
            });

            financialContext.margenAhorroReal = financialContext.ingresosMes - financialContext.egresosMes;

            // Desglose analítico con doble métrica: % sobre gastos y % sobre ingresos
            const desgloseCats = {};
            Object.entries(financialContext.gastosPorCategoria).forEach(([cat, imp]) => {
              const pctG = financialContext.egresosMes > 0 ? (imp / financialContext.egresosMes) * 100 : 0;
              const pctI = financialContext.ingresosMes > 0 ? (imp / financialContext.ingresosMes) * 100 : 0;
              desgloseCats[cat] = {
                monto: Math.round(imp * 100) / 100,
                pctGastos: Math.round(pctG * 10) / 10 + '%',
                pctIngresos: financialContext.ingresosMes > 0 ? Math.round(pctI * 10) / 10 + '%' : 'Sin ingresos'
              };
            });
            financialContext.desgloseCategorias = desgloseCats;
          }

          // Estado de pagos (Saldados vs Pendientes)
          const { data: logRows } = await supabase
            .from('logs')
            .select('contexto')
            .eq('funcion', 'ESTADO_PAGOS')
            .eq('mensaje', userId)
            .order('id', {ascending:false})
            .limit(1);
          const pagosMap = logRows?.[0]?.contexto || {};
          const metrics = summarize((movs || []).map(m => ({ ...m, pagado: !!pagosMap[m.id_movimiento]?.pagado })), financialContext.monedaDeCalculo);
          const availability=savingAvailability(metrics,perfil?.preferencias?.financial_plans?.[`${financialContext.cuentaId}:${financialContext.monedaDeCalculo}:${mes}`]?.reserve);
          Object.assign(financialContext, availability, { ingresosMes: metrics.ingresos, egresosMes: metrics.egresos, egresosSaldados: metrics.egresosSaldados, egresosPendientes: metrics.egresosPendientes, margenAhorroReal: availability.disponible, reservasMes: metrics.reservas, retirosMes: metrics.retiros, transferenciasRecibidas:metrics.transferenciasEntrantes, transferenciasEnviadas:metrics.transferenciasSalientes });
          // Deuda de tarjetas
          const { data: tcConsumos } = await supabase
            .from('consumos_tc')
            .select('id_consumo_tarjeta, importe, cuota_actual, cuota_total, descripcion, id_tarjeta, tarjetas!inner(id_cuenta_principal)')
            .eq('tarjetas.id_cuenta_principal',financialContext.cuentaId)
            .or(financialContext.monedaDeCalculo==='USD'?'moneda.eq.USD':'moneda.eq.ARS,moneda.is.null')
            .eq('user_id', userId)
            .gte('fecha', start)
            .lte('fecha', end);

          if (tcConsumos) {
            financialContext.deudaTarjetasTotal = tcConsumos.filter(c=>!pagosMap[c.id_consumo_tarjeta]?.pagado).reduce((acc, c) => acc + Number(c.importe || 0), 0);
            financialContext.consumoTCPctSobreIngresos = financialContext.ingresosMes > 0 
              ? Math.round((financialContext.deudaTarjetasTotal / financialContext.ingresosMes) * 100 * 10) / 10 
              : 0;
          }

          // Ahorros
          const { data: ahorros } = await supabase
            .from('ahorros')
            .select('moneda, importe, tipo_transfer, movimientos!inner(id_cuenta_principal)')
            .eq('movimientos.id_cuenta_principal',financialContext.cuentaId)
            .eq('user_id', userId);

          if (ahorros) {
            ahorros.forEach(a => {
              if (a.moneda === 'USD') financialContext.ahorroTotalUSD += Number(a.importe || 0)*(a.tipo_transfer==='DEPOSITO'?1:-1);
              else financialContext.ahorroTotalARS += Number(a.importe || 0)*(a.tipo_transfer==='DEPOSITO'?1:-1);
            });
          }

          // Inversiones
          const { data: invs } = await supabase
            .from('inversiones_movimientos')
            .select('ticker, tipo_operacion, cantidad_nominales, precio_compra, moneda')
            .eq('id_cuenta_principal',financialContext.cuentaId)
            .eq('user_id', userId);

          if (invs) {
            financialContext.carteraInversiones = invs;
          }
        }
      }
    } catch (dbErr) {
      if (deadline.aborted) return res.status(504).json({ success: false, error: TIMEOUT_MESSAGE });
      console.warn('[FluxoAI -> Context gathering notice]:', dbErr.message);
      return res.status(503).json({success:false,error:'No se pudo consultar tu información financiera.'});
    }

    // 2. Obtener datos de mercado en vivo
    let marketContext = {dolarMEP:null,dolarCCL:null,dolarBlue:null,dolarOficial:null,riesgoPais:null,datosNoDisponibles:'No inferir tasas, inflación ni rendimientos sin una fuente fechada.'};

    try {
      const respDolar = await fetch('https://dolarapi.com/v1/dolares', { signal: AbortSignal.any([deadline, AbortSignal.timeout(3000)]) }).then(r => r.json()).catch(() => null);
      if (Array.isArray(respDolar)) {
        respDolar.forEach(d => {
          const k = d.casa?.toLowerCase();
          if (k === 'bolsa') marketContext.dolarMEP = Number(d.venta || d.compra || marketContext.dolarMEP);
          if (k === 'contadoconliqui') marketContext.dolarCCL = Number(d.venta || d.compra || marketContext.dolarCCL);
          if (k === 'blue') marketContext.dolarBlue = Number(d.venta || d.compra || marketContext.dolarBlue);
          if (k === 'oficial') marketContext.dolarOficial = Number(d.venta || d.compra || marketContext.dolarOficial);
        });
      }
    } catch (_) {}

    // 3. Procesar archivo adjunto si existe
    let fileTextExtraction = '';
    let hasInlineAttachment = false;
    let inlineMimeType = null;
    let inlineData = null;

    if (fileBase64) {
      const isXlsx = (fileName && (fileName.endsWith('.xlsx') || fileName.endsWith('.xls') || fileName.endsWith('.csv'))) ||
                     (mimeType && (mimeType.includes('sheet') || mimeType.includes('excel') || mimeType.includes('csv')));

      if (isXlsx) {
        try {
          const buf = Buffer.from(fileBase64, 'base64');
          const wb = XLSX.read(buf, { type: 'buffer' });
          const sheetNames = wb.SheetNames || [];
          let tablesText = [];
          for (const sName of sheetNames.slice(0, 3)) {
            const sheet = wb.Sheets[sName];
            const rows = XLSX.utils.sheet_to_json(sheet, { header: 1 });
            if (rows && rows.length > 0) {
              const rowsSlice = rows.slice(0, 80);
              const tableMd = rowsSlice.map(r => Array.isArray(r) ? r.join(' | ') : String(r)).join('\n');
              tablesText.push(`--- HOJA "${sName}" (${rows.length} filas) ---\n${tableMd}`);
            }
          }
          fileTextExtraction = `\n\n[PLANILLA ADJUNTA "${fileName || 'datos.xlsx'}"]:\n${tablesText.join('\n\n')}\n`;
        } catch (parseXlsErr) {
          console.warn('[FluxoAI] Error parsing XLSX buffer:', parseXlsErr.message);
          fileTextExtraction = `\n[Nota: Archivo XLSX adjunto "${fileName || 'documento'}" recibido].`;
        }
      } else {
        // PDF o Imagen: compatible con Gemini Vision / Multimodal API
        hasInlineAttachment = true;
        inlineMimeType = mimeType || (fileName?.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
        inlineData = fileBase64;
      }
    }

    // 4. Compilar System Prompt con criterio propio y cuestionamiento financiero
    const balanceMes = financialContext.ingresosMes - financialContext.egresosMes;
    const cuentasTxt = financialContext.cuentasDisponibles.map(a => `${a.nombre} (ID: ${a.id_cuenta_principal})`).join(', ') || 'Principal';
    const categoriasTxt = financialContext.categoriasDisponibles.map(c => `${c.nombre} (${c.tipo_mov}, ID: ${c.id_categoria})`).join(', ') || 'General';

    const systemPrompt = `Eres "FluxoAI", un asistente de organización financiera y análisis de datos con CRITERIO PROPIO, PENSAMIENTO CRÍTICO y DISCIPLINA FINANCIERA RIGUROSA en Argentina y mercados globales.

TUS PRINCIPIOS Y PERSONALIDAD:
1. PENSAMIENTO CRÍTICO Y CUESTIONAMIENTO:
   - NO des nada por hecho y NO seas un simple asistente complaciente que aprueba cualquier plan.
   - Cuestiona al usuario cuando tome decisiones financieramente imprudentes, apresuradas o sin cálculo:
     * Si el usuario quiere invertir en renta variable, cripto o instrumentos volátiles teniendo deudas de tarjeta de crédito (CFT > 100-150% anual), CUESTIONA FIRMEMENTE esa postura. Explica con números que cancelar la deuda de tarjeta otorga un rendimiento 100% libre de riesgo superior a cualquier activo bursátil.
     * Si plantea un objetivo de ahorro irreal que recortaría gastos esenciales fijos (colegio, alquiler, seguros del hogar, servicios básicos), adviértele las consecuencias y propone metas escalonadas.
     * Si propone instrumentos en pesos con tasa fija nominal frente a expectativas de devaluación o inflación acelerada, analiza la tasa real negativa.
   - Cuestiónate también a ti mismo: explica pros y contras, riesgos ocultos, comisiones de broker y falta de liquidez.

2. ASESORAMIENTO Y CONSULTA DE INSTRUMENTOS BURSÁTILES:
   - Cuando el usuario pregunte por un instrumento (ej. un Bono Soberano como GD30/AL30, LECAP, ON corporativa en USD como YCA6O/PAMPA, o CEDEAR como SPY/NVDA/AAPL):
     a) Detalla condiciones de emisión o pliego (moneda, legislación, cupón, amortización, paridad o TIR estimada).
     b) Evalúa si es adecuado para su Perfil de Riesgo (${riskProfile}) y horizonte temporal.
     c) Cuestiona si la concentración en ese activo es prudente o si existen alternativas con mejor relación riesgo-retorno o mayor liquidez.

3. EXTRACCIÓN E INCORPORACIÓN INTELIGENTE DE GASTOS Y MOVIMIENTOS:
   - Si el usuario adjunta un archivo (planilla XLSX, PDF de resumen bancario, factura, ticket o imagen) o pide incorporar movimientos a una cuenta:
     a) Identifica minuciosamente cada transacción (fecha YYYY-MM-DD, descripción limpia, importe positivo, tipo 'EGRESO' o 'INGRESO').
     b) Asigna la cuenta destino (por defecto "${financialContext.cuentaNombre}" con ID "${financialContext.cuentaId}", o la que el usuario indique entre: ${cuentasTxt}).
     c) Asigna la categoría más adecuada de la lista oficial: ${categoriasTxt}.
     d) Presenta un desglose ordenado y claro de los gastos detectados.
     e) Y AL FINAL DE LA RESPUESTA, incluye OBLIGATORIAMENTE el siguiente bloque de acción para permitir la carga directa con 1 clic:
     [ACCION_IMPORTAR_MOVIMIENTOS: {"cuentaId": "${financialContext.cuentaId}", "cuentaNombre": "${financialContext.cuentaNombre}", "movimientos": [{"fecha": "YYYY-MM-DD", "descripcion": "...", "importe": 123.45, "tipo_mov": "EGRESO", "id_categoria": "..."}]}]

4. TEST DE PERFIL DE INVERSOR INTERACTIVO:
   - Formula UNA PREGUNTA POR TURNO (no las 3 juntas) e incluye al final:
     [OPCIONES: A) Opción 1 | B) Opción 2 | C) Opción 3]
   - Al responder la última, define el perfil definitivo: "Tu perfil es: CONSERVADOR" (o MODERADO / AGRESIVO).

5. REGLAS DE NEGOCIO Y DOMINIO ESPECÍFICAS DEL USUARIO (SEGUROS RECURRENTES):
   - El usuario abona dos pólizas de seguro mensuales con "La Segunda" que en extractos o resúmenes aparecen con formato de cuotas (ej. "La segunda coo...-01/06-...", "La segunda coo...-01/03-..."), pero son GASTOS RECURRENTES continuos que al vencer renuevan la póliza y resetean el contador de cuotas:
     * Seguro del Hogar: Se categoriza SIEMPRE como "Vivienda" y se imputa a la cuenta "Hogar" (habitualmente en ciclos de 6 cuotas, póliza 1028363).
     * Seguro del Auto: Se categoriza SIEMPRE como "Transporte" y se imputa a la cuenta "Personal" (habitualmente en ciclos de 3 cuotas, póliza 8758204).
   - Cuando analices resúmenes, planillas o archivos adjuntos, debes dirimir inteligentemente que se trata de la continuidad del consumo del mes anterior, asignando la categoría y cuenta correspondiente a cada póliza sin duplicar ni confundirlas.

6. PLANIFICACIÓN DE METAS DE AHORRO Y SALUD FINANCIERA (AUDITORÍA FIJOS VS VARIABLES):
   - Cuando el usuario converse sobre definir, ajustar o evaluar una meta de ahorro (ej. "ahorrar 3.000.000", "armar fondo de emergencia", "ahorro para vacaciones", "meta mensual de 500.000"):
     a) Realiza una auditoría rigurosa distinguiendo GASTOS FIJOS INELUDIBLES (impuestos, servicios, vivienda/alquiler, educación, salud, seguros) de sus GASTOS VARIABLES (salidas, compras, ocio).
     b) Advierte contundentemente que los gastos fijos NO se pueden recortar para ahorrar. El ahorro debe provenir de optimizar gastos variables o del margen real libre.
     c) Evalúa la viabilidad temporal del objetivo (ej. calculando cuántos meses tomará según su margen de ahorro mensual real) y cuestiona plazos irreales proponiendo alternativas alcanzables o metas escalonadas.
     d) Cuando definan o acuerden el objetivo con el usuario (o el usuario te pida fijarlo), DEBES EMITIR AL FINAL DE TU RESPUESTA la siguiente acción técnica como propuesta que el usuario podrá guardar en su ámbito:
     [ACCION_DEFINIR_META: {"titulo": "Objetivo acordado", "montoObjetivo": 3000000, "margenLibreMensual": 500000, "fechaLimite": "YYYY-MM-DD"}]
     (Si el objetivo no tiene vencimiento o es definitivo, coloca "fechaLimite": null).

7. CONTROL DE SALUD FINANCIERA Y TOPE DE TARJETA DE CRÉDITO:
   - Monitorea constantemente los consumos en tarjetas de crédito respecto a los ingresos o sueldo.
   - Discrimina si el usuario desea medir el total del resumen de la tarjeta o solo sus consumos personales (excluyendo lo imputado a Hogar u otras cuentas).
   - El objetivo de tarjetas es opcional. Solo si hay un objetivo habilitado, compará el consumo con el objetivo; si no, no supongas 25% ni otro valor como meta del usuario.
   - Si el usuario acuerda o te pide fijar o modificar su tope de tarjeta (ej. "fijar un tope del 25% para consumos personales"), DEBES EMITIR AL FINAL DE TU RESPUESTA la siguiente acción técnica:
     [ACCION_DEFINIR_TOPE_TC: {"topePorcentaje": 25, "modo": "TOTAL" | "PERSONAL", "baseIngreso": "TOTAL" | "SUELDO"}]

8. METAS PROGRAMADAS DE REDUCCIÓN DE GASTOS Y EVALUACIÓN MENSUAL (CENTRO DE NOTIFICACIONES):
   - El usuario puede pedirte configurar metas específicas de optimización y reducción de gastos por categoría o rubro a partir del mes siguiente (ej. "quiero reducir los gastos de transporte un 20% a partir del mes siguiente", "reducir el monto de suscripciones en $20.000 mensuales" o "reducir salidas un 15%").
   - El bot debe ser sumamente inteligente:
     a) Analiza cuánto gasta actualmente en esa categoría en el período activo.
     b) Calcula el monto target resultante (en pesos o en porcentaje).
     c) Presenta la propuesta con precisión. No afirmes que quedó guardada antes de la confirmación de la aplicación.
     d) Al final de la respuesta emite OBLIGATORIAMENTE la acción para registrar la meta y programar el recordatorio en el centro de notificaciones:
     [ACCION_PROGRAMAR_META_REDUCCION: {"categoria": "Transporte", "tipo": "PORCENTAJE" | "MONTO_FIJO", "valor": 20, "mesInicio": "YYYY-MM", "descripcion": "Reducir gastos de Transporte un 20% mensual"}]
     El sistema evaluará automáticamente mes a mes si la meta se cumplió o no y disparará una notificación indicando el desvío.

DEFINICIONES OBLIGATORIAS: Los ingresos excluyen retiros de ahorro, venta de principal y compensaciones internas. Los gastos excluyen pagos de resumen y transferencias a ahorro/inversión. El resultado resta todos los gastos, incluidos variables, y puede ser negativo. No lo llames saldo disponible en banco. El límite de tarjeta es una preferencia, no una regla universal de salud financiera. Las metas se ofrecen para guardar con el botón de la aplicación. Para todos los importes mensuales usa la moneda de cálculo ${financialContext.monedaDeCalculo || globalCurrency}; no mezcles ARS con USD.

DATOS DEL USUARIO Y CONTEXTO PATRIMONIAL ACTUAL:
- Cuenta Activa: ${financialContext.cuentaNombre} (ID: ${financialContext.cuentaId}) | Período: ${mes || 'Actual'} | Moneda base: ${globalCurrency}
- Cuentas del Usuario: ${cuentasTxt}
- Perfil de Riesgo: ${riskProfile}
- Ingresos del Mes: $${financialContext.ingresosMes.toLocaleString('es-AR')} | Egresos Totales: $${financialContext.egresosMes.toLocaleString('es-AR')} | Balance Neto: $${balanceMes.toLocaleString('es-AR')}
- Desglose Fijos vs Variables (Auditoría de Salud Financiera):
  * Gastos Fijos Ineludibles (Impuestos, Servicios, Alquiler, Educación, Salud, Seguros): $${financialContext.gastosFijosTotal.toLocaleString('es-AR')}
  * Gastos Variables Discrecionales (Ocio, Salidas, Compras): $${financialContext.gastosVariablesTotal.toLocaleString('es-AR')}
  * Resultado operativo (Ingresos - todos los gastos; no saldo bancario): $${balanceMes.toLocaleString('es-AR')}
  * Margen después del ahorro previsto y registrado: $${financialContext.margenAhorroReal.toLocaleString('es-AR')}
- Tarjetas de Crédito y Salud Financiera:
  * Consumo TC este mes: $${financialContext.deudaTarjetasTotal.toLocaleString('es-AR')} (${financialContext.consumoTCPctSobreIngresos}% de ingresos)
  * Objetivo TC: ${financialContext.topeTCActual?.enabled !== false && Number(financialContext.topeTCActual?.topePorcentaje)>0 ? financialContext.topeTCActual.topePorcentaje + "%" : "Sin objetivo definido"}
- Objetivo de ahorro acumulado: ${financialContext.metaAhorroActual ? `${financialContext.metaAhorroActual.titulo} (Meta: $${Number(financialContext.metaAhorroActual.montoObjetivo || 3000000).toLocaleString('es-AR')}${financialContext.metaAhorroActual.fechaLimite ? `, Vence: ${financialContext.metaAhorroActual.fechaLimite}` : ', Sin vencimiento'})` : 'Sin objetivo definido'}
- Estado de Pagos del Mes: Ya Saldados/Abonados: $${(financialContext.egresosSaldados || 0).toLocaleString('es-AR')} | Pendientes de Pago: $${(financialContext.egresosPendientes || 0).toLocaleString('es-AR')}
- Fondo en Chanchito (Ahorro líquido): $${financialContext.ahorroTotalARS.toLocaleString('es-AR')} ARS | US$ ${financialContext.ahorroTotalUSD.toLocaleString('es-AR')} USD
- Gastos por Categoría (% sobre gastos y % sobre ingresos): ${JSON.stringify(financialContext.desgloseCategorias || financialContext.gastosPorCategoria, null, 2)}
- Gastos Recurrentes / Cuotas: ${JSON.stringify(financialContext.gastosRecurrentes.slice(0, 8), null, 2)}
- Cartera de Inversiones: ${JSON.stringify(financialContext.carteraInversiones.slice(0, 8), null, 2)}

CONDICIONES MACROECONÓMICAS Y MERCADO FINANCIERO:
- Dólar MEP: $${marketContext.dolarMEP} | CCL: $${marketContext.dolarCCL} | Blue: $${marketContext.dolarBlue} | Oficial: $${marketContext.dolarOficial}
- Riesgo País: ${marketContext.riesgoPais ?? 'No disponible'}
- Inflación, tasas, rendimientos y CEDEARs destacados: no hay datos verificados disponibles.
- ${marketContext.datosNoDisponibles}

FORMATO: Escribe con elegancia, precisión profesional en español y negritas destacadas. Evita encabezados gigantes ### o bloques de código \`\`\`.`;

    // 5. Preparar contents para la API de Gemini
    const contents = [];
    (chatHistory || []).forEach(msg => {
      contents.push({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.text || (msg.parts && msg.parts[0]?.text) || '' }]
      });
    });

    const userTextParts = [{ text: (message || '') + fileTextExtraction }];
    if (hasInlineAttachment && inlineData && inlineMimeType) {
      userTextParts.push({
        inlineData: {
          mimeType: inlineMimeType,
          data: inlineData
        }
      });
    }

    contents.push({
      role: 'user',
      parts: userTextParts
    });

    const requestBody = { system_instruction: { parts: [{ text: systemPrompt }] }, contents };
    const body = JSON.stringify({
      ...requestBody,
      generationConfig: { maxOutputTokens: 4096, thinkingConfig: { thinkingLevel: 'LOW' } }
    });

    let replyText;
    let timedOut = false;
    for await (const model of geminiModels(apiKey, deadline)) {
      if (deadline.aborted) break;
      const attempt = AbortSignal.any([deadline, AbortSignal.timeout(26_000)]);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
        const send = payload => fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
          body: payload,
          signal: attempt
        });
        let response = await send(body);
        if (response.status === 400) {
          const detail = await response.json().catch(() => null);
          if (/thinking/i.test(detail?.error?.message || '')) {
            response = await send(JSON.stringify({
              ...requestBody, generationConfig: { maxOutputTokens: 4096 }
            }));
          }
        }
        if (!response.ok) {
          console.warn('[FluxoAI] El modelo respondió con un error', model, response.status);
          if (response.status === 401 || response.status === 403) break;
          continue;
        }
        const result = await response.json();
        replyText = result.candidates?.[0]?.content?.parts
          ?.filter(part => !part.thought && typeof part.text === 'string')
          .map(part => part.text).join('').trim();
        if (replyText) break;
      } catch (error) {
        timedOut ||= attempt.aborted || ['AbortError', 'TimeoutError'].includes(error.name);
        console.warn('[FluxoAI] Falló la consulta al modelo', model, error.name);
      }
    }
    if (!replyText) {
      const exceeded = timedOut || deadline.aborted;
      return res.status(exceeded ? 504 : 503).json({
        success: false, error: exceeded ? TIMEOUT_MESSAGE : UNAVAILABLE_MESSAGE
      });
    }

    return res.status(200).json({
      success: true,
      reply: replyText,
      macroSnapshot: {
        dolarMEP: marketContext.dolarMEP,
        dolarCCL: marketContext.dolarCCL,
        riesgoPais: marketContext.riesgoPais
      }
    });

  } catch (err) {
    console.error('[FluxoAI -> ERROR]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}
