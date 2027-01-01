package de.halbmann.sam.business.collections.controller;

import de.halbmann.sam.api.entity.collections.SheetCollection;
import de.halbmann.sam.business.collections.entity.SheetCollectionEntity;
import org.mapstruct.*;

@Mapper(
        componentModel = MappingConstants.ComponentModel.JAKARTA_CDI,
        uses = {CollectionItemMapper.class},
        unmappedTargetPolicy = ReportingPolicy.ERROR)
public interface SheetCollectionMapper {

    SheetCollection toDto(SheetCollectionEntity entity);

    /** The collection without its items, e.g. for a list of collections. */
    @Named("withoutItems")
    @Mapping(target = "items", ignore = true)
    SheetCollection toDtoWithoutItems(SheetCollectionEntity entity);

    @AfterMapping
    default void assignOrderNumbers(@MappingTarget SheetCollection dto) {
        var items = dto.getItems();
        for (int i = 0; i < items.size(); i++) {
            items.get(i).setOrderNumber(i);
        }
    }

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "created", ignore = true)
    @Mapping(target = "lastUpdate", ignore = true)
    @Mapping(target = "items", ignore = true)
    @Mapping(target = "createdBy", ignore = true)
    @Mapping(target = "archived", ignore = true)
    SheetCollectionEntity fromDto(SheetCollection dto);

    @Mapping(target = "id", ignore = true)
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "created", ignore = true)
    @Mapping(target = "lastUpdate", ignore = true)
    @Mapping(target = "items", ignore = true)
    @Mapping(target = "createdBy", ignore = true)
    @Mapping(target = "archived", ignore = true)
    void update(@MappingTarget SheetCollectionEntity entity, SheetCollection dto);

    /** What a copy takes over; the rest is the copy's own. */
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "created", ignore = true)
    @Mapping(target = "lastUpdate", ignore = true)
    @Mapping(target = "items", ignore = true)
    @Mapping(target = "createdBy", ignore = true)
    @Mapping(target = "archived", ignore = true)
    @Mapping(target = "date", ignore = true)
    @Mapping(target = "visibleFrom", ignore = true)
    @Mapping(target = "visibleUntil", ignore = true)
    SheetCollectionEntity copy(SheetCollectionEntity original);
}
