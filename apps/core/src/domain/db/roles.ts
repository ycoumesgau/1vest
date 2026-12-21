/**
 * The two database roles of `core` (data-and-migrations ADR, issue #8).
 *
 * The migrator owns `app` and `cms`, their tables, sequences and routines, and is used only by
 * the production build's migrations (`MIGRATION_DATABASE_URL`). The server's role
 * (`DATABASE_URL`) owns nothing: it may read and write rows, and call the schemas' routines; the
 * demo's reset empties the tables through one of them, `app.reset_truncate()`, which runs as
 * the owner (migration 0083). Not being the owner, it cannot alter, drop or truncate a table,
 * disable a trigger or a row-level security, or grant anything; and row-level security applies
 * to it, through one policy per table that names it.
 *
 * While one role does both (no `MIGRATION_DATABASE_URL`, as in production before the split),
 * nothing here runs: the owner needs no grant.
 */
import type { Client } from 'pg'

/** The migration journals: the server's role may read them, never write them. */
const JOURNALS: Record<'app' | 'cms', string[]> = {
  app: ['migrations'],
  cms: ['payload_migrations'],
}

/** The policy each table holds for the server's role. */
export const RUNTIME_POLICY = 'runtime'

const ROLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

const list = (names: readonly string[]) => names.map((name) => `'${name}'`).join(', ')

/**
 * SQL that gives the server's role what it needs on a schema, and nothing more: `USAGE` on the
 * schema; `SELECT, INSERT, UPDATE, DELETE` on its tables (`SELECT` only on the migration
 * journals, which it reads and never writes); `USAGE` on its sequences (nextval, currval);
 * `EXECUTE` on its routines (the triggers' functions need none, but a query may call a helper;
 * the one that matters, `app.reset_truncate()`, keeps its own guard); and the row-level security
 * policy that lets it see and write every row, the only policy a table holds. Anything else it
 * holds on a table (`TRUNCATE`, `REFERENCES`, `TRIGGER`, writes on a journal), on a sequence
 * (`SELECT`, `UPDATE`) or on the schema (`CREATE`) is taken back, and any other policy dropped. Run as the owner after every migration, so a
 * table added since is opened to it. It changes only what is missing or extra: a run that finds
 * everything in place takes no lock. Idempotent.
 */
export const openToRuntime = (schema: 'app' | 'cms', role: string): string => {
  if (!ROLE_NAME.test(role)) throw new Error('migrate: refused: unexpected runtime role name')
  const journals = list(JOURNALS[schema])
  return `
DO $$
DECLARE o record;
DECLARE wanted text[];
DECLARE priv text;
DECLARE pol record;
BEGIN
  -- Never on a schema the server's role owns: revoking from it would take from the owner.
  IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace WHERE nspname = '${schema}') = '${role}' THEN
    RAISE EXCEPTION 'migrate: refused: the server''s role owns ${schema}';
  END IF;
  IF NOT has_schema_privilege('${role}', '${schema}', 'USAGE') THEN
    EXECUTE format('GRANT USAGE ON SCHEMA ${schema} TO %I', '${role}');
  END IF;
  IF has_schema_privilege('${role}', '${schema}', 'CREATE') THEN
    EXECUTE format('REVOKE CREATE ON SCHEMA ${schema} FROM %I', '${role}');
  END IF;

  FOR o IN
    SELECT c.oid, c.relname, c.relname IN (${journals}) AS journal
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = '${schema}' AND c.relkind IN ('r', 'p')
  LOOP
    wanted := CASE WHEN o.journal THEN ARRAY['SELECT']
                   ELSE ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] END;
    FOREACH priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
    LOOP
      IF priv = ANY (wanted) AND NOT has_table_privilege('${role}', o.oid, priv) THEN
        EXECUTE format('GRANT %s ON TABLE ${schema}.%I TO %I', priv, o.relname, '${role}');
      ELSIF NOT priv = ANY (wanted) AND has_table_privilege('${role}', o.oid, priv) THEN
        EXECUTE format('REVOKE %s ON TABLE ${schema}.%I FROM %I', priv, o.relname, '${role}');
      END IF;
    END LOOP;
    -- No policy but the server's: another one, or ours changed, is dropped and made again.
    FOR pol IN
      SELECT policyname FROM pg_policies
       WHERE schemaname = '${schema}' AND tablename = o.relname
         AND policyname <> '${RUNTIME_POLICY}'
    LOOP
      EXECUTE format('DROP POLICY %I ON ${schema}.%I', pol.policyname, o.relname);
    END LOOP;
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
       WHERE schemaname = '${schema}' AND tablename = o.relname
         AND policyname = '${RUNTIME_POLICY}' AND roles = ARRAY['${role}']::name[]
         AND permissive = 'PERMISSIVE' AND cmd = 'ALL' AND qual = 'true' AND with_check = 'true'
    ) THEN
      EXECUTE format('DROP POLICY IF EXISTS ${RUNTIME_POLICY} ON ${schema}.%I', o.relname);
      EXECUTE format(
        'CREATE POLICY ${RUNTIME_POLICY} ON ${schema}.%I TO %I USING (true) WITH CHECK (true)',
        o.relname, '${role}');
    END IF;
  END LOOP;

  -- USAGE is what nextval and currval need; SELECT and UPDATE (setval) are taken back.
  FOR o IN
    SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = '${schema}' AND c.relkind = 'S'
  LOOP
    IF NOT has_sequence_privilege('${role}', o.oid, 'USAGE') THEN
      EXECUTE format('GRANT USAGE ON SEQUENCE ${schema}.%I TO %I', o.relname, '${role}');
    END IF;
    IF has_sequence_privilege('${role}', o.oid, 'SELECT, UPDATE') THEN
      EXECUTE format('REVOKE SELECT, UPDATE ON SEQUENCE ${schema}.%I FROM %I', o.relname, '${role}');
    END IF;
  END LOOP;

  FOR o IN
    SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = '${schema}' AND NOT has_function_privilege('${role}', p.oid, 'EXECUTE')
  LOOP
    EXECUTE format('GRANT EXECUTE ON ROUTINE ${schema}.%I(%s) TO %I', o.proname, o.args, '${role}');
  END LOOP;
END $$;`
}

/** Whether the connection's role owns both schemas (or neither exists yet). */
export async function ownsSchemas(client: Client): Promise<boolean> {
  const { rows } = await client.query<{ mine: boolean }>(
    `SELECT coalesce(bool_and(nspowner = current_user::regrole), true) AS mine
       FROM pg_namespace WHERE nspname IN ('app', 'cms')`,
  )
  return rows[0]?.mine ?? false
}

/** The role a connection string signs in as (Supabase's pooler names it `role.project`). */
export async function roleOf(client: Client): Promise<string> {
  const { rows } = await client.query<{ role: string }>('SELECT current_user AS role')
  return rows[0]?.role ?? ''
}

/**
 * What the migrator must do before it migrates, read on its own connection:
 * - `one-role`: the server signs in as the migrator; nothing to grant.
 * - `split`: the migrator owns both schemas (or they do not exist yet); open them to the server.
 * - `adopt`: the server's role still owns the schemas and the migrator is a member of it: the
 *   migrator takes them over, in one transaction with the grants (`adoptSchemas`).
 * - a string starting with `refused`: neither; the build stops before any change.
 */
export async function rolePlan(
  migrator: Client,
  runtimeRole: string,
): Promise<'one-role' | 'split' | 'adopt' | `refused: ${string}`> {
  const self = await roleOf(migrator)
  const { rows } = await migrator.query<{ owner: string }>(
    `SELECT DISTINCT pg_get_userbyid(nspowner) AS owner FROM pg_namespace
      WHERE nspname IN ('app', 'cms')`,
  )
  const owners = rows.map((row) => row.owner)
  if (self === runtimeRole) {
    if (owners.every((owner) => owner === self)) return 'one-role'
    return `refused: the server's role ${self} does not own the schemas: set MIGRATION_DATABASE_URL`
  }
  if (owners.every((owner) => owner === self)) return 'split'
  if (owners.every((owner) => owner === self || owner === runtimeRole)) {
    const { rows: can } = await migrator.query<{ member: boolean; plain: boolean }>(
      `SELECT pg_has_role(current_user, $1, 'USAGE') AS member,
              NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolbypassrls) AS plain
         FROM pg_roles r WHERE r.rolname = $1`,
      [runtimeRole],
    )
    if (!can[0]?.member)
      return `refused: the schemas are owned by the server's role, ${runtimeRole}, and the migration role is not a member of it`
    if (!can[0]?.plain)
      return `refused: the server's role ${runtimeRole} holds a superuser, role, database or row-security bypass attribute`
    return 'adopt'
  }
  return `refused: the schemas are owned by ${owners.join(', ')}, not by the migration role ${self}`
}

/**
 * The migrator takes over everything the server's role owns in this database, and opens both
 * schemas to it, in one transaction: the server never meets a table it cannot read.
 */
export async function adoptSchemas(migrator: Client, runtimeRole: string): Promise<void> {
  if (!ROLE_NAME.test(runtimeRole))
    throw new Error('migrate: refused: unexpected runtime role name')
  await migrator.query('BEGIN')
  try {
    // Every table stays locked until COMMIT: requests wait at most this long behind it.
    await migrator.query(`SET LOCAL lock_timeout = '2s'`)
    await migrator.query(`SET LOCAL statement_timeout = '30s'`)
    await migrator.query(`REASSIGN OWNED BY "${runtimeRole}" TO CURRENT_USER`)
    await migrator.query(openToRuntime('cms', runtimeRole))
    await migrator.query(openToRuntime('app', runtimeRole))
    await migrator.query('COMMIT')
  } catch (error) {
    await migrator.query('ROLLBACK')
    throw error
  }
}
