package de.halbmann.sam.api.entity.collections;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import lombok.Data;

/** What a copy of a collection doesn't take from the original. */
@Data
public class CopyCollection {

    @NotBlank
    @Size(max = 255)
    String name;

    /** The day of the copy's concert; {@code null} while it isn't known. */
    LocalDate date;
}
