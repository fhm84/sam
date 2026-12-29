# Contributing to SAM

Thanks for your interest in SAM! Bug reports, ideas and pull requests are welcome.

- **Bugs and ideas:** open an [issue](https://github.com/fhm84/sam/issues). Planned work is in
  the [roadmap](docs/roadmap.md); have a look there first.
- **Your sheet music app:** each export format for "Download my parts" is one class, and testing
  one on a tablet helps too. See
  [Add your sheet music app](docs/architecture/concepts/sheet-music-app-formats.md).
- **Security vulnerabilities:** never as a public issue — see [SECURITY.md](SECURITY.md).

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

The [Quick Start](README.md#quick-start) in the README lists the prerequisites and the commands
to build SAM, start PostgreSQL and the dev login provider, and run the server and the UI.

Enable the commit-message check once per clone:

```bash
git config core.hooksPath .githooks
```

## Pull requests

- Branch off `main`, keep a pull request to one topic, and reference its issue (`Closes #123`).
- Pull requests are merged by rebase, so the history stays linear: every commit should build
  and have a meaningful message.
- These CI checks must pass: formatting and unit tests (incl. the ArchUnit architecture rules),
  UI lint, tests and production build, and the commit-message lint. CodeQL, PMD and zizmor must
  not report new errors. Details: [Quality & Security Checks](docs/architecture/concepts/quality-checks.md).

### Before you push

**Java** — format, then run the tests:

```bash
./mvnw spotless:apply
./mvnw test
```

Add unit tests for new or changed business logic and `@QuarkusTest` tests for new endpoints.
A new endpoint that reads sheets or collections follows the read path in
[Access Control](docs/architecture/concepts/access-control.md). Every entity or column change
needs a Flyway migration in `server/src/main/resources/db/migration/`.

**Angular** (in `ui/src/main/webui`):

```bash
npx tsc --noEmit
npm run lint
npm test
```

New UI texts go into both `public/i18n/de.json` and `en.json` and use the words of the
[glossary](docs/glossary.md). Check a UI change in the browser, not only in the code.

### Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/): `<type>(<scope>): <subject>`.

- **Types:** `build`, `chore`, `ci`, `docs`, `feat`, `fix`, `perf`, `refactor`, `revert`, `style`, `test`
- **Scope:** optional, usually a module (`ui`, `api`, `server`, `cli`, `storage`, `migration`) or area (`docs`, `arch`); comma-separated for multiple (`test(server,api): ...`)
- Examples: `fix(ui): pin transitive deps to patch Dependabot security alerts`, `test(server,api): add plain JUnit tests for pure business logic`

The Git hook and the `commit-lint` CI job (`.github/workflows/ci.yml`) both call the shared
`scripts/check-commit-msg.sh`.

## Documentation

Update the docs together with the code. The [documentation map](docs/README.md) shows where
things live: one page per feature in `docs/features/`, architecture in `docs/architecture/`,
design decisions as short ADRs in `docs/architecture/decisions/`. Pages link to each other with
plain relative Markdown links, and diagrams are inline Mermaid blocks
([ADR-0014](docs/architecture/decisions/adr-0014-mermaid-diagrams.md)).

## Licensing of contributions

By submitting a contribution, you agree that it is licensed under the
[EUPL-1.2](LICENSE), the same licence as the rest of SAM.
