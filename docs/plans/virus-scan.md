# Plan: Virus Scan of Uploaded Documents

Roadmap: [Virus scan of uploaded documents](../roadmap.md#virus-scan-of-uploaded-documents--in-progress)
· Tracking issue: [#475](https://github.com/fhm84/sam/issues/475) (milestone [Everyday use](https://github.com/fhm84/sam/milestone/2))
· Feature: [Documents & attachments](../features/documents.md)

**Why:** only librarians, admins and conductors upload, so the risk isn't an attacker from
outside. It is an infected file from somewhere else (a publisher's mail, a download) that SAM then
hands to musicians from the band's own address, as a download or through a share link. Uploads
are already checked against an allow-list of the *detected* file type, and every response carries
`X-Content-Type-Options: nosniff`.
A signature scanner finds known malware, including many harmful PDFs and Office files; it doesn't
find a new, targeted attack.

## Decisions

Recorded in [ADR-0024](../architecture/decisions/adr-0024-virus-scan.md).

- **ClamAV**, as its own container next to `sam-server`, reached only over an internal network
  (`clamd`'s `INSTREAM` command over TCP). Its signatures update themselves (`freshclam` in the
  official image). It needs about 1.1 GB of memory; new signatures replace the old ones in place, so
  uploads wait about 10 seconds a day instead of ClamAV needing twice the memory.
- **Opt-in:** without `sam.antivirus.enabled` the no-op scanner stays, so development, tests and
  small installations work as before.
- **Fail closed:** once enabled, an upload that couldn't be scanned (ClamAV down, a timeout, a file
  over ClamAV's size limit) is refused. Reading and downloading keep working.
- **Scan the stored file, not the upload stream:** ClamAV needs the whole file before it answers,
  so the scan runs right after the file is written, like the MIME-type detection: read back
  through the storage wrapper (so it works with S3 and encrypted storage, ADR-0011), and before
  the upload policies and the deduplication. A refused file is deleted; nothing reaches the
  `documents` table.
- **Stored files are scanned once** when the scan is switched on; infected ones are reported, not
  deleted: an admin decides.

## Tasks

| # | Task | Status |
|---|------|--------|
| 1 | **ClamAV in the production stack:** a `clamav` service in `docker-compose.prod.yml` behind a profile, pinned image (Dependabot bumps it), signatures on a volume, an internal network shared only with `sam-server`, memory limit, health check; `sam-server` gets the switch and address from `.env`. ClamAV's `StreamMaxLength` at least the upload size limit. | [#476](https://github.com/fhm84/sam/issues/476) |
| 2 | **Scan on upload, fail closed:** `VirusScanner` becomes a check of the stored file in `DocumentStore.upload`; a ClamAV implementation, active with `sam.antivirus.enabled` (host, port, timeout). Infected → 422 with the signature name; not scanned → 503 "try again later". Choose between the Quarkiverse `quarkus-antivirus` extension and a small `INSTREAM` client of our own (Quarkus 4 support, dependencies). Tests against a fake `clamd` (the protocol, both refusals, a timeout) and once by hand with the EICAR test file against the real container. | [#477](https://github.com/fhm84/sam/issues/477) |
| 3 | **Messages, event log, metrics, health:** clear UI texts for both refusals wherever files are uploaded (Uploads, a piece and its parts, collection items); an event log entry for a refused upload (who, file name, signature); a counter of scans by result; ClamAV's state in the health report and on the Configuration page, without taking `sam-server` out of readiness (reading must go on while ClamAV is down). | [#478](https://github.com/fhm84/sam/issues/478) |
| 4 | **Scan the stored files:** an admin endpoint and a button on the Configuration page, like the integrity check: reads every document through the storage wrapper, not in one transaction, and lists infected ones with the pieces and parts they are linked to. Run once when the scan is switched on. | [#479](https://github.com/fhm84/sam/issues/479) |
| 5 | **Docs and ADR:** an ADR (ClamAV, opt-in, fail closed, scan after the write, no automatic deletion); [security](../architecture/concepts/security.md) and [storage](../architecture/concepts/storage-and-deduplication.md) concepts (its sequence diagram shows the scanner on the stream today), [documents](../features/documents.md), [API surface](../features/api-surface.md), [production setup](../architecture/production-setup.md) (memory, the profile, what to do with a finding). | [#480](https://github.com/fhm84/sam/issues/480) |

Task 2 needs task 1's container only for the manual EICAR check; tasks 3 and 4 build on task 2.

## Open questions

1. Should the stored files be scanned again regularly, for example weekly, since new signatures
   find malware in old files? ([#481](https://github.com/fhm84/sam/issues/481))
2. Password-protected PDFs: ClamAV can't look inside one that needs a password to open. Accept
   them (today's default) or refuse them (`AlertEncrypted`)? Publisher PDFs with only a
   permissions password can be read and aren't affected. ([#482](https://github.com/fhm84/sam/issues/482))

## Related

- [Storage encryption](storage-encryption.md): the scan reads files through the same wrapper.
- [Watermarking](../roadmap.md#watermarking-on-shared--downloaded-documents--idea): another
  measure for shared files, against licence leaks rather than malware.
- Not in this plan: stripping JavaScript, launch actions and embedded files from PDFs before they
  are stored. It catches PDF tricks a signature scanner misses, but changes the stored file and its
  hash; a roadmap idea of its own if wanted.
