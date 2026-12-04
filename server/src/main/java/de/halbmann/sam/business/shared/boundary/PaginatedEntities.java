package de.halbmann.sam.business.shared.boundary;

import java.util.List;

public record PaginatedEntities<T>(List<T> data, long totalCount) {}
