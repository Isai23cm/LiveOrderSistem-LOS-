# LiveOrderSistem

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.7.

## Servidor de desarrollo

Para iniciar un servidor de desarrollo local, ejecuta:

```bash
ng serve
```

Una vez que el servidor esté en ejecución, abre tu navegador y ve a `http://localhost:4200/`. La aplicación se recargará automáticamente cada vez que modifiques cualquiera de los archivos fuente.

## Configuración de la API REST y base de datos de Supabase

La aplicación incluye un cliente compartido para la API REST de Supabase (PostgREST). Configura `supabase.url` y `supabase.anonKey` en `src/environments/environment.ts` con la URL del proyecto y la clave **anon/public** de Supabase. No coloques una clave `service_role` en una aplicación de navegador. La clave anon es pública; configura políticas de seguridad a nivel de fila (RLS) para cada tabla expuesta.

Ejecuta `supabase/migrations/20261202000000_catalog_and_auth.sql` en el Editor SQL de Supabase después de que existan las tablas originales y la función `set_updated_at()`. Esto agrega el catálogo `menu_items`, el enlace `auth_user_id` en `personal`, el estado de despacho de pedidos, las funciones REST transaccionales y las políticas de seguridad a nivel de fila (RLS).

Para habilitar el inicio de sesión del personal, crea un usuario en Supabase Authentication y luego vincula el UUID de Auth de ese usuario con la fila correspondiente del personal en el Editor SQL. Para una fila de personal existente:

```sql
UPDATE public.personal
SET auth_user_id = '<AUTH_USER_UUID>'
WHERE id = '<PERSONAL_UUID>';
```

Para el primer administrador, inserta en su lugar la fila vinculada:

```sql
INSERT INTO public.personal (nombre, rol, auth_user_id)
VALUES ('Administrador', 'administrador', '<AUTH_USER_UUID>');
```

Solo el personal activo con una cuenta de Auth vinculada puede iniciar sesión. El rol en `personal.rol` es el rol de la aplicación; solo los administradores pueden gestionar el personal y los elementos del menú. Inicializa las mesas del restaurante en `mesas` ejecutando `supabase/seeds/mesas.sql` en el Editor SQL. Este script inserta las 28 mesas del plano solo cuando falta su número de mesa, sin modificar los estados de las mesas existentes. Después de vincular al administrador, agrega los platillos reales del menú desde la pantalla de menú.

`SupabaseRestService` proporciona métodos tipados `select`, `insert`, `update`, `delete` y `rpc`. Las actualizaciones y eliminaciones requieren filtros. Los errores de HTTP y PostgREST se muestran en la pantalla correspondiente. Por ejemplo:

```ts
const rows = await firstValueFrom(
  supabaseRest.select<PersonalRow>('personal', { activo: true }),
);
```

Las pantallas de menú, personal, mesas, reservaciones, pedidos, cocina, caja e historial de pagos utilizan Supabase una vez que se ha aplicado la migración y se ha cargado el proyecto con sus datos iniciales.

## Configuración de Firebase (Cloud Firestore) y sincronización en tiempo real

Junto con Supabase (SQL), el proyecto integra **Firebase (`firebase` v13.4+)** utilizando **Cloud Firestore** (base de datos `(default)`, no Realtime Database).

### 1. Credenciales (`src/environments/environment.ts`)

Configura el objeto `firebase` junto con `supabase` en `src/environments/environment.ts`:

```ts
export const environment = {
  supabase: {
    url: '<SUPABASE_URL>',
    anonKey: '<SUPABASE_ANON_KEY>',
  },
  firebase: {
    apiKey: '<FIREBASE_API_KEY>',
    authDomain: '<PROJECT_ID>.firebaseapp.com',
    projectId: '<PROJECT_ID>',
    storageBucket: '<PROJECT_ID>.firebasestorage.app',
    messagingSenderId: '<SENDER_ID>',
    appId: '<APP_ID>',
    measurementId: '<MEASUREMENT_ID>',
  },
};
```

### 2. Estructura de carpetas de Firebase (`src/app/firebase/`)

- `firebase.service.ts`: `InjectionToken` `FIREBASE_CONFIG` y `FirebaseService` que exponen `app`, `auth` y `firestore`.
- `firestore.models.ts`: Modelos de TypeScript (`MenuItem`, `MenuItemInput`, `CocinaOrden`, `CocinaItem`, `MesaEstadoVivo`, `EstadoCocina`, `EstadoMesaVisual`, `ZonaMesaVivo`, `ReservacionResumen`, `PedidoActivoResumen`).
- `firestore.helpers.ts` / `firestore-errors.ts`: `observeQuery` compartido (`onSnapshot` -> `Observable`), validación de IDs y formateo de errores de Firestore en español.
- `menu.service.ts` (`MenuService`): `getMenuEnVivo()` en tiempo real, además de `crearPlatillo`, `actualizarPlatillo`, `cambiarDisponibilidad` y `eliminarPlatillo` en `menu_items`.
- `cocina.service.ts` (`CocinaService`): `getOrdenesCocinaEnVivo()` en tiempo real, además de `iniciarPreparacion`, `marcarComoListo` y `despacharOrden` en `cocina_ordenes`.
- `mesas-vivo.service.ts` (`MesasVivoService`): `getMesasEnVivo()` en tiempo real, además de `actualizarEstadoMesa`, `asignarMeseroVisible` y `actualizarPedidoActivoResumen` en `mesas_estado_vivo`.

### 3. Reglas e índices de Firestore

En **Consola de Firebase -> Compilación -> Firestore Database -> Reglas**, asegúrate de que las reglas permitan el acceso a `menu_items`, `cocina_ordenes` y `mesas_estado_vivo` (para producción, habilita Firebase Authentication y restringe las escrituras a los roles del personal autenticado).

Al llamar a `MenuService.getMenuEnVivo(true)` (`where('disponible', '==', true)` + `orderBy('ordenVisual', 'asc')`), crea el índice compuesto (`disponible` Ascendente, `ordenVisual` Ascendente) en `menu_items` cuando Firestore lo solicite.

## Resumen de pantallas

- **Bienvenida (`/`) e Inicio de sesión (`/login`)**: Punto de entrada para clientes no autenticados (`/menu`) y personal autenticado mediante Supabase (`/mesas`, `/cocina`, `/pedidos`, `/historial-pagos`, `/personal`).
- **Menú de clientes (`/menu`)**: Vista de catálogo de solo lectura para comensales/clientes con búsqueda, pestañas de categorías y conteos, filtro de disponibilidad (`Solo disponibles`), ordenamiento (`Recomendados`, precio ascendente/descendente, A–Z) e imágenes de respaldo para los platillos. Los administradores autenticados en `/menu` obtienen gestión completa del menú (crear, editar, cambiar disponibilidad, eliminar).
- **Mesas y pedidos de mesa (`/mesas`)**: Mapa interactivo del restaurante (`Salón principal`, `Terraza`, `Barra`), búsqueda y gestión de reservaciones, asignación de meseros, desglose detallado de pedidos activos y un modal de dos columnas **Pedido de mesa / Tomar pedido** con `+ Agregar` en 1 clic, selectores de cantidad, etiquetas rápidas de modificadores y resumen del pedido en vivo. Los pedidos se guardan de forma transaccional en Supabase (`OrdersStore.agregarItems`) y se sincronizan bajo demanda con Cloud Firestore (`cocina_ordenes` y `mesas_estado_vivo`) a través de `MesasFirebaseSyncService`.

## Inicio de sesión y pagos

El módulo de caja registra los pagos en Supabase; no realiza cargos a tarjetas bancarias. Conecta un proveedor de pagos antes de aceptar pagos reales con tarjeta.

## Generación de código (Scaffolding)

Angular CLI incluye potentes herramientas de generación de código. Para generar un nuevo componente, ejecuta:

```bash
ng generate component component-name
```

Para ver una lista completa de los esquemas disponibles (como `components`, `directives` o `pipes`), ejecuta:

```bash
ng generate --help
```

## Compilación

Para compilar el proyecto, ejecuta:

```bash
ng build
```

Esto compilará tu proyecto y almacenará los artefactos de compilación en el directorio `dist/`. De forma predeterminada, la compilación de producción optimiza tu aplicación en cuanto a rendimiento y velocidad.

## Despliegue en Vercel

Importa este repositorio en Vercel. El archivo `vercel.json` en la raíz configura la compilación de producción (`npm run build`), publica `dist/LiveOrderSistem/browser` y redirige las rutas de la aplicación de vuelta a Angular para que páginas como `/mesas` sigan funcionando al abrirlas directamente o al recargarlas.

Configura la URL de Supabase y la clave anon/public para la compilación de producción en `src/environments/environment.ts`. Se espera que la clave anon sea pública en el paquete del navegador; nunca uses una clave `service_role` allí y apóyate en las políticas RLS de la migración para proteger los datos.

## Ejecución de pruebas unitarias

Para ejecutar pruebas unitarias con el ejecutor de pruebas [Vitest](https://vitest.dev/), utiliza el siguiente comando:

```bash
npm test -- --watch=false
```

## Ejecución de pruebas de extremo a extremo (E2E)

Para ejecutar pruebas de extremo a extremo (e2e), ejecuta:

```bash
ng e2e
```

Angular CLI no incluye un framework de pruebas de extremo a extremo de forma predeterminada. Puedes elegir el que mejor se adapte a tus necesidades.

## Recursos adicionales

Para obtener más información sobre el uso de Angular CLI, incluidas referencias detalladas de comandos, visita la página [Descripción general y referencia de comandos de Angular CLI](https://angular.dev/tools/cli).
