package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;

import de.halbmann.sam.api.entity.members.Member;
import de.halbmann.sam.api.entity.members.MembershipStatus;
import de.halbmann.sam.api.entity.sheets.CreateSheetMusic;
import de.halbmann.sam.business.members.controller.MemberService;
import de.halbmann.sam.business.sheets.boundary.FavoriteRepository;
import de.halbmann.sam.business.sheets.controller.SheetService;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.quarkus.test.security.oidc.Claim;
import io.quarkus.test.security.oidc.OidcSecurity;
import io.restassured.http.ContentType;
import jakarta.inject.Inject;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * Favourites are personal (ADR-0021): every login, also without a role, marks their own, and
 * nobody else sees them, in the sheet, the list, the search and the explore view.
 */
@QuarkusTest
class FavoritesTest {

    private static final String ME = "sub-favorites-me";
    private static final String OTHER = "sub-favorites-other";

    @Inject
    SheetService sheetService;

    @Inject
    MemberService memberService;

    @Inject
    FavoriteRepository favoriteRepository;

    private final String tag = "Favorites" + UUID.randomUUID().toString().substring(0, 8);
    private String mine;
    private String others;
    private String memberId;

    @BeforeEach
    void createSheets() {
        mine = createSheet(tag + " mine");
        others = createSheet(tag + " others");
        // The other login's favourite, which must not show up as mine
        QuarkusTransaction.requiringNew().run(() -> favoriteRepository.add(OTHER, UUID.fromString(others)));
    }

    @AfterEach
    void deleteData() {
        sheetService.deleteSheet(mine);
        sheetService.deleteSheet(others);
        if (memberId != null) {
            memberService.deleteMember(memberId);
        }
        QuarkusTransaction.requiringNew().run(() -> favoriteRepository.deleteAllOf(List.of(ME, OTHER)));
    }

    private String createSheet(String title) {
        CreateSheetMusic sheet = ObjectMother.createSimpleSheetMusic();
        sheet.setTitle(title);
        return sheetService.addSheet(sheet).getId().toString();
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = ME))
    void member_marksOwnFavourite_andSeesOnlyTheirOwn() {
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + mine + "/favorite")
                .then()
                .statusCode(204);
        // Marking twice is no error
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + mine + "/favorite")
                .then()
                .statusCode(204);

        given().get("/api/sheets/" + mine).then().statusCode(200).body("favorite", equalTo(true));
        given().get("/api/sheets/" + others).then().statusCode(200).body("favorite", equalTo(false));

        given().queryParam("titleStartsWith", tag)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.find { it.id == '" + mine + "' }.favorite", equalTo(true))
                .body("data.find { it.id == '" + others + "' }.favorite", equalTo(false));

        given().queryParam("titleStartsWith", tag)
                .queryParam("favorite", true)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", contains(mine));
        given().queryParam("titleStartsWith", tag)
                .queryParam("favorite", false)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", contains(others));
        given().queryParam("q", tag)
                .queryParam("favorite", true)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", contains(mine))
                .body("data[0].favorite", equalTo(true));

        given().delete("/api/sheets/" + mine + "/favorite").then().statusCode(204);
        given().get("/api/sheets/" + mine).then().statusCode(200).body("favorite", equalTo(false));
        given().queryParam("titleStartsWith", tag)
                .queryParam("favorite", true)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data", empty());
        // The other login's favourite stays
        assertEquals(
                java.util.Set.of(UUID.fromString(others)),
                favoriteRepository.favoriteIds(OTHER, List.of(UUID.fromString(mine), UUID.fromString(others))));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = ME))
    void explore_marksOwnFavourites() {
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + mine + "/favorite")
                .then()
                .statusCode(204);

        given().get("/api/sheets/explore")
                .then()
                .statusCode(200)
                .body("recentlyAdded.find { it.id == '" + mine + "' }.favorite", equalTo(true))
                .body("recentlyAdded.find { it.id == '" + others + "' }.favorite", equalTo(false));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = ME))
    void unknownSheet_isNotFound_butRemovingItsFavouriteIsNoError() {
        String unknown = UUID.randomUUID().toString();
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + unknown + "/favorite")
                .then()
                .statusCode(404);
        // Idempotent: a sheet deleted meanwhile doesn't get its star back in the UI
        given().delete("/api/sheets/" + unknown + "/favorite").then().statusCode(204);
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = ME))
    void exportAndOwnData_showOwnFavourites() {
        Member member = new Member();
        member.setName(tag + " member");
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, ME);
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + mine + "/favorite")
                .then()
                .statusCode(204);

        given().queryParam("format", "JSON")
                .get("/api/sheets/" + mine + "/export")
                .then()
                .statusCode(200)
                .body("favorite", equalTo(true));
        given().get("/api/me/member")
                .then()
                .statusCode(200)
                .body("favorites.sheetId", contains(mine))
                .body("favorites.title", contains(tag + " mine"))
                .body("hiddenFavorites", equalTo(0));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = ME))
    void deletingTheSheet_deletesItsFavourites() {
        String doomed = createSheet(tag + " doomed");
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + doomed + "/favorite")
                .then()
                .statusCode(204);

        sheetService.deleteSheet(doomed);

        assertEquals(java.util.Set.of(), favoriteRepository.favoriteIds(ME, List.of(UUID.fromString(doomed))));
    }

    @Test
    @TestSecurity(
            user = "musician1",
            roles = {})
    @OidcSecurity(claims = @Claim(key = "sub", value = ME))
    void leavingTheBand_deletesTheLoginsFavourites() {
        Member member = new Member();
        member.setName(tag + " member");
        memberId = memberService.addMember(member).getId().toString();
        memberService.linkUser(memberId, ME);
        given().contentType(ContentType.JSON)
                .post("/api/sheets/" + mine + "/favorite")
                .then()
                .statusCode(204);

        Member former = new Member();
        former.setName(tag + " member");
        former.setStatus(MembershipStatus.FORMER);
        memberService.updateMember(memberId, former);

        given().queryParam("titleStartsWith", tag)
                .queryParam("favorite", true)
                .get("/api/sheets")
                .then()
                .statusCode(200)
                .body("data.id", not(hasItem(mine)));
    }
}
