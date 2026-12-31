package de.halbmann.sam.api.entity.admin;

import java.time.Instant;

/**
 * The state of the virus scan of uploads (ADR-0024), so that the admin notices when it is off, when
 * it doesn't answer or when its signatures no longer update.
 *
 * @param enabled whether uploads are scanned ({@code sam.antivirus.enabled}); if not, the other
 *     values are empty
 * @param reachable whether the scanner answers; while it doesn't, uploads are refused
 * @param version the scanner's version, {@code null} if unknown
 * @param signaturesFrom when its signatures were published, {@code null} if unknown
 * @param signaturesOutdated whether they are older than a week, or of unknown age; they normally
 *     change every day
 */
public record AntivirusStatus(
        boolean enabled, boolean reachable, String version, Instant signaturesFrom, boolean signaturesOutdated) {}
