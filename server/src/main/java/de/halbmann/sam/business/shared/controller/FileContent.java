package de.halbmann.sam.business.shared.controller;

import java.io.IOException;
import java.io.InputStream;

/**
 * Opens a file's content, anew with each call. For downloads that read their files while they are
 * written, after the transaction; the caller closes the stream.
 */
@FunctionalInterface
public interface FileContent {
    InputStream open() throws IOException;
}
