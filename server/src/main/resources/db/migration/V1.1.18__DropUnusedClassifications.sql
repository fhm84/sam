-- The classifications table never had code writing to it: an AI classification is computed on
-- request and applied at once (DocumentClassificationService), nothing is queued. Dropped only
-- while empty, so an installation that somehow holds rows keeps them for a manual look.
do
$$
    begin
        if not exists (select 1 from classifications) and not exists (select 1 from classifications_AUD) then
            drop table classifications_AUD;
            drop table classifications;
        end if;
    end
$$;
