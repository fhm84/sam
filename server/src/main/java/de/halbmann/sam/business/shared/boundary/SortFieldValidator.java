package de.halbmann.sam.business.shared.boundary;

import de.halbmann.sam.business.shared.exception.ValidationException;
import java.util.Set;

public final class SortFieldValidator {

    private SortFieldValidator() {}

    public static void validate(String[] sortBy, Set<String> allowed) {
        for (String field : sortBy) {
            if (!allowed.contains(field)) {
                throw new ValidationException("Invalid sort field: " + field);
            }
        }
    }
}
