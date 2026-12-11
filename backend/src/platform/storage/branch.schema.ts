/**
 * Disposable development schema ONLY, not a production migration or identity schema.
 * Creation is explicit on a newly owned EMPTY database. No DROP/reset/reuse path.
 * Runtime execution/constraint/concurrency acceptance require a separate grant.
 */
export interface SqlConnection {
  query(sql: string, values?: readonly unknown[]): Promise<unknown>;
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
  destroy(): void;
}
export interface SqlPool {
  getConnection(): Promise<SqlConnection>;
  end(): Promise<void>;
}
export interface DevelopmentDatabaseConfig {
  readonly environment: 'development';
  readonly purpose: 'SECURITY_DISPOSABLE_ONLY';
  readonly host: '127.0.0.1';
  readonly port: number;
  readonly database: string;
  readonly user: string;
  readonly password: string;
}
export function assertDevelopmentDatabase(config: DevelopmentDatabaseConfig): void {
  if (!config || config.environment !== 'development' || config.purpose !== 'SECURITY_DISPOSABLE_ONLY' ||
      config.host !== '127.0.0.1' || !Number.isInteger(config.port) || config.port < 1024 || config.port > 65535 ||
      !/^sec_fixture_[a-f0-9]{16}$/.test(config.database) || config.user !== 'sec_fixture' ||
      typeof config.password !== 'string' || config.password.length < 16) {
    throw new Error('DISPOSABLE_DATABASE_CONFIG_REQUIRED');
  }
}
export function sqlRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value) || !value.every(row => row !== null && typeof row === 'object' && !Array.isArray(row))) {
    throw new Error('DATABASE_RESULT_INVALID');
  }
  return value as Record<string, unknown>[];
}
export function decimal(value: unknown): string {
  const text = typeof value === 'bigint' ? value.toString() : typeof value === 'string' ? value : '';
  if (!/^[1-9][0-9]{0,19}$/.test(text) ||
      (text.length === 20 && text > '18446744073709551615')) throw new Error('DATABASE_ID_INVALID');
  return text;
}
const tail = ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin';
export const DEVELOPMENT_SCHEMA = Object.freeze([
  `CREATE TABLE sec_fnd_organizations (
    id BIGINT UNSIGNED PRIMARY KEY, state VARCHAR(16) NOT NULL,
    authz_epoch BIGINT UNSIGNED NOT NULL DEFAULT 1,
    CHECK (id > 0 AND state IN ('ACTIVE','INACTIVE') AND authz_epoch > 0)
  )` + tail,
  `CREATE TABLE sec_fnd_actors (
    id BIGINT UNSIGNED PRIMARY KEY, state VARCHAR(16) NOT NULL,
    CHECK (id > 0 AND state IN ('ACTIVE','INACTIVE','REVOKED'))
  )` + tail,
  // MariaDB 10.4 rejects CHECK references to AUTO_INCREMENT columns.
  // IDs stay server-allocated UNSIGNED; the API/domain enforces positive IDs.
  // This does not assert arbitrary direct-SQL zero-ID rejection.
  `CREATE TABLE sec_fnd_branches (
    organization_id BIGINT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    code VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL, name VARCHAR(160) NOT NULL,
    state VARCHAR(16) NOT NULL DEFAULT 'ACTIVE', version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(6) NOT NULL, updated_at DATETIME(6) NOT NULL,
    PRIMARY KEY(organization_id,id), UNIQUE KEY branch_sequence(id),
    UNIQUE KEY branch_org_code(organization_id,code),
    KEY branch_active(organization_id,state,id),
    FOREIGN KEY(organization_id) REFERENCES sec_fnd_organizations(id) ON DELETE RESTRICT,
    CHECK(version > 0 AND state IN ('ACTIVE','INACTIVE')),
    CHECK(code REGEXP '^[A-Z0-9_-]{1,32}$' AND CHAR_LENGTH(name) BETWEEN 1 AND 160)
  )` + tail,
  `CREATE TABLE sec_fnd_memberships (
    organization_id BIGINT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL, actor_id BIGINT UNSIGNED NOT NULL,
    state VARCHAR(16) NOT NULL, authz_version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY(organization_id,id), UNIQUE KEY membership_actor(organization_id,actor_id),
    FOREIGN KEY(organization_id) REFERENCES sec_fnd_organizations(id) ON DELETE RESTRICT,
    FOREIGN KEY(actor_id) REFERENCES sec_fnd_actors(id) ON DELETE RESTRICT,
    CHECK(id > 0 AND state IN ('ACTIVE','REVOKED') AND authz_version > 0)
  )` + tail,
  `CREATE TABLE sec_fnd_grants (
    organization_id BIGINT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL, membership_id BIGINT UNSIGNED NOT NULL,
    state VARCHAR(16) NOT NULL, scope_kind VARCHAR(16) NOT NULL, branch_id BIGINT UNSIGNED NULL,
    target_key BIGINT UNSIGNED NOT NULL, can_read TINYINT NOT NULL, can_create TINYINT NOT NULL,
    version BIGINT UNSIGNED NOT NULL DEFAULT 1,
    PRIMARY KEY(organization_id,id),
    UNIQUE KEY grant_target(organization_id,membership_id,scope_kind,target_key),
    FOREIGN KEY(organization_id,membership_id) REFERENCES sec_fnd_memberships(organization_id,id) ON DELETE RESTRICT,
    FOREIGN KEY(organization_id,branch_id) REFERENCES sec_fnd_branches(organization_id,id) ON DELETE RESTRICT,
    CHECK(id > 0 AND version > 0 AND state IN ('ACTIVE','REVOKED')),
    CHECK(can_read IN (0,1) AND can_create IN (0,1) AND can_read + can_create > 0),
    CHECK((scope_kind='ORGANIZATION' AND branch_id IS NULL AND target_key=0) OR
          (scope_kind='BRANCH' AND branch_id IS NOT NULL AND branch_id > 0 AND target_key=branch_id))
  )` + tail,
  `CREATE TABLE sec_fnd_audit (
    organization_id BIGINT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_id BIGINT UNSIGNED NOT NULL, operation VARCHAR(32) NOT NULL,
    branch_id BIGINT UNSIGNED NOT NULL, request_id VARCHAR(128) NOT NULL,
    payload LONGTEXT NOT NULL, occurred_at DATETIME(6) NOT NULL,
    PRIMARY KEY(organization_id,id), UNIQUE KEY audit_sequence(id),
    FOREIGN KEY(organization_id,actor_id) REFERENCES sec_fnd_memberships(organization_id,actor_id) ON DELETE RESTRICT,
    FOREIGN KEY(organization_id,branch_id) REFERENCES sec_fnd_branches(organization_id,id) ON DELETE RESTRICT,
    CHECK(operation='branches.create' AND JSON_VALID(payload))
  )` + tail,
  `CREATE TABLE sec_fnd_outbox (
    organization_id BIGINT UNSIGNED NOT NULL, id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    branch_id BIGINT UNSIGNED NOT NULL, version BIGINT UNSIGNED NOT NULL,
    event_type VARCHAR(32) NOT NULL, payload LONGTEXT NOT NULL,
    created_at DATETIME(6) NOT NULL, delivery_state VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    PRIMARY KEY(organization_id,id), UNIQUE KEY outbox_sequence(id),
    UNIQUE KEY outbox_transition(organization_id,event_type,branch_id,version),
    FOREIGN KEY(organization_id,branch_id) REFERENCES sec_fnd_branches(organization_id,id) ON DELETE RESTRICT,
    CHECK(event_type='branches.created' AND version > 0 AND delivery_state='PENDING' AND JSON_VALID(payload))
  )` + tail,
  `CREATE TABLE sec_fnd_receipts (
    organization_id BIGINT UNSIGNED NOT NULL, actor_id BIGINT UNSIGNED NOT NULL,
    operation VARCHAR(32) NOT NULL, key_digest CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    fingerprint CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    branch_id BIGINT UNSIGNED NOT NULL, outcome_json LONGTEXT NOT NULL, created_at DATETIME(6) NOT NULL,
    PRIMARY KEY(organization_id,actor_id,operation,key_digest),
    FOREIGN KEY(organization_id,actor_id) REFERENCES sec_fnd_memberships(organization_id,actor_id) ON DELETE RESTRICT,
    FOREIGN KEY(organization_id,branch_id) REFERENCES sec_fnd_branches(organization_id,id) ON DELETE RESTRICT,
    CHECK(operation='branches.create' AND key_digest REGEXP '^[0-9a-f]{64}$' AND
          fingerprint REGEXP '^[0-9a-f]{64}$' AND JSON_VALID(outcome_json))
  )` + tail,
]);

/** Bind the supplied connection before any catalog check, DDL or fixture mutation. */
async function assertSelectedDevelopmentDatabase(connection: SqlConnection,
  config: DevelopmentDatabaseConfig): Promise<void> {
  assertDevelopmentDatabase(config);
  const rows = sqlRows(await connection.query('SELECT DATABASE() AS selected_database'));
  if (rows.length !== 1 || rows[0]!.selected_database !== config.database) {
    throw new Error('DATABASE_BINDING_MISMATCH');
  }
}

export async function initializeEmptyDevelopmentSchema(connection: SqlConnection,
  config: DevelopmentDatabaseConfig): Promise<void> {
  await assertSelectedDevelopmentDatabase(connection, config);
  const rows = sqlRows(await connection.query(
    'SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [config.database]));
  if (rows.length !== 0) throw new Error('OWNED_DATABASE_MUST_BE_EMPTY');
  // MariaDB DDL commits implicitly. Failure leaves an incomplete database for evidence.
  // Never retry/reset/drop it: the owning isolated harness must report that result.
  for (const statement of DEVELOPMENT_SCHEMA) await connection.query(statement);
}

/** Fictitious pre-established authorities, NOT organization/owner provisioning. */
export async function seedDevelopmentFixtures(connection: SqlConnection,
  config: DevelopmentDatabaseConfig): Promise<void> {
  await assertSelectedDevelopmentDatabase(connection, config);
  await connection.beginTransaction();
  try {
    await connection.query("INSERT INTO sec_fnd_organizations(id,state) VALUES(1,'ACTIVE'),(2,'ACTIVE')");
    await connection.query("INSERT INTO sec_fnd_actors(id,state) VALUES(11,'ACTIVE'),(12,'ACTIVE'),(13,'REVOKED'),(14,'ACTIVE'),(21,'ACTIVE'),(99,'ACTIVE')");
    await connection.query(`INSERT INTO sec_fnd_branches(organization_id,id,code,name,state,version,created_at,updated_at)
      VALUES(1,101,'FIXTURE_A1','Fictitious A1','ACTIVE',1,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6)),
      (1,102,'FIXTURE_A2','Fictitious A2','ACTIVE',1,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6)),
      (2,201,'FIXTURE_B1','Fictitious B1','ACTIVE',1,UTC_TIMESTAMP(6),UTC_TIMESTAMP(6))`);
    await connection.query(`INSERT INTO sec_fnd_memberships(organization_id,id,actor_id,state)
      VALUES(1,111,11,'ACTIVE'),(1,112,12,'ACTIVE'),(1,113,13,'REVOKED'),
      (1,114,14,'ACTIVE'),(2,211,21,'ACTIVE'),(1,199,99,'ACTIVE')`);
    await connection.query(`INSERT INTO sec_fnd_grants
      (organization_id,id,membership_id,state,scope_kind,branch_id,target_key,can_read,can_create)
      VALUES(1,1001,111,'ACTIVE','ORGANIZATION',NULL,0,1,1),
      (1,1002,112,'ACTIVE','BRANCH',101,101,1,0),
      (1,1003,113,'REVOKED','ORGANIZATION',NULL,0,1,1),
      (1,1004,114,'ACTIVE','ORGANIZATION',NULL,0,1,1),
      (2,2001,211,'ACTIVE','ORGANIZATION',NULL,0,1,1)`);
    await connection.commit();
  } catch (error) { await connection.rollback(); throw error; }
}
