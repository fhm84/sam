package de.halbmann.sam.api.entity.collections;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

/** A format "download my parts" of a collection offers (ADR-0022). */
@Data
public class PartsFormat {

    /** The value for the {@code format} parameter, e.g. {@code ZIP}. */
    @NotBlank
    String id;

    /** What to call it when the client has no words of its own for the id; for an app, its name. */
    @NotBlank
    String label;

    /** Written from the app's documentation, but nobody has confirmed it on a device yet. */
    boolean experimental;
}
