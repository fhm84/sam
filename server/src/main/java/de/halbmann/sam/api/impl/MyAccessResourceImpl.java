package de.halbmann.sam.api.impl;

import de.halbmann.sam.api.boundary.MyAccessResource;
import de.halbmann.sam.api.entity.members.MyAccess;
import de.halbmann.sam.security.AccessContext;
import de.halbmann.sam.security.SheetAccessPolicy;
import io.quarkus.security.Authenticated;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import java.util.List;

@Authenticated
@RequestScoped
public class MyAccessResourceImpl implements MyAccessResource {

    @Inject
    SheetAccessPolicy sheetAccessPolicy;

    @Inject
    AccessContext access;

    @Override
    public MyAccess get() {
        MyAccess myAccess = new MyAccess();
        myAccess.setWholeArchive(sheetAccessPolicy.reader().wholeArchive());
        myAccess.setActiveSeat(access.hasActiveSeat());
        myAccess.setConductorOf(List.copyOf(access.conductorOf()));
        myAccess.setOwnInstrumentIds(
                access.seatInstrumentIds().stream().sorted().toList());
        myAccess.setStandInInstrumentIds(
                access.standInInstrumentIds().stream().sorted().toList());
        return myAccess;
    }
}
