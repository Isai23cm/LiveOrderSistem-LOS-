# LiveOrderSistem (bistroOS) — Documentación de Entrega Final

> **Nota para el equipo antes de exportar a PDF:** Reemplaza los campos marcados con **`[PENDIENTE: ...]`** (integrantes completos/matrículas, capturas de pantalla de cada vista, URL de Google Drive, URL pública en Vercel y credenciales de prueba) y exporta este documento a **PDF** (por ejemplo desde VS Code, Google Docs o Notion).

---

## 1. Portada

- **Institución:** Universidad Tecnológica del Sur de Sonora
- **Proyecto:** **LiveOrderSistem (bistroOS)** — Sistema Distribuido de Gestión de Pedidos, Cocina, Mesas y Pagos para Restaurantes
- **Fecha de entrega:** `[PENDIENTE: Fecha de entrega, ej. Diciembre 2026]`
- **Materia / Docente:** `[PENDIENTE: Nombre de la materia y del docente]`
- **Miembros del equipo:**
  1. **Bryan Hernandez** — `[PENDIENTE: Matrícula / Grupo / Rol adicional]`
  2. **Alberto Isai Silva Herrera** — `[PENDIENTE: Matrícula / Grupo / Rol adicional]`
  *(Agregar o ajustar integrantes si aplica)*

---

## 2. Nombre del Proyecto

**LiveOrderSistem (bistroOS)**

Aplicación web progresiva y responsiva desarrollada en **Angular 22**, conectada a una arquitectura de **bases de datos distribuidas en la nube**:
- **Base de datos relacional en la nube:** **Supabase** (PostgreSQL + PostgREST + Supabase Auth + Row Level Security).
- **Base de datos no relacional en la nube:** **Firebase Cloud Firestore** (base de datos `(default)` con sincronización en tiempo real mediante `onSnapshot`).

---

## 3. Definición del Problema

En restaurantes y negocios de alimentos con atención en mesa, la operación diaria suele fragmentarse entre la toma de comandas en papel, la comunicación verbal hacia cocina y el registro manual en caja. Esta falta de integración genera problemas comerciales concretos:

1. **Errores y retrasos en comandas:** Modificaciones ("extras", "sin ingrediente", notas de cocina) mal interpretadas o perdidas entre el mesero y la cocina.
2. **Falta de visibilidad del salón en tiempo real:** Dificultad para conocer qué mesas están disponibles, ocupadas o reservadas, cuánto tiempo llevan ocupadas y qué mesero las atiende.
3. **Cuellos de botella en cocina:** Ausencia de un tablero ordenado por estado (*Pendientes*, *En preparación*, *Listos*) y sin alertas visuales para órdenes atrasadas.
4. **Inconsistencias en cobros y auditoría financiera:** Cálculo manual de subtotales, impuestos y propinas sin trazabilidad por folio, cajero, mesa o método de pago.
5. **Desactualización del menú para clientes:** Comensales consultando platillos agotados por no existir sincronización inmediata de disponibilidad.

**Solución propuesta:** **LiveOrderSistem (bistroOS)** centraliza el flujo completo —desde la consulta pública del menú por parte del cliente hasta la toma de pedidos en mesa, preparación en cocina en vivo, liquidación en caja y consulta histórica— combinando la **consistencia transaccional ACID de PostgreSQL (Supabase)** para operaciones críticas y la **reactividad en tiempo real de Cloud Firestore (Firebase)** para la operación viva del restaurante.

### Matriz de cumplimiento de requisitos técnicos

| Requisito | Implementación en LiveOrderSistem (bistroOS) |
| :--- | :--- |
| **BD Distribuida (Relacional + No Relacional en la nube)** | **Supabase (PostgreSQL)** en la nube + **Firebase Cloud Firestore** en la nube (`src/environments/environment.ts`). |
| **Diseño responsivo** | Reglas `@media` y layouts adaptables (`grid` / `flex` con `auto-fit` / `auto-fill`) en `app.css` y hojas de estilo de cada módulo (`mesas.css`, `personal.css`, `payment-history.component.css`, `login.component.css`, `welcome.component.css`). |
| **Login** | Pantalla `/login` (`LoginComponent` + `AuthService`) con autenticación vía Supabase Auth y validación de perfil activo por rol en `public.personal`. |
| **Mínimo 2 catálogos** | 3 catálogos implementados: **Menú de platillos** (`menu_items`), **Personal / Meseros** (`personal`) y **Mesas** (`mesas`, 28 mesas en 3 zonas). |
| **1 proceso en BD Relacional** | Ciclo transaccional completo de **reservaciones, creación/actualización de pedidos y registro de pagos** mediante funciones RPC PL/pgSQL (`reserve_table`, `create_order_with_items`, `add_items_to_order`, `register_order_payment`, etc.). |
| **1 proceso en BD No Relacional** | Sincronización operativa en tiempo real de **órdenes en cocina (`cocina_ordenes`)**, **estado vivo de mesas (`mesas_estado_vivo`)** y **menú en vivo (`menu_items`)** mediante listeners `onSnapshot`. |
| **Mínimo 2 pantallas de consultas de datos** | **Historial de pagos** (`/historial-pagos`, filtros por fecha/estado/búsqueda, KPIs y paginación) y **Catálogo / Menú** (`/menu`, filtros por categoría, disponibilidad, búsqueda y ordenamiento), además de **Mapa de mesas** (`/mesas`) y **Cocina KDS** (`/cocina`). |

---

## 4. Modelos de Datos (Tablas y Colecciones)

### 4.1 Modelo Relacional — Supabase (PostgreSQL en la nube)

Esquema definido en `supabase/migrations/20261202000000_catalog_and_auth.sql`, `supabase/seeds/mesas.sql` y consumido desde los servicios de `src/app/`:

1. **`public.personal`** *(Catálogo de personal y vinculación de roles)*
   - `id` (`UUID`, PK)
   - `nombre` (`TEXT`)
   - `rol` (`TEXT`: `'mesero' | 'cajero' | 'cocinero' | 'administrador'`)
   - `avatar_url` (`TEXT`, nullable)
   - `activo` (`BOOLEAN`)
   - `auth_user_id` (`UUID`, `UNIQUE`, FK -> `auth.users(id) ON DELETE SET NULL`)

2. **`public.menu_items`** *(Catálogo de platillos)*
   - `id` (`UUID`, PK, `DEFAULT gen_random_uuid()`)
   - `nombre` (`TEXT`, `NOT NULL`)
   - `descripcion` (`TEXT`, `NOT NULL`)
   - `precio` (`NUMERIC(10, 2)`, `CHECK (precio >= 0)`)
   - `categoria` (`TEXT`, `CHECK IN ('Hamburguesas', 'Pizzas', 'Acompañamientos', 'Bebidas', 'Postres')`)
   - `imagen_url` (`TEXT`, `DEFAULT ''`)
   - `disponible` (`BOOLEAN`, `DEFAULT TRUE`)
   - `created_at` (`TIMESTAMPTZ`)
   - `updated_at` (`TIMESTAMPTZ`, actualizado por trigger `trg_menu_items_updated_at`)

3. **`public.mesas`** *(Catálogo de 28 mesas del restaurante)*
   - `id` (`UUID`, PK)
   - `numero_mesa` (`TEXT` / único, `'01'` a `'28'`)
   - `zona` (`TEXT`: `'Salón principal' | 'Terraza' | 'Barra'`)
   - `capacidad` (`INTEGER`: 2, 4 o 6 comensales)
   - `estado` (`TEXT`: `'disponible' | 'ocupada' | 'reservada'`)
   - `mesero_asignado_id` (`UUID`, nullable, FK -> `public.personal(id)`)
   - `ocupada_desde` (`TIMESTAMPTZ`, nullable)

4. **`public.reservaciones`** *(Control de reservas por mesa)*
   - `id` (`UUID`, PK)
   - `mesa_id` (`UUID`, FK -> `public.mesas(id)`)
   - `nombre_cliente` (`TEXT`)
   - `telefono` (`TEXT`)
   - `personas` (`INTEGER`)
   - `fecha_hora` (`TIMESTAMPTZ`)
   - `notas` (`TEXT`, nullable)
   - `estado` (`TEXT`: `'reservada' | 'confirmada' | 'cancelada' | 'completada'`)
   - `created_at` (`TIMESTAMPTZ`)

5. **`public.pedidos`** *(Cabecera de órdenes por mesa)*
   - `id` (`UUID`, PK)
   - `folio` (`TEXT`, formato `'#ORD-YYMMDDHH24MISSMS-XXXXXX'`)
   - `mesa_id` (`UUID`, nullable, FK -> `public.mesas(id)`)
   - `mesero_id` (`UUID`, nullable, FK -> `public.personal(id)`)
   - `estado_pedido` (`TEXT`: `'abierto' | 'en_preparacion' | 'listo_para_cobrar' | 'pagado' | 'cancelado'`)
   - `despachado` (`BOOLEAN`, `DEFAULT FALSE`)
   - `subtotal` (`NUMERIC(10, 2)`)
   - `impuesto` (`NUMERIC(10, 2)`)
   - `propina` (`NUMERIC(10, 2)`)
   - `total` (`NUMERIC(10, 2)`)
   - `created_at` (`TIMESTAMPTZ`)

6. **`public.pedido_items`** *(Detalle de platillos por pedido)*
   - `id` (`UUID`, PK)
   - `pedido_id` (`UUID`, FK -> `public.pedidos(id)`)
   - `nombre_platillo` (`TEXT`)
   - `cantidad` (`INTEGER`)
   - `precio_unitario` (`NUMERIC(10, 2)`)
   - `extras_notas` (`TEXT`, JSON serializado con `extras`, `sin` y `nota`)
   - `subtotal_item` (`NUMERIC(10, 2)`)

7. **`public.pagos`** *(Registro financiero de liquidaciones)*
   - `id` (`UUID`, PK)
   - `folio_transaccion` (`TEXT`, formato `'#TX-XXXXXXXXXXXX'`)
   - `pedido_id` (`UUID`, FK -> `public.pedidos(id)`)
   - `mesa_id` (`UUID`, nullable, FK -> `public.mesas(id)`)
   - `cajero_id` (`UUID`, nullable, FK -> `public.personal(id)`)
   - `servicio_etiqueta` (`TEXT`, nullable)
   - `subtotal` (`NUMERIC(10, 2)`)
   - `impuesto` (`NUMERIC(10, 2)`)
   - `propina` (`NUMERIC(10, 2)`)
   - `importe` (`NUMERIC(10, 2)`)
   - `metodo_pago` (`TEXT`: `'efectivo' | 'tarjeta' | 'pago_movil' | 'billetera_digital'`)
   - `estado` (`TEXT`: `'completado' | 'reembolsado' | 'pendiente'`)
   - `fecha_hora` (`TIMESTAMPTZ`)

---

### 4.2 Modelo No Relacional — Firebase Cloud Firestore (en la nube)

Colecciones documentales definidas en `src/app/firebase/firestore.models.ts` y operadas por `MenuService`, `CocinaService`, `MesasVivoService` y `MesasFirebaseSyncService`:

1. **Colección `menu_items`** *(Catálogo en tiempo real para clientes y personal)*
   - Documento ID: `<autoId>`
   - Campos:
     - `id` (`string`)
     - `nombre` (`string`)
     - `categoria` (`string`)
     - `precio` (`number`)
     - `descripcion` (`string`)
     - `imagenUrl` (`string`)
     - `disponible` (`boolean`)
     - `extrasDisponibles` (`string[]`)
     - `ordenVisual` (`number`)
     - `actualizadoEn` (`Timestamp | string | null`)

2. **Colección `cocina_ordenes`** *(Comandas activas en el tablero de cocina KDS)*
   - Documento ID: `<pedidoSqlId>` (vinculado al UUID de `public.pedidos`)
   - Campos:
     - `id` (`string`)
     - `folio` (`string`)
     - `pedidoSqlId` (`string`)
     - `mesaNumero` (`number`)
     - `mesaEtiqueta` (`string`, ej. `"Mesa 04"`)
     - `estadoCocina` (`'pendiente' | 'en_preparacion' | 'listo' | 'despachado'`)
     - `creadoEn`, `iniciadoEn`, `listoEn`, `despachadoEn` (`Timestamp | string | null`)
     - `atrasado` (`boolean`)
     - `items` (arreglo de subdocumentos embebidos):
       - `menuItemId` (`string`)
       - `nombre` (`string`)
       - `cantidad` (`number`)
       - `extras` (`string[]`)
       - `nota` (`string`)

3. **Colección `mesas_estado_vivo`** *(Estado visual en tiempo real del plano de mesas)*
   - Documento ID: `mesa-<numero>` (ej. `mesa-01` .. `mesa-28`)
   - Campos:
     - `id` (`string`)
     - `mesaSqlId` (`string`, UUID de `public.mesas`)
     - `numeroMesa` (`number`)
     - `zona` (`'Salón principal' | 'Terraza' | 'Barra'`)
     - `capacidad` (`number`)
     - `estadoVisual` (`'disponible' | 'ocupada' | 'reservada'`)
     - `ocupadaDesde` (`Timestamp | string | null`)
     - `meseroNombre` (`string | null`)
     - `reservacionResumen` (`object | null`: `{ reservacionId, cliente, personas, hora, notas }`)
     - `pedidoActivoResumen` (`object | null`: `{ pedidoSqlId, folio, total, estado, cantidadItems }`)
     - `actualizadoEn` (`Timestamp | string | null`)

---

## 5. Justificación del Proceso Administrado por la BD Relacional (Supabase / PostgreSQL)

El proceso principal administrado por la base de datos relacional es el **ciclo transaccional de reservaciones, toma/modificación de pedidos y cobro/liquidación financiera** (respaldado además por la integridad de los catálogos `personal`, `menu_items` y `mesas`).

Se eligió **PostgreSQL en Supabase** para este proceso por las siguientes razones técnicas:

1. **Atomicidad y consistencia ACID con bloqueos de concurrencia (`FOR UPDATE`):**
   - Operaciones críticas como reservar una mesa (`reserve_table`), confirmar llegada (`confirm_reservation_arrival`), crear un pedido con múltiples platillos (`create_order_with_items`), agregar platillos a un pedido existente (`add_items_to_order`) y registrar el pago (`register_order_payment`) se ejecutan dentro de funciones almacenadas **PL/pgSQL** invocadas vía RPC.
   - Si falla cualquier paso (por ejemplo, intentar reservar una mesa ocupada, liberar una mesa con un pedido activo o cobrar un pedido ya pagado), toda la transacción se revierte sin dejar datos inconsistentes.
2. **Validación financiera estricta del lado del servidor:**
   - En `register_order_payment`, PostgreSQL recalcula y verifica que `p_subtotal` coincida exactamente con la suma de `pedido_items.subtotal_item`, que `p_impuesto` sea exactamente `ROUND(p_subtotal * 0.16, 2)` (16%), y que `p_importe = p_subtotal + p_impuesto + p_propina`, antes de insertar en `pagos`, marcar el pedido como `'pagado'` y liberar automáticamente la mesa.
3. **Integridad referencial y restricciones de esquema:**
   - Llaves foráneas (`mesa_id -> mesas.id`, `pedido_id -> pedidos.id`, `cajero_id -> personal.id`, `auth_user_id -> auth.users.id`) y restricciones `CHECK` garantizan que no existan pagos huérfanos, precios negativos ni categorías o roles inválidos.
4. **Seguridad granular con Row Level Security (RLS):**
   - Mediante `public.current_staff_role()`, solo usuarios `administrador` pueden modificar `menu_items` o `personal`; solo `administrador` o `cajero` pueden ejecutar `register_order_payment`; y el público (`anon`) únicamente tiene acceso `SELECT` a `menu_items`.

---

## 6. Justificación del Proceso Administrado por la BD No Relacional (Firebase Cloud Firestore)

El proceso administrado por la base de datos no relacional es la **sincronización operativa en tiempo real del estado vivo de mesas, el tablero de cocina (KDS) y la disponibilidad del menú en vivo** (`mesas_estado_vivo`, `cocina_ordenes`, `menu_items`).

Se eligió **Cloud Firestore** para este proceso por las siguientes razones técnicas:

1. **Suscripciones en tiempo real sin *polling* (`onSnapshot`):**
   - Mediante `observeQuery` en `CocinaService`, `MesasVivoService` y `MenuService`, las pantallas conectadas reciben cambios al instante por WebSocket/stream persistente cuando se agrega una comanda desde `/mesas` (`MesasFirebaseSyncService.syncPedidoEnFirestore`), cambia el estado de preparación en cocina (`iniciarPreparacion`, `marcarComoListo`, `despacharOrden`) o cambia el estado visual de una mesa, evitando consultas repetitivas por intervalos a la API REST SQL.
2. **Estructura documental desnormalizada y objetos embebidos:**
   - En `cocina_ordenes`, cada ticket almacena directamente su arreglo `items[]` (nombre, cantidad, extras y notas) y metadatos de la mesa (`mesaNumero`, `mesaEtiqueta`), evitando *joins* multi-tabla en cada actualización de pantalla.
   - En `mesas_estado_vivo`, cada documento (`mesa-01` .. `mesa-28`) embebe opcionalmente `reservacionResumen` y `pedidoActivoResumen`, permitiendo pintar el plano completo de 28 mesas con una sola lectura reactiva de colección.
3. **Flexibilidad de esquema para atributos operativos y visuales:**
   - Colecciones como `menu_items` admiten arreglos variables como `extrasDisponibles` y campos de ordenamiento visual (`ordenVisual`) sin alterar migraciones SQL rígidas.
4. **Desacoplamiento y tolerancia a fallos:**
   - `MesasFirebaseSyncService` carga el SDK de Firestore de forma diferida (*lazy import*) y sincroniza las vistas vivas sin bloquear la transacción contable principal en Supabase.

---

## 7. Diseños Desarrollados de Cada Pantalla del Sistema

El sistema cuenta con **8 pantallas principales** (coincidentes con las rutas y vistas definidas en `src/app/app.routes.ts` y `src/app/app.html`):

| # | Pantalla | Ruta | Acceso / Rol | Tipo |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Bienvenida (`WelcomeComponent`) | `/` | Público | Entrada / Selector de flujo |
| 2 | Inicio de sesión (`LoginComponent`) | `/login` | Personal | Autenticación (Login) |
| 3 | Menú público / Gestión del menú | `/menu` | Público (lectura) / Admin (CRUD) | Catálogo y Consulta #1 |
| 4 | Mapa de mesas y Pedido de mesa (`Mesas`) | `/mesas` | Personal autenticado | Operación principal (SQL + Firestore) |
| 5 | Pantalla de cocina — KDS | `/cocina` | Personal autenticado | Tablero operativo en vivo |
| 6 | Pago y liquidación (Caja) | `/pedidos` | Personal autenticado (Cobro: Admin/Cajero) | Proceso transaccional de cobro |
| 7 | Historial de pagos (`PaymentHistoryComponent`) | `/historial-pagos` | Personal autenticado | Consulta de datos #2 (Analítica) |
| 8 | Gestión de personal (`Personal`) | `/personal` | Administrador | Catálogo y Consulta #3 |

### Pantalla 1: Bienvenida (`/`)
- **Descripción:** Punto de entrada de **bistroOS**. Permite elegir entre ingresar como cliente (redirige al menú público `/menu`) o como personal/administrador (redirige a `/login`).
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Bienvenida (/)]`

### Pantalla 2: Inicio de sesión (`/login`)
- **Descripción:** Formulario de acceso para personal con validación de correo y contraseña contra Supabase Auth, toggle para mostrar/ocultar contraseña y enlace de recuperación de contraseña (`Olvidé mi contraseña`).
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Inicio de sesión (/login)]`

### Pantalla 3: Menú público y Gestión del menú (`/menu`)
- **Descripción:** Vista responsiva de catálogo con barra de búsqueda, pestañas por categoría con conteo (*Todos, Hamburguesas, Pizzas, Acompañamientos, Bebidas, Postres*), filtro *Solo disponibles* y ordenamiento (*Recomendados, Precio ascendente/descendente, Nombre A–Z*). Para clientes es de solo lectura; para administradores habilita crear, editar, eliminar platillos y conmutar disponibilidad.
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Menú (/menu) — vista cliente y vista administrador]`

### Pantalla 4: Mapa de mesas y Pedido de mesa (`/mesas`)
- **Descripción:** Plano interactivo de 28 mesas distribuidas en 3 zonas (*Salón principal*, *Terraza*, *Barra*) con estados visuales (*Disponible*, *Ocupada*, *Reservada*). Incluye panel lateral para asignar mesero, gestionar reservaciones, confirmar llegada, liberar mesa y modal de dos columnas **Pedido de mesa / Tomar pedido** con modificadores rápidos y envío transaccional a Supabase + sincronización a Firestore.
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Mapa de mesas (/mesas) y modal de Toma de pedido]`

### Pantalla 5: Pantalla de cocina — KDS (`/cocina`)
- **Descripción:** Tablero en vivo con reloj, indicador de sincronización, buscador por número de orden o platillo, filtros (*Todos, Solo atrasados, En mesa, A domicilio*) y 3 columnas Kanban (*Pendientes*, *En preparación*, *Listos*) con alerta `ATRASADO` (`>= 10 min`) y botones para avanzar estado o despachar.
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Cocina KDS (/cocina)]`

### Pantalla 6: Pago y liquidación (`/pedidos`)
- **Descripción:** Terminal de caja que muestra el resumen del pedido seleccionado por mesa, cálculo automático de subtotal, impuesto (16%), selector de propina (10%, 15%, 18%, 20% o personalizada), impresión de recibo, métodos de pago (*Efectivo, Tarjeta, Pago móvil, Billetera digital*), teclado numérico y registro transaccional en Supabase (`register_order_payment`).
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Pago y liquidación (/pedidos)]`

### Pantalla 7: Historial de pagos (`/historial-pagos`) — *Consulta de datos*
- **Descripción:** Pantalla de consulta histórica con filtros por rango de fechas (*Desde / Hasta*), estado (*Todos, Completados, Reembolsados*), buscador por folio/cajero/mesa/método, tarjetas KPI (*Ingresos cobrados, Transacciones, Reembolsos*) y tabla paginada de resultados.
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Historial de pagos (/historial-pagos)]`

### Pantalla 8: Gestión de personal (`/personal`) — *Catálogo / Consulta*
- **Descripción:** Módulo exclusivo para rol `administrador` que lista el equipo de meseros (estado *Activo* / *Inactivo*, avatar o iniciales) y permite agregar, editar o desactivar lógicamente a cada mesero.
- **Captura de diseño desarrollado:**
  `[PENDIENTE: Insertar imagen de la pantalla Gestión de personal (/personal)]`

---

## 8. Plan de Trabajo del Equipo (Diagrama de Gantt)

Planificación basada en el historial de desarrollo del proyecto (`git log`, del 17 de noviembre al 06 de diciembre de 2026):

```mermaid
gantt
    title Plan de Trabajo — LiveOrderSistem (bistroOS)
    dateFormat  YYYY-MM-DD
    axisFormat  %d/%m

    section Base UI y Navegación (Bryan Hernandez)
    Pantallas iniciales y layout bistroOS           :done, b1, 2026-11-17, 2d
    Login, AuthService y Historial de pagos         :done, b2, 2026-11-18, 2d
    Integración Firebase Firestore y menú cliente   :done, b3, 2026-12-01, 3d

    section Módulos, BD Relacional y Hosting (Alberto Isai Silva Herrera)
    Inicialización del proyecto Angular             :done, i1, 2026-11-17, 1d
    Módulos de Personal y Mesas                     :done, i2, 2026-11-17, 2d
    Configuración de hosting (Vercel)               :done, i3, 2026-11-18, 2d
    Cuestionario de bienvenida y flujos             :done, i4, 2026-11-28, 2d
    Conexión BD Relacional Supabase y migración SQL :done, i5, 2026-12-01, 2d

    section Pruebas, Despliegue y Entrega Final (Equipo)
    Pruebas integrales y verificación en hosting    :active, e1, 2026-12-04, 2d
    Documentación final, capturas y PDF             :active, e2, 2026-12-05, 2d
```

| Integrante | Actividades principales | Periodo |
| :--- | :--- | :--- |
| **Bryan Hernandez** | Diseño e implementación de interfaz base (`app`), pantallas de menú, cocina (KDS), cobro/liquidación, login e historial de pagos; integración de Firebase Cloud Firestore (`MenuService`, `CocinaService`, `MesasVivoService`, `MesasFirebaseSyncService`) y mejoras al menú de cliente y pedido de mesa. | 17/11/2026 – 03/12/2026 |
| **Alberto Isai Silva Herrera** | Inicialización del repositorio Angular, implementación de módulos de Personal y Mesas, configuración de despliegue en Vercel (`vercel.json`), pantalla de bienvenida (`WelcomeComponent`), diseño e integración con Supabase (tablas, RLS, funciones RPC PL/pgSQL y seeds). | 17/11/2026 – 02/12/2026 |
| **Ambos (Equipo)** | Pruebas unitarias/integración, publicación final en hosting, recopilación de capturas, credenciales de evaluación y documento PDF de entrega. | 04/12/2026 – 06/12/2026 |

---

## 9. URLs del Proyecto

- **URL de Google Drive (acceso al código fuente):**
  `[PENDIENTE: Insertar enlace público o compartido de Google Drive con el código del proyecto]`
- **URL del proyecto en hosting público (Vercel — funcionamiento completo):**
  `[PENDIENTE: Insertar enlace público de despliegue, ej. https://live-order-sistem.vercel.app]`
  *(El proyecto cuenta con `vercel.json` configurado para compilar con `npm run build`, publicar `dist/LiveOrderSistem/browser` y redirigir todas las rutas hacia `index.html`).*

---

## 10. Manual Básico de Operación para Pruebas de Evaluación

### Flujo 1: Acceso como Cliente (Sin autenticación)
1. Abrir la URL pública del proyecto (`/`).
2. En la pantalla de bienvenida (**¿Eres cliente?**), hacer clic en **"Sí, soy cliente"**.
3. El sistema abrirá `/menu` en modo solo lectura:
   - Probar la barra de búsqueda por nombre o descripción.
   - Filtrar por categoría (*Hamburguesas, Pizzas, Acompañamientos, Bebidas, Postres*).
   - Activar **"Solo disponibles"** y probar las opciones de ordenamiento.

### Flujo 2: Acceso del Personal (`/login`)
1. Desde la pantalla de bienvenida, hacer clic en **"No, soy administrador / personal"** (o en **"Acceso personal"** desde `/menu`).
2. Ingresar correo y contraseña de una cuenta registrada en Supabase Auth y vinculada en `public.personal` (`activo = true`).
3. Al iniciar sesión, el sistema redirige automáticamente al **Mapa de mesas (`/mesas`)**.

### Flujo 3: Catálogo de Personal (`/personal`) — *Solo Administrador*
1. En el menú lateral izquierdo, seleccionar **Personal**.
2. Llenar el formulario **Agregar mesero** (Nombre y URL de avatar opcional) y guardar.
3. Verificar que el nuevo mesero aparece en la tabla como **Activo**, probar **Editar** y **Desactivar** (baja lógica).

### Flujo 4: Catálogo de Menú (`/menu`) — *Solo Administrador*
1. En el menú lateral, seleccionar **Menú**.
2. Hacer clic en **Agregar platillo**, completar nombre, descripción, precio, categoría e imagen, y guardar.
3. Probar el interruptor **Disponible / No disponible**, la edición y la eliminación de un platillo de prueba.

### Flujo 5: Proceso en BD Relacional + No Relacional — Mesas, Reservaciones y Pedidos (`/mesas`)
1. En **Mesas**, explorar las zonas (*Salón principal, Terraza, Barra*).
2. Seleccionar una mesa **Disponible**, asignar un mesero activo y/o registrar una **Reservación** (se ejecuta `reserve_table` en Supabase y se sincroniza a Firestore).
3. En una mesa reservada, probar **Confirmar llegada** (`confirm_reservation_arrival`).
4. Abrir **Tomar pedido**, agregar platillos con `+ Agregar`, ajustar cantidades/extras/notas y enviar el pedido.
   - Esto ejecuta `create_order_with_items` (o `add_items_to_order`) en **Supabase** y sincroniza la orden hacia **`cocina_ordenes`** y **`mesas_estado_vivo`** en **Cloud Firestore**.

### Flujo 6: Cocina en Vivo (`/cocina`)
1. Seleccionar **Cocina** en el menú lateral.
2. Observar la comanda en la columna **Pendientes**.
3. Hacer clic en **Iniciar preparación** (pasa a *En preparación*), luego en **Marcar como listo** (pasa a *Listos*) y finalmente en **DESPACHAR**.
4. Probar el buscador de órdenes y el menú **Filtros**.

### Flujo 7: Cobro y Consulta en Historial de Pagos (`/pedidos` y `/historial-pagos`)
1. Seleccionar **Pedidos** en el menú lateral y elegir el pedido activo en el selector superior.
2. Verificar subtotal, impuesto (16%) y seleccionar un porcentaje de propina.
3. Elegir un método de pago (*Efectivo, Tarjeta, Pago móvil, Billetera digital*) y hacer clic en **Registrar pago** (solo roles `administrador` o `cajero` pueden ejecutar `register_order_payment` en Supabase; el pedido pasa a `pagado` y la mesa vuelve a `disponible`).
4. Ir a **Historial de pagos** (`/historial-pagos`), comprobar la nueva transacción con su folio `#TX-...` y probar los filtros de fecha, estado, búsqueda y paginación.

---

## 11. Credenciales de Acceso para Evaluación

> **Nota técnica:** El sistema autentica al personal mediante **Supabase Auth** (`email` y `password`) y verifica que el usuario tenga una fila activa vinculada en `public.personal` (`auth_user_id = auth.uid()` y `activo = TRUE`). Solo los roles `administrador` y `cajero` pueden registrar pagos, y solo `administrador` puede gestionar `/personal` y editar `/menu`.

| Rol en el sistema | Permisos principales | Correo electrónico | Contraseña |
| :--- | :--- | :--- | :--- |
| **Administrador** | Acceso total: `/mesas`, `/cocina`, `/pedidos` (cobro), `/historial-pagos`, `/menu` (CRUD) y `/personal` (CRUD). | `[PENDIENTE: admin@ejemplo.com]` | `[PENDIENTE: Contraseña]` |
| **Cajero** | Operación de `/mesas`, `/cocina`, `/pedidos` (registro de cobros) y `/historial-pagos`. | `[PENDIENTE: cajero@ejemplo.com]` | `[PENDIENTE: Contraseña]` |
| **Mesero** | Operación de `/mesas` (toma de pedidos y reservaciones), `/cocina`, `/pedidos` (consulta) y `/historial-pagos`. | `[PENDIENTE: mesero@ejemplo.com]` | `[PENDIENTE: Contraseña]` |
| **Cocinero** | Operación en `/cocina` (KDS) y consulta de pantallas operativas de personal. | `[PENDIENTE: cocina@ejemplo.com]` | `[PENDIENTE: Contraseña]` |
| **Cliente (Público)** | Acceso directo sin credenciales desde **"Sí, soy cliente"** en `/` hacia `/menu` (solo lectura). | *No requiere* | *No requiere* |
