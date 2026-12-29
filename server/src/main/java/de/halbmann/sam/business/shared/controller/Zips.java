package de.halbmann.sam.business.shared.controller;

import de.halbmann.sam.business.shared.exception.StorageException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import lombok.experimental.UtilityClass;

/** Writes ZIP downloads that are either complete or recognisably broken. */
@UtilityClass
public class Zips {

    /** Puts the entries into the ZIP; doesn't close it. */
    @FunctionalInterface
    public interface Entries {
        void addTo(ZipOutputStream zip) throws IOException;
    }

    /**
     * A ZIP of {@code entries}. It is finished only when all of them went in, not closed in any case:
     * closing writes the ZIP's end, so one that lacks files would look complete. Unfinished, the
     * response can still become an error, or breaks off when a part of it has been sent.
     */
    public static StreamWriter of(final Entries entries) {
        return outputStream -> {
            ZipOutputStream zip = new ZipOutputStream(outputStream, StandardCharsets.UTF_8);
            entries.addTo(zip);
            zip.close();
        };
    }

    public static void add(final ZipOutputStream zip, final String name, final String text) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(text.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    /** Adds a stored file; {@link StorageException} when it can't be opened. */
    public static void add(final ZipOutputStream zip, final String name, final FileContent file) throws IOException {
        try (InputStream in = open(name, file)) {
            zip.putNextEntry(new ZipEntry(name));
            in.transferTo(zip);
            zip.closeEntry();
        }
    }

    private static InputStream open(final String name, final FileContent file) {
        try {
            return file.open();
        } catch (IOException e) {
            throw new StorageException("Failed to open file for ZIP: " + name, e);
        }
    }
}
