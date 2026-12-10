import { SALARY_PRESET_KEY } from '../shared/salary-calculator.js';
import { getSupabaseClient } from '../api_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  try {
    const supabase = getSupabaseClient(req);

    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, error: 'Unauthorized: User context missing' });
    }

    let [cuentasRes, categoriasRes, tarjetasRes, usuariosCcRes, subcuentasRes, perfilRes] = await Promise.all([
      supabase.from('cuentas_principales')
        .select('id_cuenta_principal,nombre,moneda_principal,es_predeterminada,activa,fecha_creacion,modulo_tarjetas_activo,modulo_cc_activo,modulo_ahorro_activo,modulo_inversiones_activo,icono')
        .eq('user_id', userId)
        .eq('activa', true)
        .order('es_predeterminada', { ascending: false })
        .order('nombre', { ascending: true }),
      supabase.from('categorias')
        .select('*')
        .or(`user_id.is.null,user_id.eq.${userId}`)
        .eq('activa', true)
        .order('tipo_mov', { ascending: true })
        .order('nombre', { ascending: true }),
      supabase.from('tarjetas')
        .select('*')
        .eq('user_id', userId)
        .eq('activa', true)
        .order('id_cuenta_principal', { ascending: true })
        .order('nombre', { ascending: true }),
      supabase.from('cta_corriente_usuarios')
        .select('*')
        .eq('user_id', userId)
        .order('nombre', { ascending: true }),
      supabase.from('ahorro_subcuentas')
        .select('*')
        .eq('user_id', userId),
      supabase.from('perfiles_usuario')
        .select('preferencias')
        .eq('id', userId)
        .maybeSingle()
    ]);

    if (cuentasRes.error) throw cuentasRes.error;
    if (categoriasRes.error) throw categoriasRes.error;
    if (tarjetasRes.error) throw tarjetasRes.error;
    if (usuariosCcRes.error) throw usuariosCcRes.error;
    if (subcuentasRes.error) throw subcuentasRes.error;

    let cuentas = cuentasRes.data || [];
    let subcuentas = subcuentasRes.data || [];
    let usuariosCc = usuariosCcRes.data || [];

    // Generate dynamic list of months (-12 to +6 months from now)
    const meses = [];
    const today = new Date();
    for (let i = -12; i <= 6; i++) {
      const d = new Date(today.getFullYear(), today.getMonth() + i, 1);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      meses.push(`${yyyy}-${mm}`);
    }

    const prefs = (perfilRes?.data && typeof perfilRes.data.preferencias === 'object' && perfilRes.data.preferencias) ? perfilRes.data.preferencias : {};
    const ocultas = new Set(Array.isArray(prefs.categorias_ocultas) ? prefs.categorias_ocultas : []);
    const customOverrides = prefs.categorias_personalizadas || {};

    const categoriasFinal = (categoriasRes.data || [])
      .filter(c => !ocultas.has(c.id_categoria))
      .map(c => {
        const custom = customOverrides[c.id_categoria] || {};
        return { ...c, ...custom };
      });

    const { [SALARY_PRESET_KEY]: _salaryBase, ...bootPreferences } = prefs;
    return res.status(200).json({
      success: true,
      cuentas: cuentas,
      meses: meses,
      categorias: categoriasFinal,
      tarjetas: tarjetasRes.data || [],
      subcuentas: subcuentas,
      usuarios_cc: usuariosCc,
      preferencias: bootPreferences
    });
  } catch (err) {
    console.error('[API -> getInitialData Error]', err.message);
    return res.status(err.status || 500).json({ success: false, error: err.status ? err.message : 'No se pudo completar la operación.' });
  }
}