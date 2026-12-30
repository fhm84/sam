# Technology Stack

Exact versions live in the poms and `ui/src/main/webui/package.json` — those are
authoritative; the table below only pins the major lines.

| Concern | Technology | Version |
|---------|-----------|---------|
| Runtime | Quarkus | 3.40.x |
| Language | Java | 25 |
| ORM | Hibernate ORM + Panache | (via Quarkus BOM) |
| Audit | Hibernate Envers | (via Quarkus BOM) |
| Database | PostgreSQL | 18 (pg_trgm, fuzzystrmatch) |
| Migrations | Flyway | (via Quarkus BOM) |
| REST | JAX-RS (RESTEasy) | (via Quarkus BOM) |
| Serialization | JSON-B | (via Quarkus BOM) |
| AI | Quarkus LangChain4j | 1.15.x |
| AI providers | OpenAI (built in); Ollama or Vertex AI Gemini after enabling their extension in `server/pom.xml` and rebuilding ([README](../../README.md#llm-providers)) | (LangChain4j extensions) |
| Frontend | Angular (+ CDK) | 22.x |
| Frontend UI | Optimus UI (`@openng/optimus-ui`, Aura preset) | 2.x |
| Frontend language / styling | TypeScript, Tailwind CSS | 6.0 / 3.x |
| Frontend tooling | Node.js (CI, Docker) | 26 |
| Frontend login | angular-auth-oidc-client | 22.x |
| Auth | Pocket ID (OIDC, default) / Keycloak (OIDC, alternative) | 3.x / 26.x |
| Documents | PDFBox (text extraction, merged PDFs), Qute + Flying Saucer (programme PDF, contents page of merged parts), Apache POI (GEMA xlsx), Tika (content type of stored files, download file extensions) | (see server pom) |
| Scheduling | Quarkus Scheduler | (via Quarkus BOM) |
| Metrics / health | Micrometer (Prometheus registry), SmallRye Health; optional Prometheus + Grafana stack | (via Quarkus BOM; images in the compose files) |
| CLI | PicoCLI (Quarkus ext.) | (via Quarkus BOM) |
| Code Gen | Lombok, MapStruct | (see parent pom) |
| TS Gen | typescript-generator-maven-plugin | (in ui module, `-Pgenerate-ts`) |
| Formatting | Palantir Java Format (Spotless) | (see parent pom) |
| Tests (backend) | JUnit (`@QuarkusTest`), ArchUnit, JaCoCo | (see parent pom) |
| Tests / lint (frontend) | Vitest, Playwright, ESLint | (see `package.json`) |
| Dependency scan | OWASP Dependency-Check | (see parent pom) |
| Container (backend) | Jib | (via Quarkus ext.) |
| Container (frontend / edge) | Caddy + multi-stage Dockerfile | caddy 2 |

## Supported browsers

Current versions of Chrome, Edge, Firefox and Safari, on phones too. The repository sets no browser
list of its own, so Angular's applies: browsers whose features have been widely available for about two
and a half years. With the current Angular that is Chrome, Edge and Firefox from version 119 and
Safari / iOS from 17; an Angular update moves it on. Older ones may work but nobody checks. The
login with Pocket ID also needs a browser and device with passkeys.

## Related

- [Building Blocks](building-blocks.md) — which module uses what
- [Deployment](deployment.md) — how the images are built
