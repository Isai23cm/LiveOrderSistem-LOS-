# LiveOrderSistem

This project was generated using [Angular CLI](https://github.com/angular/angular-cli) version 22.2.7.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Supabase REST API and database setup

The application includes a shared client for Supabase's REST API (PostgREST). Configure
`supabase.url` and `supabase.anonKey` in `src/environments/environment.ts` with the project URL
and the **anon/public** key from Supabase. Do not put a `service_role` key in a browser app.
The anon key is public; configure Row Level Security (RLS) policies for every exposed table.

Run `supabase/migrations/20261202000000_catalog_and_auth.sql` in the Supabase SQL Editor after
the original tables and `set_updated_at()` function exist. This adds the `menu_items` catalog,
the `auth_user_id` link on `personal`, order dispatch state, transactional REST functions, and
Row Level Security policies.

To enable staff login, create a user in Supabase Authentication, then link that user's Auth UUID
to the matching staff row in the SQL Editor. For an existing staff row:

```sql
UPDATE public.personal
SET auth_user_id = '<AUTH_USER_UUID>'
WHERE id = '<PERSONAL_UUID>';
```

For the first administrator, insert the linked row instead:

```sql
INSERT INTO public.personal (nombre, rol, auth_user_id)
VALUES ('Administrador', 'administrador', '<AUTH_USER_UUID>');
```

Only active staff with a linked Auth account can sign in. The role in `personal.rol` is the
application role; only administrators can manage staff and menu items. Seed the restaurant tables
in `mesas` by running `supabase/seeds/mesas.sql` in the SQL Editor. It inserts the 28 layout
tables only when their table number is missing, without changing existing table states. After
linking the administrator, add the real menu items from the menu screen.

`SupabaseRestService` provides typed `select`, `insert`, `update`, `delete`, and `rpc` methods.
Updates and deletes require filters. HTTP and PostgREST errors are surfaced in the corresponding
screen. For example:

```ts
const rows = await firstValueFrom(
  supabaseRest.select<PersonalRow>('personal', { activo: true }),
);
```

The menu, staff, table, reservation, order, kitchen, checkout, and payment-history screens use
Supabase once the migration has been applied and the project is seeded with its data.

## Login and payments

Checkout records payments in Supabase; it does not charge a bank card. Connect a payment provider
before accepting real card payments.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Deploying to Vercel

Import this repository into Vercel. The root `vercel.json` configures the production build
(`npm run build`), publishes `dist/LiveOrderSistem/browser`, and routes application paths back to
Angular so pages such as `/mesas` continue to work when opened directly or refreshed.

Set the Supabase URL and anon/public key for the production build in
`src/environments/environment.ts`. The anon key is expected to be public in a browser bundle;
never use a `service_role` key there, and rely on the migration's RLS policies to protect data.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
