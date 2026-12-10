import { getSupabaseClient } from '../api_lib/supabase.js';
import { SALARY_PRESET_KEY, normalizeSalaryPreset } from '../shared/salary-calculator.js';

export async function salaryCalculatorBase(req, res, write = false) {
  res.setHeader?.('Cache-Control', 'no-store');
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false, error: 'No autenticado' });
  if (req.method !== (write ? 'POST' : 'GET')) return res.status(405).json({ success: false, error: 'Método no permitido.' });
  let preset = null;
  if (write && req.body?.preset !== null) {
    try { preset = normalizeSalaryPreset(req.body?.preset); }
    catch (err) { return res.status(400).json({ success: false, error: err.message }); }
  }

  try {
    const db = getSupabaseClient(req);
    const { data: profile, error } = await db.from('perfiles_usuario').select('preferencias').eq('id', userId).maybeSingle();
    if (error) throw error;
    const preferences = profile?.preferencias || {};
    if (!write) return res.status(200).json({ success: true, preset: preferences[SALARY_PRESET_KEY] || null });
    const next = { ...preferences };
    if (preset) next[SALARY_PRESET_KEY] = preset;
    else delete next[SALARY_PRESET_KEY];
    const result = await db.from('perfiles_usuario').upsert({
      id: userId, preferencias: next, updated_at: new Date().toISOString(),
    }, { onConflict: 'id' });
    if (result.error) throw result.error;
    return res.status(200).json({ success: true });
  } catch {
    return res.status(500).json({ success: false, error: 'No se pudo acceder al recibo base guardado.' });
  }
}
