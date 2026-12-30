package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.HomeResource;
import de.halbmann.sam.api.entity.home.ActivityEntry;
import de.halbmann.sam.api.entity.home.InboxStats;
import de.halbmann.sam.business.home.HomeService;
import de.halbmann.sam.security.Roles;
import io.quarkus.security.Authenticated;
import jakarta.annotation.security.RolesAllowed;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.util.List;

@Authenticated
@RequestScoped
public class HomeResourceImpl implements HomeResource {

    @Inject
    HomeService homeService;

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public InboxStats inboxStats() {
        return homeService.inboxStats();
    }

    @Override
    @RolesAllowed({Roles.MUSIC_LIBRARIAN, Roles.ADMIN})
    public List<ActivityEntry> activity() {
        return homeService.activity();
    }
}
