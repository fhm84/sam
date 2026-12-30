# AI-Powered Sheet Classification

LangChain4j with `@RegisterAiService` provides AI-based classification of uploaded sheet music. The workflow is a two-step process. Key classes: `server/src/main/java/de/halbmann/sam/classification/`.

## Step 1 — Classify (`POST /documents/{id}/classify`)

1. **Text extraction (PDFBox)** — For native PDFs, the text of page 1 is extracted first (fast, free). If fewer than 50 printable characters are found, the document is treated as scanned/image-only.
2. **Vision fallback** — Scanned PDFs and images are converted to a grayscale PNG and sent to an LLM using the vision API (OpenAI; Ollama or Vertex AI Gemini after enabling their extension, see the [README](../../../README.md#llm-providers)). Only page 1 is used, uploaded images are downscaled to at most 1024 px wide, and only the **top 20 % and bottom 15 %** (where title, composer, arranger and publisher usually sit) are kept — the full page never leaves the server. Images ImageIO cannot decode (e.g. HEIC, WebP) are rejected with 400 rather than sent unprocessed. Large scans are decoded at a reduced size, and as many at once as the server has GB of heap (one with the 1 GB of `docker-compose.prod.yml`), as a full A3 page at 600 dpi in colour could fill the server's memory; more than 100 million pixels (or, in a PDF and not as a JPEG, 250 MB decoded) are rejected with 400.
3. **Structured metadata extraction** — A `SheetAnalyzerResult` is returned containing title, composer, arranger, genre, year, instrumentation details, whether it is a part or a score, and the names of the fields the model was unsure about. Those come as plain text and unknown names are ignored, so a wrong one never fails the analysis.
4. **Entity pre-matching** — Composer and arranger names are matched against existing persons; sheets are matched via pg_trgm trigram similarity of the title (threshold 0.3, up to 5 candidates), of which only an equal title counts as the match, decided by composer and arranger if there are several (`SheetCandidates`); instruments are matched the same way by name, display name and aliases (threshold 0.3, up to 5 candidates with scores, `InstrumentCandidates`).
5. **Pre-filled suggestion (Option A)** — A `ClassificationApplyRequest` is built automatically from the AI result and best-match candidates. This is returned to the frontend for user review.
6. **Agentic resolution (Option B, opt-in)** — When `sam.classification.agentic=true` (default `false`; set per environment via the `SAM_CLASSIFICATION_AGENTIC` env var, wired through `docker-compose.prod.yml`), a second AI pass using `ClassificationAgent` autonomously resolves entity references via tool calls (`searchSheets`, `searchPersons`, `searchInstruments`) before returning the suggestion. Falls back to Option A on error; any sheet/person/instrument ID in the agent's answer that doesn't exist is replaced by Option A's value for that field, tags or notes it made up are dropped, and the document type stays the one the analyzer saw.

`classify` runs without a database transaction (it only reads, and mostly waits for the LLM); only `apply` is transactional.

## Step 2 — Apply (`POST /documents/{id}/apply`)

The reviewed `ClassificationApplyRequest` is submitted. The service:
- Resolves or creates the sheet, composer, arranger, and instrument entities
- Takes the sheet's part named by `instrumentationId` as it is, or creates an `InstrumentationEntity` if instrument information was provided. The dialog finds the matching part itself (`matching-parts.ts`), because the user may choose another sheet than the suggested one
- Attaches the document as an `AttachmentEntity` to the instrumentation (or directly to the sheet)

This is used to pre-populate and confirm the archiving workflow with minimal manual input.

## Related

- [AI Classification feature](../../features/ai-classification.md) — user-facing workflow incl. the review dialog
- [Search](search.md) — the trigram matching reused for candidate lookup
- [Flow 1 — AI-assisted archival](../runtime/README.md) — end-to-end sequence diagram
- [Roadmap](../../roadmap.md) — the classification queue is planned
