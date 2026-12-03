CREATE TABLE IF NOT EXISTS public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  precio NUMERIC(10, 2) NOT NULL CHECK (precio >= 0),
  categoria TEXT NOT NULL CHECK (
    categoria IN ('Hamburguesas', 'Pizzas', 'Acompañamientos', 'Bebidas', 'Postres')
  ),
  imagen_url TEXT NOT NULL DEFAULT '',
  disponible BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.personal
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE
  REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.pedidos
  ADD COLUMN IF NOT EXISTS despachado BOOLEAN NOT NULL DEFAULT FALSE;

DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON public.menu_items;
CREATE TRIGGER trg_menu_items_updated_at
BEFORE UPDATE ON public.menu_items
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rol
  FROM public.personal
  WHERE auth_user_id = auth.uid() AND activo = TRUE
  LIMIT 1;
$$;

ALTER TABLE public.menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mesas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reservaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedido_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menu_items_public_read ON public.menu_items;
CREATE POLICY menu_items_public_read ON public.menu_items
FOR SELECT TO anon, authenticated USING (TRUE);

DROP POLICY IF EXISTS menu_items_admin_write ON public.menu_items;
CREATE POLICY menu_items_admin_write ON public.menu_items
FOR ALL TO authenticated
USING (public.current_staff_role() = 'administrador')
WITH CHECK (public.current_staff_role() = 'administrador');

DROP POLICY IF EXISTS personal_staff_read ON public.personal;
CREATE POLICY personal_staff_read ON public.personal
FOR SELECT TO authenticated
USING (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS personal_admin_write ON public.personal;
CREATE POLICY personal_admin_write ON public.personal
FOR ALL TO authenticated
USING (public.current_staff_role() = 'administrador')
WITH CHECK (public.current_staff_role() = 'administrador');

DROP POLICY IF EXISTS mesas_staff_access ON public.mesas;
CREATE POLICY mesas_staff_access ON public.mesas
FOR ALL TO authenticated
USING (public.current_staff_role() IS NOT NULL)
WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS reservaciones_staff_access ON public.reservaciones;
CREATE POLICY reservaciones_staff_access ON public.reservaciones
FOR ALL TO authenticated
USING (public.current_staff_role() IS NOT NULL)
WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS pedidos_staff_access ON public.pedidos;
CREATE POLICY pedidos_staff_access ON public.pedidos
FOR ALL TO authenticated
USING (public.current_staff_role() IS NOT NULL)
WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS pedido_items_staff_access ON public.pedido_items;
CREATE POLICY pedido_items_staff_access ON public.pedido_items
FOR ALL TO authenticated
USING (public.current_staff_role() IS NOT NULL)
WITH CHECK (public.current_staff_role() IS NOT NULL);

DROP POLICY IF EXISTS pagos_staff_access ON public.pagos;
CREATE POLICY pagos_staff_access ON public.pagos
FOR ALL TO authenticated
USING (public.current_staff_role() IS NOT NULL)
WITH CHECK (public.current_staff_role() IS NOT NULL);

CREATE OR REPLACE FUNCTION public.reserve_table(
  p_mesa_id UUID,
  p_nombre_cliente TEXT,
  p_telefono TEXT,
  p_personas INTEGER,
  p_fecha_hora TIMESTAMPTZ,
  p_notas TEXT
)
RETURNS SETOF public.reservaciones
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_reservacion public.reservaciones;
  v_estado_mesa TEXT;
BEGIN
  SELECT estado INTO v_estado_mesa
  FROM public.mesas
  WHERE id = p_mesa_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe la mesa solicitada';
  END IF;
  IF v_estado_mesa = 'ocupada' THEN
    RAISE EXCEPTION 'No se puede reservar una mesa ocupada';
  END IF;

  SELECT * INTO v_reservacion
  FROM public.reservaciones
  WHERE mesa_id = p_mesa_id AND estado IN ('reservada', 'confirmada')
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    UPDATE public.reservaciones
    SET nombre_cliente = p_nombre_cliente,
        telefono = p_telefono,
        personas = p_personas,
        fecha_hora = p_fecha_hora,
        notas = p_notas,
        estado = 'reservada'
    WHERE id = v_reservacion.id
    RETURNING * INTO v_reservacion;
  ELSE
    INSERT INTO public.reservaciones (
      mesa_id, nombre_cliente, telefono, personas, fecha_hora, notas
    )
    VALUES (p_mesa_id, p_nombre_cliente, p_telefono, p_personas, p_fecha_hora, p_notas)
    RETURNING * INTO v_reservacion;
  END IF;

  UPDATE public.mesas SET estado = 'reservada', ocupada_desde = NULL WHERE id = p_mesa_id;
  RETURN NEXT v_reservacion;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_reservation_arrival(p_reservacion_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_mesa_id UUID;
BEGIN
  SELECT mesa_id INTO v_mesa_id
  FROM public.reservaciones
  WHERE id = p_reservacion_id AND estado IN ('reservada', 'confirmada')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe una reservación pendiente';
  END IF;

  UPDATE public.reservaciones SET estado = 'completada' WHERE id = p_reservacion_id;
  UPDATE public.mesas
  SET estado = 'ocupada', ocupada_desde = NOW()
  WHERE id = v_mesa_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.release_table(p_mesa_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  UPDATE public.mesas
  SET estado = 'disponible', mesero_asignado_id = NULL, ocupada_desde = NULL
  WHERE id = p_mesa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe la mesa solicitada';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.pedidos
    WHERE mesa_id = p_mesa_id AND estado_pedido NOT IN ('pagado', 'cancelado')
  ) THEN
    RAISE EXCEPTION 'No se puede liberar una mesa con un pedido activo';
  END IF;
  UPDATE public.reservaciones
  SET estado = 'cancelada'
  WHERE mesa_id = p_mesa_id AND estado IN ('reservada', 'confirmada');
END;
$$;

CREATE OR REPLACE FUNCTION public.create_order_with_items(
  p_mesa_id UUID,
  p_mesero_id UUID,
  p_items JSONB
)
RETURNS SETOF public.pedidos
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos;
  v_subtotal NUMERIC(10, 2);
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El pedido debe contener al menos un platillo';
  END IF;
  PERFORM 1 FROM public.mesas WHERE id = p_mesa_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe la mesa solicitada';
  END IF;

  INSERT INTO public.pedidos (folio, mesa_id, mesero_id, estado_pedido)
  VALUES (
    '#ORD-' || to_char(clock_timestamp(), 'YYMMDDHH24MISSMS') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
    p_mesa_id, p_mesero_id, 'abierto'
  )
  RETURNING * INTO v_pedido;

  INSERT INTO public.pedido_items (
    pedido_id, nombre_platillo, cantidad, precio_unitario, extras_notas, subtotal_item
  )
  SELECT v_pedido.id, item.nombre_platillo, item.cantidad, item.precio_unitario,
         item.extras_notas, item.cantidad * item.precio_unitario
  FROM jsonb_to_recordset(p_items) AS item(
    nombre_platillo TEXT, cantidad INTEGER, precio_unitario NUMERIC, extras_notas TEXT
  );

  SELECT COALESCE(SUM(subtotal_item), 0) INTO v_subtotal
  FROM public.pedido_items WHERE pedido_id = v_pedido.id;
  UPDATE public.pedidos
  SET subtotal = v_subtotal, total = v_subtotal
  WHERE id = v_pedido.id
  RETURNING * INTO v_pedido;
  UPDATE public.mesas
  SET estado = 'ocupada', ocupada_desde = COALESCE(ocupada_desde, NOW())
  WHERE id = p_mesa_id;
  UPDATE public.reservaciones
  SET estado = 'cancelada'
  WHERE mesa_id = p_mesa_id AND estado IN ('reservada', 'confirmada');

  RETURN NEXT v_pedido;
END;
$$;

CREATE OR REPLACE FUNCTION public.add_items_to_order(
  p_pedido_id UUID,
  p_items JSONB
)
RETURNS SETOF public.pedidos
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos;
  v_subtotal NUMERIC(10, 2);
BEGIN
  IF p_items IS NULL OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El pedido debe contener al menos un platillo';
  END IF;
  SELECT * INTO v_pedido FROM public.pedidos
  WHERE id = p_pedido_id AND estado_pedido NOT IN ('pagado', 'cancelado')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe un pedido activo';
  END IF;

  INSERT INTO public.pedido_items (
    pedido_id, nombre_platillo, cantidad, precio_unitario, extras_notas, subtotal_item
  )
  SELECT v_pedido.id, item.nombre_platillo, item.cantidad, item.precio_unitario,
         item.extras_notas, item.cantidad * item.precio_unitario
  FROM jsonb_to_recordset(p_items) AS item(
    nombre_platillo TEXT, cantidad INTEGER, precio_unitario NUMERIC, extras_notas TEXT
  );

  SELECT COALESCE(SUM(subtotal_item), 0) INTO v_subtotal
  FROM public.pedido_items WHERE pedido_id = v_pedido.id;
  UPDATE public.pedidos
  SET subtotal = v_subtotal, total = v_subtotal,
      estado_pedido = 'abierto', despachado = FALSE
  WHERE id = v_pedido.id
  RETURNING * INTO v_pedido;

  RETURN NEXT v_pedido;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_order_state(
  p_pedido_id UUID,
  p_estado TEXT,
  p_despachado BOOLEAN
)
RETURNS SETOF public.pedidos
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos;
BEGIN
  UPDATE public.pedidos
  SET estado_pedido = p_estado, despachado = p_despachado
  WHERE id = p_pedido_id AND estado_pedido NOT IN ('pagado', 'cancelado')
  RETURNING * INTO v_pedido;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe un pedido activo';
  END IF;
  RETURN NEXT v_pedido;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_order_payment(
  p_pedido_id UUID,
  p_cajero_id UUID,
  p_subtotal NUMERIC,
  p_impuesto NUMERIC,
  p_propina NUMERIC,
  p_importe NUMERIC,
  p_metodo_pago TEXT
)
RETURNS SETOF public.pagos
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos;
  v_pago public.pagos;
BEGIN
  IF public.current_staff_role() IS NULL
     OR public.current_staff_role() NOT IN ('administrador', 'cajero') THEN
    RAISE EXCEPTION 'Solo un administrador o cajero puede registrar pagos';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.personal
    WHERE id = p_cajero_id AND auth_user_id = auth.uid() AND activo = TRUE
  ) THEN
    RAISE EXCEPTION 'El cajero del pago debe ser el usuario autenticado';
  END IF;
  IF p_importe <> p_subtotal + p_impuesto + p_propina THEN
    RAISE EXCEPTION 'El importe no coincide con subtotal, impuesto y propina';
  END IF;
  SELECT * INTO v_pedido FROM public.pedidos
  WHERE id = p_pedido_id AND estado_pedido NOT IN ('pagado', 'cancelado')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No existe un pedido activo para cobrar';
  END IF;
  IF p_subtotal <> (
    SELECT COALESCE(SUM(subtotal_item), 0)
    FROM public.pedido_items
    WHERE pedido_id = v_pedido.id
  ) THEN
    RAISE EXCEPTION 'El subtotal no coincide con los platillos del pedido';
  END IF;
  IF p_impuesto <> ROUND(p_subtotal * 0.16, 2) THEN
    RAISE EXCEPTION 'El impuesto no coincide con la tasa configurada';
  END IF;

  INSERT INTO public.pagos (
    folio_transaccion, pedido_id, mesa_id, cajero_id, servicio_etiqueta,
    subtotal, impuesto, propina, importe, metodo_pago
  )
  VALUES (
    '#TX-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)),
    v_pedido.id, v_pedido.mesa_id, p_cajero_id, NULL,
    p_subtotal, p_impuesto, p_propina, p_importe, p_metodo_pago
  )
  RETURNING * INTO v_pago;

  UPDATE public.pedidos
  SET estado_pedido = 'pagado', despachado = TRUE, subtotal = p_subtotal,
      impuesto = p_impuesto, propina = p_propina, total = p_importe
  WHERE id = v_pedido.id;
  IF v_pedido.mesa_id IS NOT NULL THEN
    UPDATE public.mesas
    SET estado = 'disponible', mesero_asignado_id = NULL, ocupada_desde = NULL
    WHERE id = v_pedido.mesa_id;
  END IF;

  RETURN NEXT v_pago;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_table(UUID, TEXT, TEXT, INTEGER, TIMESTAMPTZ, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.confirm_reservation_arrival(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.release_table(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_order_with_items(UUID, UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.add_items_to_order(UUID, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_order_state(UUID, TEXT, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.register_order_payment(UUID, UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_table(UUID, TEXT, TEXT, INTEGER, TIMESTAMPTZ, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_reservation_arrival(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_table(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_items(UUID, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.add_items_to_order(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_order_state(UUID, TEXT, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_order_payment(UUID, UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT) TO authenticated;

GRANT SELECT ON public.menu_items TO anon, authenticated;
GRANT ALL ON public.menu_items, public.personal, public.mesas, public.reservaciones,
  public.pedidos, public.pedido_items, public.pagos TO authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
