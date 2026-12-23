package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;

import io.quarkus.test.common.http.TestHTTPResource;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Scans of more than Quarkus' default of 10 MB are accepted, up to 100 MB. */
@QuarkusTest
@TestSecurity(
        user = "librarian1",
        roles = {"music_librarian"})
class UploadSizeLimitTest {

    private static final int MB = 1024 * 1024;

    @TestHTTPResource("/api/documents")
    URI documents;

    @Test
    void aLargeScan_isAccepted() {
        // A unique head keeps the upload from deduplicating against an earlier run's file
        byte[] scan = new byte[20 * MB];
        byte[] head = ("%PDF-1.7\n% " + UUID.randomUUID() + "\n").getBytes(StandardCharsets.US_ASCII);
        System.arraycopy(head, 0, scan, 0, head.length);

        String documentId = given().multiPart("file", "scan.pdf", scan, "application/pdf")
                .post("/api/documents")
                .then()
                .statusCode(200)
                .body("document.size", is(scan.length))
                .extract()
                .path("document.id");
        given().delete("/api/documents/{id}", documentId).then().statusCode(204);
    }

    /** Only announces the size: the server refuses the request before its body. */
    @Test
    void moreThan100Mb_isRefusedAsTooLarge() throws IOException {
        try (Socket socket = new Socket(documents.getHost(), documents.getPort())) {
            socket.setSoTimeout(10_000);
            socket.getOutputStream()
                    .write(("POST /api/documents HTTP/1.1\r\nHost: localhost\r\n"
                                    + "Content-Type: multipart/form-data; boundary=x\r\n"
                                    + "Content-Length: " + (101L * MB) + "\r\n\r\n")
                            .getBytes(StandardCharsets.US_ASCII));
            String status = new BufferedReader(
                            new InputStreamReader(socket.getInputStream(), StandardCharsets.US_ASCII))
                    .readLine();
            assertThat(status, containsString("413"));
        }
    }
}
