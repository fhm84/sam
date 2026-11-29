package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.equalTo;

import de.halbmann.sam.api.entity.ensembles.CreateEnsemble;
import de.halbmann.sam.api.entity.ensembles.CreateEnsembleMembership;
import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.business.ensembles.controller.EnsembleMembershipService;
import de.halbmann.sam.business.ensembles.controller.EnsembleService;
import de.halbmann.sam.business.members.controller.MemberService;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import jakarta.inject.Inject;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * {@code GET /me/access} tells the UI whether the caller has a seat and reads the whole archive.
 * With {@code sam.access.released-only} off, as in tests, everyone reads the whole archive; which
 * sheets the switch leaves is {@code SheetAccessPolicyTest}'s part.
 */
@QuarkusTest
class MyAccessResourceTest {

    private static final String SEATED_SUB = "sub-my-access-seated";

    @Inject
    MemberService memberService;

    @Inject
    EnsembleService ensembleService;

    @Inject
    EnsembleMembershipService membershipService;

    private String memberId;
    private String ensembleId;

    @BeforeEach
    void createSeatedMember() {
        CreateEnsemble ensemble = new CreateEnsemble();
        ensemble.setName("My Access " + UUID.randomUUID());
        ensembleId = ensembleService.addEnsemble(ensemble).getId().toString();
        Member member = new Member();
        member.setName("My Access " + UUID.randomUUID());
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, SEATED_SUB);
        CreateEnsembleMembership seat = new CreateEnsembleMembership();
        seat.setMemberId(UUID.fromString(memberId));
        membershipService.addMember(ensembleId, seat);
    }

    @AfterEach
    void deleteData() {
        memberService.deleteMember(memberId);
        ensembleService.deleteEnsemble(ensembleId);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = SEATED_SUB))
    void memberWithASeat_hasAnActiveSeat() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("activeSeat", equalTo(true))
                .body("wholeArchive", equalTo(true));
    }

    @Test
    @TestSecurity(
            user = "musician2",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = "sub-my-access-unlinked"))
    void loginWithoutMember_hasNoSeat() {
        given().get("/api/me/access")
                .then()
                .statusCode(200)
                .body("activeSeat", equalTo(false))
                .body("wholeArchive", equalTo(true));
    }

    @Test
    void anonymous_isRefused() {
        given().get("/api/me/access").then().statusCode(401);
    }
}
