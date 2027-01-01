package de.halbmann.sam.api.boundary;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.oneOf;
import static org.junit.jupiter.api.Assertions.assertEquals;

import io.quarkus.test.junit.QuarkusTest;
import io.quarkus.test.security.TestSecurity;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.lang.reflect.Method;
import java.net.URL;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.Map.Entry;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Stream;
import org.jboss.jandex.ClassInfo;
import org.jboss.jandex.Index;
import org.jboss.jandex.IndexReader;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/**
 * Who may read what (ADR-0021): every read endpoint of the {@code api} module, found by reflection
 * from its interfaces and sub-resource locators, has an entry in {@link #READS} saying who may call
 * it. A new read endpoint without an entry fails {@link #everyReadEndpointHasAnEntry}: add it,
 * and if it returns sheets, parts or their files, read them through {@code SheetAccessPolicy}.
 *
 * <p>"Passes" means the call gets past the access check (whatever the random IDs then cause: 404
 * or 400, never 401, 403 or 500); "refused" means 403, since the role check comes before any
 * lookup. Which rows a passing call returns is up to the endpoint's own tests. Keep the table in sync with the "Read access by role" table in
 * {@code docs/features/api-surface.md}; writes are checked by {@link RoleEnforcementTest}.
 */
@QuarkusTest
class ReadAccessTest {

    /** Who may call an endpoint; a caller may call every endpoint up to their own tier. */
    enum Access {
        /** No login needed. */
        PUBLIC,
        /** Every login; what it returns may still be limited by the caller's seats. */
        ANY,
        /** Music librarian and admin. */
        LIBRARIAN,
        /** Admin only. */
        ADMIN,
        /** Declared in the api module, not implemented by the server yet: 404 for everyone. Pick a tier when implementing it. */
        NOT_IMPLEMENTED
    }

    private static final String ID = "00000000-0000-0000-0000-000000000001";
    private static final String SHEET = "/sheets/{sheetId}";
    private static final String PART = SHEET + "/instrumentations/{instrumentationId}";
    private static final String COLLECTION = "/sheet-collections/{collectionId}";
    private static final String ENSEMBLE = "/ensembles/{ensembleId}";

    /** Every read endpoint, as {@code GET <path template>} relative to {@code /api}. */
    private static final Map<String, Access> READS = new TreeMap<>(Map.ofEntries(
            // Sheets, their parts and files
            Map.entry("GET /sheets", Access.ANY),
            Map.entry("GET /sheets/explore", Access.ANY),
            Map.entry("GET /sheets/explore/surprise", Access.ANY),
            Map.entry("GET /sheets/genres", Access.ANY),
            Map.entry("GET /sheets/letters", Access.ANY),
            Map.entry("GET /sheets/tags", Access.ANY),
            Map.entry("GET " + SHEET, Access.ANY),
            Map.entry("GET " + SHEET + "/collections", Access.ANY),
            Map.entry("GET " + SHEET + "/performances", Access.ANY),
            Map.entry("GET " + SHEET + "/coverage", Access.ANY),
            Map.entry("GET " + SHEET + "/export", Access.ANY),
            Map.entry("GET " + SHEET + "/documents", Access.ANY),
            Map.entry("GET " + SHEET + "/documents/batch", Access.ANY),
            Map.entry("GET " + SHEET + "/documents/unlinked", Access.LIBRARIAN),
            Map.entry("GET " + SHEET + "/documents/{docIdentifier}", Access.ANY),
            Map.entry("GET " + SHEET + "/instrumentations", Access.ANY),
            // Counts parts in the whole archive
            Map.entry("GET " + SHEET + "/instrumentations/suggestions", Access.LIBRARIAN),
            Map.entry("GET " + PART, Access.ANY),
            Map.entry("GET " + PART + "/documents", Access.ANY),
            Map.entry("GET " + PART + "/documents/batch", Access.ANY),
            Map.entry("GET " + PART + "/documents/unlinked", Access.LIBRARIAN),
            Map.entry("GET " + PART + "/documents/{docIdentifier}", Access.ANY),
            Map.entry("GET /documents", Access.ANY),
            Map.entry("GET /documents/batch", Access.ANY),
            Map.entry("GET /documents/unlinked", Access.LIBRARIAN),
            Map.entry("GET /documents/{docIdentifier}", Access.ANY),
            // Collections
            Map.entry("GET /sheet-collections", Access.ANY),
            Map.entry("GET " + COLLECTION, Access.ANY),
            Map.entry("GET " + COLLECTION + "/items", Access.ANY),
            Map.entry("GET " + COLLECTION + "/running-order", Access.ANY),
            Map.entry("GET " + COLLECTION + "/toc", Access.ANY),
            Map.entry("GET " + COLLECTION + "/export", Access.ANY),
            Map.entry("GET " + COLLECTION + "/my-parts", Access.ANY),
            Map.entry("GET /sheet-collections/parts-formats", Access.ANY),
            Map.entry("GET " + COLLECTION + "/gema-setlist", Access.LIBRARIAN),
            Map.entry("GET /sheet-collections/gema-setlists", Access.LIBRARIAN),
            // Also conductors (they share their ensembles' collections), see ConductorAccessTest
            Map.entry("GET " + COLLECTION + "/instruments", Access.LIBRARIAN),
            Map.entry("GET /booklets", Access.NOT_IMPLEMENTED),
            Map.entry("GET /booklets/{bookletId}", Access.NOT_IMPLEMENTED),
            Map.entry("GET /booklets/{bookletId}/sheets", Access.NOT_IMPLEMENTED),
            // Reference data, ensembles and people
            Map.entry("GET /instruments", Access.ANY),
            Map.entry("GET /instruments/{instrumentId}", Access.ANY),
            Map.entry("GET /ensembles", Access.ANY),
            Map.entry("GET " + ENSEMBLE, Access.ANY),
            Map.entry("GET " + ENSEMBLE + "/coverage/status", Access.ANY),
            // Also conductors, for the ensembles they conduct, see EnsembleCoverageReportTest
            Map.entry("GET " + ENSEMBLE + "/coverage/counts", Access.LIBRARIAN),
            Map.entry("GET " + ENSEMBLE + "/coverage/gaps", Access.LIBRARIAN),
            Map.entry("GET " + ENSEMBLE + "/coverage/recommendations", Access.LIBRARIAN),
            Map.entry("GET " + ENSEMBLE + "/coverage/near-complete", Access.LIBRARIAN),
            Map.entry("GET " + ENSEMBLE + "/members", Access.ANY),
            Map.entry("GET " + ENSEMBLE + "/voices", Access.ANY),
            Map.entry("GET " + ENSEMBLE + "/voices/{voiceId}", Access.ANY),
            Map.entry("GET " + ENSEMBLE + "/voices/{voiceId}/options", Access.ANY),
            Map.entry("GET /persons", Access.ANY),
            Map.entry("GET /persons/{personId}", Access.ANY),
            Map.entry("GET /persons/{personId}/credits", Access.ANY),
            Map.entry("GET /members", Access.ANY),
            Map.entry("GET /members/{memberId}", Access.ANY),
            // The caller's own data
            Map.entry("GET /me/parts", Access.ANY),
            Map.entry("GET /me/member", Access.ANY),
            Map.entry("GET /me/access", Access.ANY),
            Map.entry("GET /me/collections", Access.ANY),
            Map.entry("GET /me/collections/next-concert", Access.ANY),
            Map.entry("GET /me/event-logs", Access.ANY),
            // The librarian's inbox
            Map.entry("GET /home/inbox-stats", Access.LIBRARIAN),
            Map.entry("GET /home/activity", Access.LIBRARIAN),
            Map.entry("GET /shares", Access.ANY),
            // Administration
            Map.entry("GET /shares/all", Access.ADMIN),
            Map.entry("GET /event-logs", Access.ADMIN),
            Map.entry("GET /admin/access", Access.ADMIN),
            Map.entry("GET /admin/antivirus", Access.ADMIN),
            Map.entry("GET /admin/antivirus/stored-files", Access.ADMIN),
            Map.entry("GET /admin/users", Access.ADMIN),
            Map.entry("GET /admin/users/directory", Access.ADMIN),
            Map.entry("GET /admin/users/{userId}", Access.ADMIN),
            // Share links
            Map.entry("GET /public/shares/{token}", Access.PUBLIC),
            Map.entry("GET /public/shares/{token}/download", Access.PUBLIC),
            Map.entry("GET /public/shares/{token}/toc", Access.PUBLIC),
            Map.entry("GET /public/shares/{token}/download/{instrumentationId}", Access.PUBLIC),
            Map.entry("GET /public/shares/{token}/sheet/{attachmentId}", Access.PUBLIC)));

    /** Reads that aren't GET requests, and resources of the server that have no api interface. */
    private static final Map<String, Access> OTHER_READS = Map.of(
            "POST /documents/batch", Access.ANY,
            "POST /sheets/bulk-export", Access.ANY,
            "GET /oidc-config.json", Access.PUBLIC,
            "GET /public/branding", Access.PUBLIC);

    private static final String API_PACKAGE = SamResources.class.getPackageName();

    // ── Discovery ─────────────────────────────────────────────────────────

    /** The GET endpoints of every interface in the api module's boundary package. */
    static List<String> discoveredReads() {
        TreeSet<String> reads = new TreeSet<>();
        for (Class<?> resource : boundaryInterfaces()) {
            Path root = resource.getAnnotation(Path.class);
            if (root != null) {
                collect(resource, root.value(), reads, 0);
            }
        }
        return List.copyOf(reads);
    }

    private static void collect(Class<?> resource, String prefix, TreeSet<String> reads, int depth) {
        if (depth > 5) {
            throw new IllegalStateException("Sub-resource locators nest too deep at " + prefix);
        }
        for (Method method : resource.getMethods()) {
            Path path = method.getAnnotation(Path.class);
            String full = join(prefix, path == null ? "" : path.value());
            if (method.isAnnotationPresent(GET.class)) {
                reads.add("GET " + full);
            } else if (path != null && isBoundaryInterface(method.getReturnType()) && !hasHttpMethod(method)) {
                collect(method.getReturnType(), full, reads, depth + 1);
            }
        }
    }

    private static boolean hasHttpMethod(Method method) {
        return Stream.of(method.getAnnotations())
                .anyMatch(a -> a.annotationType().isAnnotationPresent(jakarta.ws.rs.HttpMethod.class));
    }

    private static boolean isBoundaryInterface(Class<?> type) {
        return type.isInterface() && type.getPackageName().equals(API_PACKAGE);
    }

    private static String join(String prefix, String path) {
        String joined = ("/" + prefix + "/" + path).replaceAll("/+", "/");
        return joined.length() > 1 && joined.endsWith("/") ? joined.substring(0, joined.length() - 1) : joined;
    }

    /**
     * The interfaces of the api module's root package, from its Jandex index (built by the parent
     * POM). Not from the file system: Quarkus serves transformed classes (e.g. with quarkus-jacoco)
     * from memory, without a code source or file URL.
     */
    private static List<Class<?>> boundaryInterfaces() {
        List<Class<?>> interfaces = new ArrayList<>();
        try {
            Enumeration<URL> indexes = SamResources.class.getClassLoader().getResources("META-INF/jandex.idx");
            for (URL url : Collections.list(indexes)) {
                Index index;
                try (InputStream in = url.openStream()) {
                    index = new IndexReader(in).read();
                }
                for (ClassInfo info : index.getKnownClasses()) {
                    if (API_PACKAGE.equals(info.name().packagePrefix())
                            && info.isInterface()
                            && info.nestingType() == ClassInfo.NestingType.TOP_LEVEL) {
                        interfaces.add(Class.forName(info.name().toString()));
                    }
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        } catch (ClassNotFoundException e) {
            throw new IllegalStateException(e);
        }
        return interfaces;
    }

    @Test
    void everyReadEndpointHasAnEntry() {
        assertEquals(
                String.join("\n", READS.keySet()),
                String.join("\n", discoveredReads()),
                "Read endpoints without an entry in READS (or entries for endpoints that are gone)");
    }

    // ── Calls per tier ────────────────────────────────────────────────────

    static Stream<Entry<String, Access>> reads() {
        Map<String, Access> all = new TreeMap<>(READS);
        all.putAll(OTHER_READS);
        return all.entrySet().stream();
    }

    private static Response call(String endpoint) {
        String[] parts = endpoint.split(" ", 2);
        String path = parts[1].replace("{instrumentId}", "FLUTE_C")
                .replace("{token}", "no-such-token")
                .replace("{userId}", "some-user")
                .replaceAll("\\{[^}]+}", ID);
        return given().contentType(ContentType.JSON).body("[]").request(parts[0], "/api" + path);
    }

    private static void passes(String endpoint) {
        call(endpoint).then().statusCode(not(oneOf(401, 403, 500)));
    }

    private static void isRefused(String endpoint) {
        // The role check answers before any lookup: a 404 here could hide a missing check
        call(endpoint).then().statusCode(403);
    }

    private static void check(Entry<String, Access> read, Access tier) {
        if (read.getValue() == Access.NOT_IMPLEMENTED) {
            call(read.getKey()).then().statusCode(404);
        } else if (read.getValue().compareTo(tier) <= 0) {
            passes(read.getKey());
        } else {
            isRefused(read.getKey());
        }
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("reads")
    void anonymous(Entry<String, Access> read) {
        if (read.getValue() == Access.NOT_IMPLEMENTED) {
            call(read.getKey()).then().statusCode(404);
        } else if (read.getValue() == Access.PUBLIC) {
            passes(read.getKey());
        } else {
            call(read.getKey()).then().statusCode(401);
        }
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("reads")
    @TestSecurity(
            user = "musician1",
            roles = {})
    void plainLogin(Entry<String, Access> read) {
        check(read, Access.ANY);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("reads")
    @TestSecurity(
            user = "librarian1",
            roles = {"music_librarian"})
    void librarian(Entry<String, Access> read) {
        check(read, Access.LIBRARIAN);
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("reads")
    @TestSecurity(
            user = "admin1",
            roles = {"admin"})
    void admin(Entry<String, Access> read) {
        check(read, Access.ADMIN);
    }
}
