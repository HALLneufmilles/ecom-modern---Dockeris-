-- Catalog metadata only: never selects rows from Medusa tables.
BEGIN READ ONLY;
SELECT json_build_object(
  'database', current_database(),
  'user', current_user,
  'server_version_num', current_setting('server_version_num')::int,
  'extensions', (SELECT json_agg(extname ORDER BY extname) FROM pg_extension),
  'relations', (SELECT json_agg(x ORDER BY x.schema, x.name) FROM (
    SELECT n.nspname AS schema, c.relname AS name, c.relkind AS kind,
      (SELECT json_agg(json_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),
        'not_null',a.attnotnull,'identity',a.attidentity,'generated',a.attgenerated,
        'default',pg_get_expr(d.adbin,d.adrelid)) ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum
       WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS columns,
      (SELECT json_agg(json_build_object('name',co.conname,'definition',pg_get_constraintdef(co.oid),
        'referenced_schema',rn.nspname,'referenced_table',rc.relname) ORDER BY co.conname)
       FROM pg_constraint co LEFT JOIN pg_class rc ON rc.oid=co.confrelid
       LEFT JOIN pg_namespace rn ON rn.oid=rc.relnamespace WHERE co.conrelid=c.oid) AS constraints,
      (SELECT json_agg(pg_get_indexdef(i.indexrelid) ORDER BY i.indexrelid::regclass::text)
       FROM pg_index i WHERE i.indrelid=c.oid) AS indexes
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_toast'
      AND c.relkind IN ('r','p','v','m','f','S')
  ) x),
  'types', (SELECT json_agg(json_build_object('schema',n.nspname,'name',t.typname,'kind',t.typtype,
    'enum_labels',(SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid=t.oid))
    ORDER BY n.nspname,t.typname) FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_toast')
);
COMMIT;
