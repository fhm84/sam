# Storage & Deduplication

## Document Storage

Each document's file lives at a **random path**, `<uuid[0:2]>/<uuid[2:4]>/<uuid>`, written once and never moved: the path says nothing about the content, and an encrypting store can bind the ciphertext to it ([ADR-0011](../decisions/adr-0011-stored-document-encryption.md)). Rows from before this change keep their content-addressed paths (`ab/cd/ef/<sha256>.<ext>`); both kinds are read the same way.

**Deduplication stays on the content:** `DocumentStore.upload` streams the file through the virus scanner and a SHA-256 digest straight to its new path, detects the MIME type by reading it back through the wrapper, and runs the upload policies (`UploadContext`: file name, size, MIME type). If a document with the same `sha256` exists, the new copy is deleted and the existing document is returned; its reference count is raised by whoever attaches it. The `attachments` table links documents to sheets/instrumentations with typed metadata.

```mermaid
sequenceDiagram
    participant C as Caller (upload endpoint)
    participant DS as DocumentStore
    participant VS as VirusScanner
    participant FS as FileSystemWrapper (local / S3)
    participant T as Tika
    participant P as UploadPolicy (each)
    participant R as DocumentRepository

    C->>DS: save(filename, stream)
    DS->>VS: scan(stream)
    VS-->>DS: scanned stream
    DS->>FS: openForWrite(new random path)
    Note over DS,FS: bytes pass through a SHA-256 digest and a byte counter
    DS->>FS: openForRead(path)
    DS->>T: detect MIME type (content, file name)
    DS->>P: verify(file name, size, MIME type)
    Note over DS,P: a refused upload throws, and the file is deleted
    DS->>R: findBySha256(hash)
    alt same content already stored
        R-->>DS: existing document
        DS->>FS: delete the new copy
        DS-->>C: existing document
    else new content
        DS->>R: persist(document)
        Note over DS,FS: the file is deleted again if the transaction rolls back
        DS-->>C: new document
    end
```

The virus scanner is only a hook so far: the one implementation, `NoOpVirusScanner`, lets every file through. A real scan is planned ([virus scan](../../plans/virus-scan.md)).

**Files follow the transaction** (`StoredFileCleanup`, a JTA synchronisation): a deleted document's file is removed only after the commit, so a rollback keeps row and file; a new file whose row rolls back is removed too. A delete that fails at that point is logged and leaves an orphan.

**Integrity check:** `POST /api/admin/storage/integrity-check` (admin; the *Storage integrity* card on the Configuration page) re-hashes every document's file and compares hash and size with the database, and lists files no document points to and upload staging files of older versions (`.upload-tmp/…`, or `<name>.tmp` in the root from before the temp-file fix). It only reports. Run it while nobody uploads (an upload in flight shows as an orphan), once after updating to find files the old temp-file bug damaged, and before and after the encryption migration.

Application code reaches file content only through the `FileSystemWrapper` streams (`openForWrite`, `openForRead`, `list`, …); the interface has no way to get a local `Path`, and `ArchitectureTest` keeps code off the local wrapper's `resolve`. So upload, download and the check behave the same on local disk and S3.

The storage layer uses an SPI (`FileSystemProvider` / `FileSystemWrapper`) so backends can be swapped between local filesystem and S3 without changing business logic. Both providers ship in the server image; `FileSystemWrapperResolver` picks the one matching the `sam.filesystem.base.path` scheme (bare path → local, `s3://bucket/prefix` → S3). The S3 client is created lazily only when an `s3://` path is configured, using the AWS default chain (`AWS_REGION`, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3` for S3-compatible stores like MinIO).

## Fingerprinting & Deduplication (sheets)

Each sheet music entry has a deterministic fingerprint computed from its title, publisher, composer and arranger. It follows every change: `SheetMusicEntity.refreshFingerprint` is called when a sheet is edited and when a credited person is renamed or merged.

Whatever would give the archive the same sheet twice is refused with a 409 that names the piece: a new sheet, an edit, and renaming or merging a person when two of their sheets become equal by it (one of them has to be deleted or changed first). A unique constraint on the column backs this up.

`V1.1.21` recomputed all fingerprints once. If the archive has duplicates by then, it stops with their titles and IDs and changes nothing.

Key classes: `FingerprintService` / `FingerprintFactory`.

## Related

- [ADR-0011](../decisions/adr-0011-stored-document-encryption.md) — opt-in encryption of stored documents (planned: [encryption](../../plans/storage-encryption.md))
- [Building Blocks](../building-blocks.md) — the `storage-sdk` / `storage-local` / `storage-s3` modules
- [Data Model](../data-model.md) — `documents` and `attachments` entities
- [Documents & Attachments feature](../../features/documents.md)
