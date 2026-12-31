# First Steps in an Empty Archive

A new SAM starts empty, even without instruments. This order avoids going back and forth, because
each step needs the one before. The server is running and you can sign in
([go-live check](architecture/production-setup.md#4-go-live-check)).

| # | Step | Where | Good to know |
|---|---|---|---|
| 1 | **Backups on**, and one restore tried | [Production Setup](architecture/production-setup.md#5-backups-a-second-machine-pulls-from-the-server) | Before there is anything to lose |
| 2 | **Instruments** | *Admin → Instruments* | Everything else refers to them. The ID can't be changed later. Give them the abbreviations on your scans as aliases: file names and the AI are matched by them ([Instruments](features/instruments.md)) |
| 3 | **Ensembles and their voices** | *Admin → Ensembles* | For each voice, the instruments that can play it and how many parts it needs ([Ensembles](features/ensembles-coverage.md)) |
| 4 | **Members**, and their seats | *Members*, then the ensemble | The seat decides which parts are "my parts" and what is released to someone ([Members](features/members.md)) |
| 5 | **A few pieces**, complete with parts and scans | *Sheets*, *Uploads* | Try the whole way with three or four before entering hundreds, step by step in the [librarian's guide](user-guide/en/music-librarian.md) |
| 6 | **Collections**: the repertoire, the next concert | *Collections* | Release each to its ensemble; until then members don't see it with released-only reading ([Releasing](features/collections.md#releasing)) |
| 7 | **Released-only reading on** | `SAM_ACCESS_RELEASED_ONLY=true` in `.env`, `up -d` | Without it, every login reads the whole archive. *Admin → Configuration* shows whether it is on |
| 8 | **Privacy policy** | [Privacy](privacy.md) | Before the first member signs in |
| 9 | **Try it as a musician** | A login without a role, linked to a member | Do the right parts show up on the start page, and nothing else? |
| 10 | **Invite the members** | Login codes by the login provider, with the [guide](user-guide/README.md) for their role | Link each login to its member, or "my parts" stays empty |

**Many pieces at once:** the [CLI](../cli/README.md) imports instruments, ensembles, members and sheets
from JSON files, instruments first. It can be repeated: it adds what is missing and deletes nothing.

## Related

- [Production Setup](architecture/production-setup.md) — the server
- [Troubleshooting](troubleshooting.md) — when something doesn't work, for example a member who sees no music
- [Glossary](glossary.md) — the terms, in German and English
