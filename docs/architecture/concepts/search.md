# Search Infrastructure (PostgreSQL)

Sheets have a generated `tsvector` column combining title and composer (weight A), subtitle (B) and arranger (C). Three complementary search strategies:

1. **Full-text search** — `tsvector @@ tsquery` with `ts_rank` (weight: 0.70)
2. **Trigram similarity** — `pg_trgm` on title and composer (weight: 0.20 / 0.10). A match needs a similarity of at least 0.35 (`pg_trgm.similarity_threshold`, set on every new connection in `application.properties`)
3. **Phonetic match** — `dmetaphone` on the composer's name (weight: 0.05). The arranger's code is stored and indexed too (`arranger_phonetic`), but no query uses it yet

Denormalized `composer_name`/`arranger_name` columns are kept in sync via database triggers. The sheet list also sorts and filters by
`composer_name`: without a join, so sheets without a composer stay in the list.

Required PostgreSQL extensions: `pg_trgm`, `fuzzystrmatch`. The search setup (extensions, `search_vector`,
phonetic columns, triggers) lives in
`server/src/main/resources/db/migration/V1.0.1__Searching_setup.sql`.

People and members are searched by name in the same spirit (`PersonRepository.nameMatches`): substring,
trigram word similarity, or the same phonetic code (`persons.name_phonetic`, `V1.0.6__PersonSearch.sql`).

Trigram similarity is also reused for entity candidate matching during
[AI classification](classification.md) (threshold 0.3, up to 5 candidates).

## Related

- [Data Model](../data-model.md) — the `sheets` table
- [Search & Discovery feature](../../features/search-discovery.md) — user-facing search behaviour
