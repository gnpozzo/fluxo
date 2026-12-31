-- Apply only after preview approval, in the target database. Existing records untouched.
-- One transfer with both account references prevents half-transfers.
CREATE TABLE public.account_transfers (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  origen text NOT NULL REFERENCES public.cuentas_principales(id_cuenta_principal) ON DELETE RESTRICT,
  destino text NOT NULL REFERENCES public.cuentas_principales(id_cuenta_principal) ON DELETE RESTRICT,
  fecha date NOT NULL,
  moneda text NOT NULL CHECK (moneda IN ('ARS','USD')),
  importe numeric(15,2) NOT NULL CHECK (importe > 0 AND importe <= 1000000000000),
  descripcion text NOT NULL DEFAULT '' CHECK (length(descripcion) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (origen <> destino)
);
ALTER TABLE public.account_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_owned_transfer ON public.account_transfers FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid()
  AND EXISTS (SELECT 1 FROM public.cuentas_principales a WHERE a.id_cuenta_principal=origen AND a.user_id=auth.uid() AND a.activa)
  AND EXISTS (SELECT 1 FROM public.cuentas_principales a WHERE a.id_cuenta_principal=destino AND a.user_id=auth.uid() AND a.activa));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_transfers TO authenticated;
CREATE INDEX account_transfers_owner_date ON public.account_transfers(user_id, fecha);
