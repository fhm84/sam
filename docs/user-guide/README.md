# User guide

Pages for the people using SAM, one folder per language. The screenshots come from an
end-to-end run that walks the guide through the app; regenerate them after a UI change rather
than taking them by hand.

| Language | Page | Status |
| --- | --- | --- |
| German | [Erste Schritte](de/erste-schritte.md) | first version: musicians' first login, start page, downloading their parts |
| English | [Getting started](en/getting-started.md) | translation of the German page, screenshots with the app in English |

The guide uses placeholders for what only a deployment knows (`<Adresse von SAM>`,
`<Notenwart>`; in English `<SAM address>`, `<music librarian>`); fill them in for the copy you
hand out. Both languages show the same steps: change them together.

## Screenshots: `npm run guide:screenshots`

`ui/src/main/webui/e2e/user-guide.spec.ts` (Playwright) signs in as the dev user `musician1`
on a phone-sized screen, checks each step of the guide and writes `<lang>/images/*.png`:

```mermaid
flowchart LR
    setup["global setup<br/>admin1: example data"] --> walk["user-guide.spec.ts<br/>musician1, 390 × 844"]
    walk --> images["docs/user-guide/de or en/images/*.png"]
    walk --> teardown["global teardown<br/>example data removed"]
```

It needs the local dev stack, with released-only reading on so `musician1` sees what a member
sees:

```bash
docker compose up -d                                    # Postgres, Pocket ID
SAM_ACCESS_RELEASED_ONLY=true ./mvnw quarkus:dev -pl server
cd ui/src/main/webui && npm start                       # in a second terminal
npm run guide:screenshots                               # in a third
```

- **Example data:** the run creates the band "Musikverein Musterstadt" with the member "Max
  Muster" (Tenorhorn in B), linked to `musician1`; made-up pieces and composers with a one-page
  PDF per Tenorhorn part; a released setlist "Frühjahrskonzert" and the folder "Neue Stücke zum
  Anspielen". It needs nothing from the dev database (it adds the two instruments if missing) and
  removes the data again afterwards; `GUIDE_KEEP_DATA=1` keeps it for a look around. Everything is
  found by name, so a run also clears what an aborted one left behind.
- **Logins:** one-time links from the dev Pocket ID (its static API key), as
  `docker compose run --rm pocket-id-seed login-link` makes them.
- **What it checks**, beyond taking pictures: the member view (released-only, no export of
  every part), both downloads of one's own parts (ZIP and one PDF), the preview of a part, "only my parts" on from the
  start, parts in order on "Meine Stimmen".
- **Options:** `GUIDE_LANG=en` writes `en/images/` with the app in English (the English guide);
  `PLAYWRIGHT_CHANNEL` picks the browser (default: the installed Chrome; `chromium` after
  `npx playwright install chromium`); `SAM_APP_URL`, `SAM_API_URL`, `POCKET_ID_URL` for other ports.
- **Not in CI:** it needs the whole stack. Run it by hand after changing a screen the guide shows,
  and commit the images when they changed visibly. Results and traces of a failed run are in
  `ui/target/e2e-results/` (`npx playwright show-trace <trace.zip>`).

The Pocket ID pages (code page, "stay signed in?", passkey setup, sign-in) show Pocket ID's
default look; a deployment with its own branding looks different there. Pocket ID saves a user's
language at sign-in, so the run first resets `musician1`'s: otherwise a German run would leave
the English pages half German.
