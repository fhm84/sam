-- The publishers table never had code writing to it: a sheet keeps its publisher as text
-- (sheets.publisher, publisherIpi, arrangementPublisher). Dropped only while empty, so an
-- installation that somehow holds rows keeps them for a manual look.
do
$$
    begin
        if not exists (select 1 from publishers) and not exists (select 1 from publishers_AUD) then
            drop table publishers_AUD;
            drop table publishers;
        end if;
    end
$$;
