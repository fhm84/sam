package de.halbmann.sam.business.shared.controller;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.business.shared.exception.StorageException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.NoSuchFileException;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;

class ZipsTest {

    private static FileContent file(byte[] content) {
        return () -> new ByteArrayInputStream(content);
    }

    @Test
    void holdsTheEntries() throws IOException {
        byte[] content = {1, 2, 3};
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        Zips.of(zip -> {
                    Zips.add(zip, "Übersicht.txt", "Größe");
                    Zips.add(zip, "scan.pdf", file(content));
                })
                .write(out);

        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(out.toByteArray()))) {
            assertEquals("Übersicht.txt", zip.getNextEntry().getName());
            assertEquals("Größe", new String(zip.readAllBytes(), StandardCharsets.UTF_8));
            assertEquals("scan.pdf", zip.getNextEntry().getName());
            assertArrayEquals(content, zip.readAllBytes());
            assertNull(zip.getNextEntry());
        }
    }

    @Test
    void isNotFinished_whenAFileCantBeOpened() {
        AtomicBoolean closed = new AtomicBoolean();
        ByteArrayOutputStream out = new ByteArrayOutputStream() {
            @Override
            public void close() {
                closed.set(true);
            }
        };
        StreamWriter zip = Zips.of(entries -> {
            Zips.add(entries, "first.txt", "first");
            Zips.add(entries, "Trumpet.pdf", () -> {
                throw new NoSuchFileException("ab/cd/abcd");
            });
        });

        StorageException error = assertThrows(StorageException.class, () -> zip.write(out));

        assertTrue(error.getMessage().contains("Trumpet.pdf"), error.getMessage());
        assertFalse(closed.get(), "closing the response would end it as a success");
        // "PK\5\6" starts the end every complete ZIP has
        assertFalse(out.toString(StandardCharsets.ISO_8859_1).contains("PK\5\6"));
    }

    @Test
    void isNotFinished_whenReadingAFileBreaksOff() {
        InputStream broken = new InputStream() {
            @Override
            public int read() throws IOException {
                throw new IOException("connection reset");
            }
        };
        ByteArrayOutputStream out = new ByteArrayOutputStream();

        assertThrows(
                IOException.class,
                () -> Zips.of(zip -> Zips.add(zip, "scan.pdf", () -> broken)).write(out));

        assertFalse(out.toString(StandardCharsets.ISO_8859_1).contains("PK\5\6"));
    }
}
