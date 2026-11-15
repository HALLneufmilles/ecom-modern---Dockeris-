# Read-only inventory preceding the separately controlled A2 installation.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$sql = @'
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SET LOCAL lock_timeout = '2s';
SELECT current_database() AS database, current_user AS role;
SELECT name, executed_at FROM public.mikro_orm_migrations ORDER BY name;
SELECT n.nspname AS schema, c.relname AS relation, pg_get_userbyid(c.relowner) AS owner
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE (n.nspname='public' AND c.relname IN
 ('cart','order','payment_collection','payment_session','cart_payment_collection',
  'order_cart','order_payment_collection','reconciliation_refund_operation',
  'reconciliation_stripe_refund'))
 OR n.nspname IN ('reconciliation_capture','capture_migrations')
ORDER BY n.nspname,c.relname;
SELECT rolname, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb
FROM pg_catalog.pg_roles WHERE rolname IN
 ('medusa','mvdw_capture_app','mvdw_capture_owner','mvdw_capture_migrator');
COMMIT;
'@
# Windows PowerShell can turn native stderr warnings into terminating errors.
# Retain both streams and always inspect the actual native exit code.
$previousPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    $output = $sql | & docker exec -i ecom-modern-postgres psql -X -w -U medusa -d medusa -v ON_ERROR_STOP=1 2>&1
    $exitCode = $LASTEXITCODE
} finally {
    $ErrorActionPreference = $previousPreference
}
$output | ForEach-Object { Write-Output $_.ToString() }
if ($exitCode -ne 0) { throw "A2 inventory failed with exit code $exitCode." }
