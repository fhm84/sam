-- A sheet's fingerprint was only computed when the sheet was created. After an edit, or after its
-- composer or arranger was renamed or merged, it still stood for the old data: the old title was
-- refused as a duplicate, a real duplicate accepted. It now follows every change; this brings the
-- existing sheets up to date.

-- Off while the rows change one by one
alter table sheets
    drop constraint UKfcbv63f6xe2tib2tl6xty2qv9;

-- As TextNormalizer.normalize
create function pg_temp.normalized(value text) returns text
    language sql immutable as
$$
select btrim(regexp_replace(
        regexp_replace(
                lower(normalize(coalesce(value, ''), NFKD) collate "C"),
                '[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe00-\ufe0f\ufe20-\ufe2f]', '', 'g'),
        '[^a-z0-9]+', ' ', 'g'))
$$;

-- As TextNormalizer.normalizeMusician
create function pg_temp.normalized_name(value text) returns text
    language sql immutable as
$$
select case
           when btrim(coalesce(value, ''), E' \t\n\r\f\x0b') = '' then 'unknown'
           else pg_temp.normalized(value)
           end
$$;

-- As FingerprintService.sheetFingerprint, version 1
update sheets
set fingerprint         = current.hash,
    fingerprint_version = 1
from (select s.id,
             encode(sha256(convert_to(concat_ws('|', 'v1',
                                                pg_temp.normalized(s.title),
                                                pg_temp.normalized_name(s.publisher),
                                                pg_temp.normalized_name(composer.name),
                                                pg_temp.normalized_name(arranger.name)), 'UTF8')), 'hex') as hash
      from sheets s
               left join persons composer on composer.id = s.composer_id
               left join persons arranger on arranger.id = s.arranger_id) current
where current.id = sheets.id
  and current.hash <> sheets.fingerprint;

drop function pg_temp.normalized_name(text);
drop function pg_temp.normalized(text);

-- Says which pieces are there twice; the constraint would only name a fingerprint
do
$$
    declare
        duplicates text;
    begin
        select string_agg(format('"%s" (%s)', title, ids), ', ' order by title)
        into duplicates
        from (select min(title) as title, string_agg(id::text, ', ' order by created, id) as ids
              from sheets
              group by fingerprint
              having count(*) > 1) same;
        if duplicates is not null then
            raise exception 'The archive has pieces twice (same title, publisher, composer and arranger): %', duplicates
                using hint = 'Nothing was changed. Start the previous version, delete or change one of each, then update again.';
        end if;
    end
$$;

alter table sheets
    add constraint UKfcbv63f6xe2tib2tl6xty2qv9 unique (fingerprint);
