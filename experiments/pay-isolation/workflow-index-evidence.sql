-- R6.4.22: metadata for ONE index; no table rows, writes or acceptance rule.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
SELECT json_build_object(
  'server_version_num', current_setting('server_version_num')::int,
  'database_locale', (SELECT json_build_object('encoding',pg_encoding_to_char(encoding),
    'provider',datlocprovider,'collate',datcollate,'ctype',datctype,
    'icu_locale',daticulocale,'version',datcollversion,
    'actual_version',pg_database_collation_actual_version(oid))
    FROM pg_database WHERE datname=current_database()),
  'index', (SELECT json_build_object(
    'definition',pg_get_indexdef(i.indexrelid),'method',am.amname,
    'properties',to_jsonb(i)-'indexrelid'-'indrelid',
    'reloptions',c.reloptions,'persistence',c.relpersistence,
    'tablespace',t.spcname,
    'opclasses',(SELECT json_agg(json_build_object('position',k.pos,
      'schema',n.nspname,'name',op.opcname,'input_type',format_type(op.opcintype,NULL),
      'family_schema',fn.nspname,'family',f.opfname) ORDER BY k.pos)
      FROM unnest(i.indclass::oid[]) WITH ORDINALITY k(oid,pos)
      JOIN pg_opclass op ON op.oid=k.oid JOIN pg_namespace n ON n.oid=op.opcnamespace
      JOIN pg_opfamily f ON f.oid=op.opcfamily JOIN pg_namespace fn ON fn.oid=f.opfnamespace))
    FROM pg_index i JOIN pg_class c ON c.oid=i.indexrelid
    JOIN pg_am am ON am.oid=c.relam LEFT JOIN pg_tablespace t ON t.oid=c.reltablespace
    WHERE i.indexrelid=to_regclass('public."IDX_workflow_execution_updated_at_retention_time"')
      AND i.indrelid=to_regclass('public.workflow_execution')),
  'columns',(SELECT json_agg(json_build_object('name',a.attname,'number',a.attnum,
    'type',format_type(a.atttypid,a.atttypmod),'type_oid',a.atttypid,
    'collation_oid',a.attcollation,'not_null',a.attnotnull) ORDER BY a.attnum)
    FROM pg_attribute a WHERE a.attrelid=to_regclass('public.workflow_execution')
      AND a.attname IN ('state','updated_at','retention_time','deleted_at') AND NOT a.attisdropped),
  'collations',(SELECT json_agg(json_build_object('oid',c.oid,'schema',n.nspname,
    'name',c.collname,'provider',c.collprovider,'deterministic',c.collisdeterministic,
    'encoding',c.collencoding,'collate',c.collcollate,'ctype',c.collctype,
    'icu_locale',c.colliculocale,'version',c.collversion,
    'actual_version',pg_collation_actual_version(c.oid)) ORDER BY c.oid)
    FROM pg_collation c JOIN pg_namespace n ON n.oid=c.collnamespace
    WHERE c.oid IN (SELECT attcollation FROM pg_attribute
      WHERE attrelid=to_regclass('public.workflow_execution') AND attnum>0)
      OR (n.nspname='pg_catalog' AND c.collname='default')),
  'varchar_text_cast',(SELECT json_build_object('method',castmethod,'context',castcontext,'function',castfunc)
    FROM pg_cast WHERE castsource='varchar'::regtype AND casttarget='text'::regtype),
  'text_equality',(SELECT json_build_object('oid',o.oid,'function_oid',o.oprcode::oid,
    'function',o.oprcode::regproc::text,'strict',p.proisstrict,'volatility',p.provolatile)
    FROM pg_operator o JOIN pg_proc p ON p.oid=o.oprcode
    WHERE o.oprnamespace='pg_catalog'::regnamespace AND o.oprname='='
      AND o.oprleft='text'::regtype AND o.oprright='text'::regtype)
);
COMMIT;
