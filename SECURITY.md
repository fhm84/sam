# Security Policy

## Reporting a vulnerability

Please **do not open a public issue** for a security vulnerability. Report it
privately through GitHub instead:
[Report a vulnerability](https://github.com/fhm84/sam/security/advisories/new)
(Security tab → *Report a vulnerability*).

Helpful details:

- the affected part (server, UI, CLI, Docker images, deployment scripts) and version or commit;
- steps to reproduce, or a proof of concept;
- what an attacker could gain — for example reading sheets, documents or member data
  they should not see, or acting with another role.

SAM is maintained in spare time, so there is no fixed response time. The report
is acknowledged as soon as possible, and you are kept informed while it is fixed.
Once a fix is released, the vulnerability is published as a GitHub security
advisory, crediting you unless you prefer otherwise.

## Supported versions

SAM has no versioned releases yet. Fixes go into `main` and the images built
from it (`ghcr.io/fhm84/sam`, `ghcr.io/fhm84/sam-ui`); update to the latest
images to get them.

## Scope

In scope: the code and configuration in this repository, including the Docker
images and the production compose file.

Out of scope:

- a particular SAM instance — contact its operator;
- vulnerabilities in third-party software (Quarkus, Angular, PostgreSQL, Pocket ID,
  Keycloak, …) — report them upstream; if SAM uses an affected version, a regular
  issue or pull request is fine once the vulnerability is public;
- the content stored in an instance — see
  [Copyright and Operator Responsibilities](docs/operator-responsibilities.md).
