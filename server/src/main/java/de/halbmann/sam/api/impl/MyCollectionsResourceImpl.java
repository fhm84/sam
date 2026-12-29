package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.MyCollectionsResource;
import de.halbmann.sam.api.entity.collections.MyCollection;
import de.halbmann.sam.api.entity.collections.NextConcert;
import de.halbmann.sam.business.collections.controller.MyCollectionsService;
import io.quarkus.security.Authenticated;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.util.List;

@Authenticated
@RequestScoped
public class MyCollectionsResourceImpl implements MyCollectionsResource {

    @Inject
    MyCollectionsService service;

    @Override
    public List<MyCollection> list() {
        return service.list();
    }

    @Override
    public NextConcert nextConcert() {
        return service.nextConcert().orElse(null);
    }
}
