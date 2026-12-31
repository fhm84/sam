# User guide

Pages for the people using SAM, one folder per language. The screenshots come from an
end-to-end run that walks the guide through the app; regenerate them after a UI change rather
than taking them by hand.

| Language | Page | Status |
| --- | --- | --- |
| German | [Erste Schritte](de/erste-schritte.md) | first version: musicians' first login, start page, downloading their parts |
| German | [Noten verwalten mit SAM](de/notenwart.md) | first version: the music librarian's work, from a new piece to share links |
| German | [Programme planen mit SAM](de/dirigent.md) | first version: conductors, from coverage to a released programme |
| English | [Getting started](en/getting-started.md) | translation of *Erste Schritte* |
| English | [Managing sheet music with SAM](en/music-librarian.md) | translation of *Noten verwalten mit SAM* |
| English | [Planning programmes with SAM](en/conductor.md) | translation of *Programme planen mit SAM* |

The guide uses placeholders for what only a deployment knows (`<Adresse von SAM>`,
`<Notenwart>`, `<Admin>`; in English `<SAM address>`, `<music librarian>`, `<admin>`); fill them in for the copy you
hand out. Both languages show the same steps: change them together.

## Screenshots: `npm run guide:screenshots`

Three Playwright walks in `ui/src/main/webui/e2e/`, one per page, sign in as the guide's reader,
check each step and write `<lang>/images/*.png`:

| Walk | Signed in as | Screen | Images |
| --- | --- | --- | --- |
| `user-guide.spec.ts` | `musician1` | phone, 390 × 844 | `home.png`, `login-code.png` … |
| `guide-librarian.spec.ts` | `librarian1` | desktop, 1280 × 800 | `librarian-*.png` |
| `guide-conductor.spec.ts` | `conductor1` | desktop, 1280 × 800 | `conductor-*.png` |

```mermaid
flowchart LR
    setup["global setup<br/>admin1 signs in"] --> data["before each walk<br/>fresh example data"]
    data --> walk["the walk"]
    walk --> images["docs/user-guide/de or en/images/*.png"]
    walk --> teardown["global teardown<br/>example data removed"]
```

One walk alone: `npx playwright test guide-librarian`.

It needs the local dev stack, with released-only reading on so `musician1` sees what a member
sees:

```bash
docker compose up -d                                    # Postgres, Pocket ID
SAM_ACCESS_RELEASED_ONLY=true ./mvnw quarkus:dev -pl server
cd ui/src/main/webui && npm start                       # in a second terminal
npm run guide:screenshots                               # in a third
```

- **Example data:** each walk starts from its own copy: the band "Musikverein Musterstadt" with the
  member "Max Muster" (Tenorhorn in B), linked to `musician1`; made-up pieces and composers with a
  one-page PDF per Tenorhorn part; a released setlist "Frühjahrskonzert" and the folder "Neue Stücke zum
  Anspielen"; voices for the band, a few pieces with gaps in their coverage, and the conductor
  "Clara Takt" with the login `conductor1`, which exists in Pocket ID only during the run. It needs
  nothing from the dev database (it adds the five instruments if missing, and leaves them) and
  removes the data again afterwards, the uploaded files too; `GUIDE_KEEP_DATA=1` keeps it for a look
  around. Everything is found by name, so a run also clears what an aborted one left behind.
- **Take them on an empty database:** the list of pieces and the coverage show the whole archive, so
  with real data in the dev database its titles end up in the pictures. Point the server at a new
  one (`createdb`, then `-Dquarkus.datasource.jdbc.url=…`); Flyway fills in the schema.
- **Logins:** one-time links from the dev Pocket ID (its static API key), as
  `docker compose run --rm pocket-id-seed login-link` makes them.
- **What it checks**, beyond taking pictures: the member view (released-only, no export of
  every part), both downloads of one's own parts (ZIP and one PDF), the preview of a part, "only my
  parts" on from the start, parts in order on "Meine Stimmen"; for the librarian the inbox and the coverage
  on the start page, the parts suggested for a new piece
  and for scans by file name, releasing, a limited link and that it is revoked, a substitute's seat;
  for the conductor what is missing from their menu, the coverage, the running order, and that they
  may release and withdraw. No walk calls the AI, so its steps are described without a picture.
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
