package de.halbmann.sam.api.entity.ensembles;

import jakarta.validation.constraints.NotNull;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import lombok.Data;
import lombok.EqualsAndHashCode;

/**
 * Request data for adding a member to an ensemble. Voice and instrument are optional; omitting them
 * creates a seat without a voice (e.g. a conductor entry).
 */
@Data
@EqualsAndHashCode
public class CreateEnsembleMembership {

    /** ID of the member to add. */
    @NotNull
    UUID memberId;

    /** ID of the ensemble voice this member fills, or null for conductor/unassigned roles. */
    UUID voiceId;

    /** Canonical instrument ID this member plays in this ensemble (e.g. "TRUMPET_BB"), or null. */
    String instrumentId;

    /** The member's role in this ensemble; {@code MEMBER} when omitted. */
    EnsembleRole role;

    /** Last day the seat counts (inclusive), e.g. a substitute's; {@code null}: open-ended. */
    LocalDate activeUntil;

    /**
     * Which of the instrument's parts the member plays, by part number (1 to 9) and best first: {@code
     * [2, 3]} is "the 2nd, else the 3rd". Empty or {@code null}: no preference.
     */
    List<Integer> preferredParts;
}
