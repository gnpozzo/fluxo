// Shared reimbursements are kept separately from movement/card payments.
// Transactional writers for this JSON serialize per owner via atomicRequest.
export async function getCcSettlements(db, userId) {
  const { data, error } = await db.from('perfiles_usuario')
    .select('preferencias').eq('id', userId).maybeSingle();
  if (error) throw error;
  const preferences = data?.preferencias ?? {};
  return { preferences, settlements: preferences.cc_settlements ?? {} };
}
