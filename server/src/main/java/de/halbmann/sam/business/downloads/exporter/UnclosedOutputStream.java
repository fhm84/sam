package de.halbmann.sam.business.downloads.exporter;

import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.OutputStream;

/** For a writer that closes its stream when it is done, while more is to be written to it. */
final class UnclosedOutputStream extends FilterOutputStream {

    UnclosedOutputStream(final OutputStream out) {
        super(out);
    }

    /** As a whole; the superclass writes byte by byte. */
    @Override
    public void write(final byte[] bytes, final int offset, final int length) throws IOException {
        out.write(bytes, offset, length);
    }

    @Override
    public void close() throws IOException {
        flush();
    }
}
