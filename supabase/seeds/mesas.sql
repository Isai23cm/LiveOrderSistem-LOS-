INSERT INTO public.mesas (numero_mesa, zona, capacidad)
SELECT
  LPAD(numero::TEXT, 2, '0'),
  CASE
    WHEN numero <= 12 THEN 'Salón principal'
    WHEN numero <= 20 THEN 'Terraza'
    ELSE 'Barra'
  END,
  CASE
    WHEN numero % 7 = 0 THEN 6
    WHEN numero % 3 = 0 THEN 2
    ELSE 4
  END
FROM generate_series(1, 28) AS series(numero)
ON CONFLICT (numero_mesa) DO NOTHING;
