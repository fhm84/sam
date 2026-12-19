## What and why

<!-- What does this change, and why? Reference the issue it resolves. -->

Closes #

## Checklist

<!-- See CONTRIBUTING.md. Tick what applies, delete what doesn't. -->

- [ ] One topic; every commit builds and follows Conventional Commits
- [ ] Tests added or updated, and run (`./mvnw test`; in `ui/src/main/webui`: `npm test`)
- [ ] Java formatted (`./mvnw spotless:apply`); UI type-checks and lints (`npx tsc --noEmit`, `npm run lint`)
- [ ] Entity or column change: Flyway migration added
- [ ] New UI texts in both `de.json` and `en.json`, using the glossary's words; checked in the browser
- [ ] Docs updated (`docs/features/`, `docs/architecture/`, roadmap)
