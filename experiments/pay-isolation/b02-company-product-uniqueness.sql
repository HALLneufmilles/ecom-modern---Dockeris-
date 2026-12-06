CREATE UNIQUE INDEX IF NOT EXISTS mvdw_company_product_one_active_owner
    ON public.mvdw_company_product (product_id)
    WHERE deleted_at IS NULL;
