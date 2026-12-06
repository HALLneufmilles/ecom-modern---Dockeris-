import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261205161000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`CREATE TABLE mvdw_staff_code (
      staff_id text PRIMARY KEY REFERENCES mvdw_staff_account(id),
      code_hash text NOT NULL CHECK (code_hash ~ '^[0-9a-f]{64}$'),
      expires_at timestamptz NOT NULL
    );`)
    this.addSql(`CREATE TABLE mvdw_staff_session (
      token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
      staff_id text NOT NULL REFERENCES mvdw_staff_account(id),
      idle_expires_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
      CHECK (idle_expires_at <= expires_at)
    );`)
    this.addSql("CREATE INDEX mvdw_staff_session_staff_idx ON mvdw_staff_session (staff_id);")
    this.addSql(`CREATE TABLE mvdw_staff_attempt (
      key text PRIMARY KEY, attempts integer NOT NULL CHECK (attempts > 0),
      expires_at timestamptz NOT NULL
    );`)
    this.addSql("CREATE INDEX mvdw_staff_attempt_expiry_idx ON mvdw_staff_attempt (expires_at);")
  }

  override async down(): Promise<void> {
    this.addSql("DROP TABLE mvdw_staff_attempt;")
    this.addSql("DROP TABLE mvdw_staff_session;")
    this.addSql("DROP TABLE mvdw_staff_code;")
  }
}
