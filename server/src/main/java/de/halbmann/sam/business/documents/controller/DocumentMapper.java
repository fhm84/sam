package de.halbmann.sam.business.documents.controller;

import de.halbmann.sam.api.entity.documents.DocumentDownload;
import de.halbmann.sam.business.documents.entity.DocumentEntity;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.MappingConstants;
import org.mapstruct.ReportingPolicy;

@Mapper(componentModel = MappingConstants.ComponentModel.JAKARTA_CDI, unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface DocumentMapper {

    @Mapping(target = "stream", ignore = true)
    @Mapping(target = "checksumSha256", source = "sha256")
    @Mapping(target = "uploadedAt", source = "created")
    DocumentDownload toDto(DocumentEntity documentEntity);

    /** Entities keep their times in UTC, see {@code AbstractBaseEntity}. */
    static Instant toInstant(LocalDateTime utc) {
        return utc == null ? null : utc.toInstant(ZoneOffset.UTC);
    }
}
