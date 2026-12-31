package de.halbmann.sam.api.entity.shared;

/** Names a refusal that the UI explains in the user's language, instead of showing the message. */
public enum ErrorCode {

    /** The virus scanner found malware in an uploaded file; {@code subject} is the signature's name. */
    INFECTED_FILE,

    /** The virus scanner didn't answer; the same upload may work later. */
    SCAN_UNAVAILABLE,

    /** The virus scanner gave up on this file (too large, nested too deeply); trying again won't help. */
    SCAN_INCOMPLETE,
}
