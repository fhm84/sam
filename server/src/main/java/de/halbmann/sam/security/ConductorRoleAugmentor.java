package de.halbmann.sam.security;

import de.halbmann.sam.business.ensembles.boundary.EnsembleMembershipRepository;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.security.identity.AuthenticationRequestContext;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.identity.SecurityIdentityAugmentor;
import io.quarkus.security.runtime.QuarkusSecurityIdentity;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import java.time.LocalDate;
import org.eclipse.microprofile.jwt.JsonWebToken;

/**
 * Adds the role {@link Roles#CONDUCTOR} to users with an active {@code CONDUCTOR} seat (ADR-0021),
 * so {@code @RolesAllowed} lets them reach the collection, share and coverage writes. The role is a
 * coarse gate only: the services check that the collection or ensemble is one they conduct.
 *
 * <p>Runs after {@link RoleGroupsAugmentor} (lower priority), which replaces the provider's roles.
 * The music librarian and the admin already may everything, so their seats aren't looked up.
 */
@ApplicationScoped
public class ConductorRoleAugmentor implements SecurityIdentityAugmentor {

    @Inject
    EnsembleMembershipRepository membershipRepository;

    @Override
    public int priority() {
        return -10;
    }

    @Override
    public Uni<SecurityIdentity> augment(SecurityIdentity identity, AuthenticationRequestContext context) {
        if (identity.isAnonymous()
                || identity.hasRole(Roles.ADMIN)
                || identity.hasRole(Roles.MUSIC_LIBRARIAN)
                || !(identity.getPrincipal() instanceof JsonWebToken token)
                || token.getSubject() == null) {
            return Uni.createFrom().item(identity);
        }
        String userId = token.getSubject();
        return context.runBlocking(() -> {
            boolean conductor = QuarkusTransaction.requiringNew()
                    .call(() -> membershipRepository.hasActiveConductorSeat(userId, LocalDate.now()));
            return conductor
                    ? QuarkusSecurityIdentity.builder(identity)
                            .addRole(Roles.CONDUCTOR)
                            .build()
                    : identity;
        });
    }
}
