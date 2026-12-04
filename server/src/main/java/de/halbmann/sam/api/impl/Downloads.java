package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.entity.documents.DocumentDownload;
import de.halbmann.sam.business.sheets.controller.ExportResult;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.StreamingOutput;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Responses that send a file. The name goes into {@code Content-Disposition} UTF-8 encoded (RFC
 * 6266/5987), so umlauts and spaces in titles survive; the UI's {@code saveDownload} reads it.
 */
final class Downloads {

    private Downloads() {}

    /** {@code attachment} (save) or {@code inline} (show), with the encoded file name. */
    static String disposition(final String type, final String filename) {
        return type + "; filename*=utf-8''"
                + URLEncoder.encode(filename, StandardCharsets.UTF_8).replace("+", "%20");
    }

    /** An export or bundle built for this caller: saved, never cached. */
    static Response attachment(final ExportResult result) {
        return Response.ok((StreamingOutput) result.body()::write)
                .type(result.contentType())
                .header("Content-Disposition", disposition("attachment", result.filename()))
                .header("Cache-Control", "no-store")
                .build();
    }

    /** A stored file to save as {@code filename}, never cached. */
    static Response attachment(final DocumentDownload download, final String filename) {
        return Response.ok(stream(download))
                .type(download.mimeType())
                .header("Content-Length", download.size())
                .header("Content-Disposition", disposition("attachment", filename))
                .header("Cache-Control", "no-store")
                .build();
    }

    /** The stored file's content, closed once sent. */
    static StreamingOutput stream(final DocumentDownload download) {
        return output -> {
            try (InputStream in = download.stream()) {
                in.transferTo(output);
            }
        };
    }
}
