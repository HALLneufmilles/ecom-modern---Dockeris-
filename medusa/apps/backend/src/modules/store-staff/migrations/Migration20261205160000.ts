import { Migration } from "@medusajs/framework/mikro-orm/migrations"

export class Migration20261205160000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`CREATE TABLE mvdw_company (
      id text PRIMARY KEY, singleton boolean NOT NULL UNIQUE DEFAULT true CHECK (singleton),
      name text NOT NULL, address text NOT NULL DEFAULT '', about text NOT NULL DEFAULT '',
      phone text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '',
      contract_limit integer NOT NULL CHECK (contract_limit > 0),
      created_at timestamptz NOT NULL DEFAULT now()
    );`)
    this.addSql(`CREATE TABLE mvdw_staff_account (
      id text PRIMARY KEY, company_id text NOT NULL REFERENCES mvdw_company(id),
      auth_identity_id text NOT NULL UNIQUE, full_name text NOT NULL,
      role text NOT NULL CHECK (role = 'store_admin'),
      status text NOT NULL CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
      created_at timestamptz NOT NULL DEFAULT now()
    );`)
    this.addSql("CREATE INDEX mvdw_staff_account_company_status_idx ON mvdw_staff_account (company_id, status);")
  }

  override async down(): Promise<void> {
    this.addSql("DROP TABLE mvdw_staff_account;")
    this.addSql("DROP TABLE mvdw_company;")
  }
}
