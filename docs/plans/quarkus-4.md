# Plan: Quarkus 4 Migration

Roadmap: [Quarkus 4 migration](../roadmap.md#quarkus-4-migration--planned)
· Issue: [#434](https://github.com/fhm84/sam/issues/434)
· Stack: [tech stack](../architecture/tech-stack.md)

**Why:** Quarkus 3.40 is the last 3.x feature release. It is an LTS with bug and CVE fixes
until the end of September 2027, so there is no rush, but everything after that is 4.x.
Three majors have to move together: the Quarkus platform (Dependabot #338), Quinoa 4
(#385, "Target Quarkus 4.0 (Vert.x 5, Java 21)") and quarkus-langchain4j 2 (#383, ported
to Quarkus 4; on 3.40 its build step fails with a missing
`io/quarkus/devjsonrpc/spi/JsonRPCProvidersBuildItem`). Each Dependabot PR failed or was
unusable on its own, so they were closed and the majors are ignored in
`.github/dependabot.yml`. This plan does the upgrade as one reviewed change.

**When:** after go-live. Target the **4.2 LTS** (due end of March 2027); stay on the
3.40 LTS line until then and keep it patched (3.40.2 carries CVE fixes). Move earlier
only if 3.40 stops covering something we need.

Sources: [migration guide 4.0](https://github.com/quarkusio/quarkus/wiki/Migration-Guide-4.0),
[4.0 announcement](https://quarkus.io/blog/quarkus-4-0-released/),
[release cadence](https://quarkus.io/blog/quarkus-4-release-cadence/),
[quarkus-langchain4j releases](https://github.com/quarkiverse/quarkus-langchain4j/releases),
[Quinoa releases](https://github.com/quarkiverse/quarkus-quinoa/releases).

## Findings from a trial migration (2026-12-14)

A throwaway run on `main` with Quarkus 4.0.2, Quinoa 4.0.1 and quarkus-langchain4j 2.0.0:

1. **`quarkus update` does very little for us.** `quarkus-maven-plugin:4.0.2:update
   -Dstream=4.0` changed three lines: the platform version, one Jackson 3 import
   (`com.fasterxml.jackson.core.type.TypeReference` → `tools.jackson.core.type.TypeReference`
   in `CoverageSnapshotService`) and the test property
   `%test.quarkus.hibernate-orm.database.generation` → `schema-management.strategy`, which
   duplicated a line already there. It needs `-pl server` / `-pl cli` (with `-N` it finds
   no extensions; on the whole reactor it fails on `ui`, which has no platform BOM), asks
   for confirmation on stdin, and its OpenRewrite run for `cli` failed because the server
   tests didn't compile yet. Doing the changes by hand is simpler.
2. **The only compile break is `SmallRyeConfig#getRawValue`**, removed in SmallRye
   Config 4. All 35 calls are in tests (`OidcProviderConfigSourceFactoryTest` in `server`
   and `cli`, `ClientSecretCheckTest`). The replacement is
   `config.getConfigValue(name).getValue()`: the old method expanded `${…}` expressions,
   while `ConfigValue#getRawValue()` does not (three assertions failed with it). Main code
   compiles unchanged, including `OidcProviderConfigSourceFactory` (`ConfigSourceFactory`, `ConfigSourceContext`) and `ClientCredentialsTenantResolver`
   (`io.vertx.core.json`, `RoutingContext`).
3. **The platform now manages quarkus-langchain4j.** Platform 4.0.2 imports
   `quarkus-langchain4j-bom` 2.0.0 (3.40.1.2 had 1.13.4, so our own 1.15.1 pin was ahead
   of it), and it includes the OpenAI, Ollama and Vertex AI Gemini extensions.
4. **The test suites pass with one exception.** Server 1095 of 1097 (2 skipped as on
   `main`), `cli` 37/37, `migration` 35/35, including `FlywaySchemaValidationTest`,
   the `@QuarkusTest`s on Hibernate ORM 8 and the ArchUnit rules. The exception is
   `KeycloakUserDirectoryTest`: mocking `org.keycloak.admin.client.Keycloak` now fails
   with "Multiple interface `ResteasyClientProvider` implementations found", because
   the extension's placeholder and the new `keycloak-admin-client-jackson3`
   (`ResteasyClientClassicProvider3`) both register one. Whether the running app (Keycloak
   provider only) is affected too is not yet known. Not tried: the ITs, the Angular build
   through Quinoa, dev mode, the image.
5. **Little else in our code is on the breaking-change list.** No `ObjectMapperCustomizer`,
   `OidcTenantConfig` setters, `OidcClientRequestFilter`, `org.hibernate.jpa.QueryHints`,
   `@GenericGenerator`, `@ConsumeEvent`, `SseEventSink` or `PrometheusMeterRegistry`;
   REST uses JSON-B, so the Jackson 3 default changes don't touch the API. None of the
   removed config keys are set except the one in finding 1. The dashboards under
   `monitoring/` already use `http_server_requests_seconds_*`; `jvm_info_total` (renamed)
   isn't used. PostgreSQL 18 is above the new minimum (16).

## Decisions

- One pull request for the whole set; the Dependabot ignore rules for Quarkus,
  Quinoa and quarkus-langchain4j majors stay (they will be needed again for Quarkus 5).
- Import `io.quarkus.platform:quarkus-langchain4j-bom` next to `quarkus-bom` and drop the
  `quarkus-langchain4j.version` property, so LangChain4j moves with the platform in a
  tested combination and Dependabot's `maven-minor-patch` group carries both.
- Don't run `quarkus update` as the migration (finding 1); use the migration guide's
  checklist instead.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | Versions: platform 4.2.x, `quarkus-langchain4j-bom` import (drop the own version property), Quinoa 4.x. | pending |
| 2 | Compile fixes: `getRawValue` → `getConfigValue(name).getValue()` in tests (finding 2), the Jackson 3 import, the test property (without the duplicate). Re-run the migration guide checklist against the then-current 4.2 guide. | pending |
| 3 | Config: check `application.properties` (server, ui, cli) and `oidc/*.properties` for SmallRye Config 4 expression escaping (`\${…}` is now literal; commas in expression-bearing list values) and for keys removed after 4.0. | pending |
| 4 | Persistence: Hibernate ORM 8 runs the suite (stricter query result types, `EntityNotFoundException` from entity handlers, flush order); `FlywaySchemaValidationTest` must pass, especially the audit tables (the guide asks for extra columns on audited `@OneToMany(mappedBy)`, e.g. `MemberEntity`). Any needed column gets a Flyway migration with a backfill. | pending |
| 5 | REST: `@Consumes`/`@Produces` are now enforced on sub-resources (415/406), and `;` is no longer a query delimiter. Check the sub-resources (`SheetsResource.instrumentations` and others) through the ITs and the UI. | pending |
| 6 | Login: the `cli` M2M flow (`ClientCredentialsTenantResolver`, `sam-cli`) and the UI login against Pocket ID and Keycloak on the dev stack. With Keycloak, check the librarian's user search (`KeycloakUserDirectory`) for the duplicate-provider error (finding 4), then fix `KeycloakUserDirectoryTest` (mock our own seam instead of `Keycloak`, or pick the provider explicitly). | pending |
| 7 | Quinoa 4: `quarkus:dev` with the Angular dev server (proxy, live reload WebSocket), `./mvnw package`, SPA routing and deep links, and the ignored-path matching change (decoded paths, Quinoa #1183). | pending |
| 8 | LangChain4j 2: classification of a text PDF and a scanned PDF (vision) with OpenAI, plus Ollama; enrichment; `LlmMetricsListener` still counts tokens. `@RegisterAiService` classes are injectable CDI beans now: see whether the test fakes can get simpler. | pending |
| 9 | Metrics: diff `/q/metrics` names before and after (Prometheus client 1.x) and check the Grafana dashboards in `monitoring/`. | pending |
| 10 | Image: build the Jib image (the default base moves to UBI 10), start the production stack in a scratch compose project, run `scripts/backup/test.sh`. | pending |
| 11 | Verify: `./mvnw test`, `./mvnw verify -pl server -am -DskipITs=false`, UI build and tests, CI green including PMD and CodeQL. | pending |
| 12 | Docs: Quarkus and LangChain4j rows in `docs/architecture/tech-stack.md`; `CLAUDE.md` and module READMEs if a command changed. | pending |

## Key files

- `pom.xml` (`quarkus.platform.version`, BOM imports), `server/pom.xml` (LangChain4j), `ui/pom.xml` (Quinoa)
- `server/src/main/resources/application.properties`, `server/src/test/resources/application.properties`, `ui/src/main/resources/application.properties`, `oidc/*.properties` in `server` and `cli`
- `server/.../security/OidcProviderConfigSourceFactory.java`, `ClientCredentialsTenantResolver.java`, `cli/.../OidcProviderConfigSourceFactory.java` and their tests
- `server/.../business/ensembles/controller/CoverageSnapshotService.java` (Jackson)
- `server/.../classification/`, `server/.../metrics/LlmMetricsListener.java`
- `monitoring/` (dashboards), `.github/dependabot.yml`
