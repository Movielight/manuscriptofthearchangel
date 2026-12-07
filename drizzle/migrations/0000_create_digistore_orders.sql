CREATE TABLE public.digistore_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL,
  email text NOT NULL,
  user_id uuid,
  event text NOT NULL,
  status text NOT NULL DEFAULT 'paid',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id)
);
GRANT ALL ON public.digistore_orders TO service_role;
ALTER TABLE public.digistore_orders ENABLE ROW LEVEL SECURITY;