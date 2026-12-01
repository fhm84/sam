package de.halbmann.sam;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.quarkus.test.junit.QuarkusTest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.eclipse.microprofile.config.ConfigProvider;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * {@code V1.1.15__PersonalFavorites.sql} with data: the test database starts empty, so there the
 * Repertoire part copies nothing. This runs the migrations up to V1.1.14 in a scratch database on
 * the same server, marks favourites, migrates on and checks the collection, its order, dates and
 * the audit rows Envers' validity strategy needs (exactly one open row per entity and join row:
 * its next change closes that row and fails when there is none).
 */
@QuarkusTest
class PersonalFavoritesMigrationTest {

    private final String database =
            "favorites_migration_" + UUID.randomUUID().toString().substring(0, 8);
    private final UUID ensemble = UUID.randomUUID();
    private final UUID banda = UUID.randomUUID();
    private final UUID abba = UUID.randomUUID();
    private final UUID notFavourite = UUID.randomUUID();

    private String user;
    private String password;
    private String url;

    @BeforeEach
    void createDatabase() throws SQLException {
        var config = ConfigProvider.getConfig();
        String testUrl = config.getValue("quarkus.datasource.jdbc.url", String.class);
        user = config.getValue("quarkus.datasource.username", String.class);
        password = config.getValue("quarkus.datasource.password", String.class);
        try (Connection c = DriverManager.getConnection(testUrl, user, password);
                Statement s = c.createStatement()) {
            s.execute("CREATE DATABASE " + database);
        }
        // jdbc:postgresql://host:port/name?params → same server, the scratch database
        url = testUrl.replaceFirst("(jdbc:postgresql://[^/]+/)[^?]*", "$1" + database);
    }

    @AfterEach
    void dropDatabase() throws SQLException {
        String testUrl = ConfigProvider.getConfig().getValue("quarkus.datasource.jdbc.url", String.class);
        try (Connection c = DriverManager.getConnection(testUrl, user, password);
                Statement s = c.createStatement()) {
            s.execute("DROP DATABASE IF EXISTS " + database + " WITH (FORCE)");
        }
    }

    private Flyway flyway(String target) {
        var configuration = Flyway.configure()
                .dataSource(url, user, password)
                .locations("filesystem:src/main/resources/db/migration");
        if (target != null) {
            configuration.target(MigrationVersion.fromVersion(target));
        }
        return configuration.load();
    }

    @Test
    void sharedFavourites_becomeTheUnreleasedRepertoireCollection() throws SQLException {
        flyway("1.1.14").migrate();
        try (Connection c = DriverManager.getConnection(url, user, password);
                Statement s = c.createStatement()) {
            s.execute("INSERT INTO ensembles (id, version, name) VALUES ('" + ensemble + "', 0, 'Band')");
            insertSheet(s, banda, "A Banda", true, "2024-03-01 10:00:00");
            insertSheet(s, abba, "abba Medley", true, "2025-06-15 08:30:00");
            insertSheet(s, notFavourite, "Zum Schluss", false, "2025-01-01 00:00:00");
        }

        flyway(null).migrate();

        try (Connection c = DriverManager.getConnection(url, user, password);
                Statement s = c.createStatement()) {
            ResultSet collection = s.executeQuery(
                    "SELECT id, type, visibility, ensembleId, createdBy FROM sheet_collections WHERE name = 'Repertoire'");
            assertTrue(collection.next(), "Repertoire collection");
            String collectionId = collection.getString("id");
            assertEquals("FOLDER", collection.getString("type"));
            assertEquals("ADMINS_ONLY", collection.getString("visibility"), "not released");
            assertEquals(ensemble.toString(), collection.getString("ensembleId"), "the only ensemble");
            assertFalse(collection.next());

            // By title, case-insensitive; each item dated like its sheet, so it isn't "new"
            ResultSet items = s.executeQuery("SELECT i.sheet_id, i.created = sh.created AS dated, j.items_order"
                    + " FROM sheet_collections_items j JOIN collection_items i ON i.id = j.items_id"
                    + " JOIN sheets sh ON sh.id = i.sheet_id"
                    + " WHERE j.sheet_collections_id = '" + collectionId + "' ORDER BY j.items_order");
            List<String> order = new ArrayList<>();
            while (items.next()) {
                order.add(items.getString("sheet_id"));
                assertTrue(items.getBoolean("dated"));
                assertEquals(order.size() - 1, items.getInt("items_order"));
            }
            assertEquals(List.of(banda.toString(), abba.toString()), order);

            assertEquals(
                    1,
                    count(
                            s,
                            "SELECT count(*) FROM sheet_collections_aud WHERE id = '" + collectionId
                                    + "' AND revend IS NULL AND revtype = 0"));
            assertEquals(
                    2,
                    count(
                            s,
                            "SELECT count(*) FROM collection_items_aud a JOIN sheet_collections_items j"
                                    + " ON j.items_id = a.id WHERE j.sheet_collections_id = '" + collectionId
                                    + "' AND a.revend IS NULL AND a.revtype = 0"));
            assertEquals(
                    2,
                    count(
                            s,
                            "SELECT count(*) FROM sheet_collections_items_aud WHERE sheet_collections_id = '"
                                    + collectionId + "' AND revend IS NULL AND revtype = 0"));
            assertEquals(
                    1,
                    count(
                            s,
                            "SELECT count(*) FROM REVINFO r WHERE r.REV = (SELECT rev FROM"
                                    + " sheet_collections_aud WHERE id = '" + collectionId + "')"));

            assertEquals(
                    0,
                    count(
                            s,
                            "SELECT count(*) FROM information_schema.columns"
                                    + " WHERE table_name IN ('sheets', 'sheets_aud') AND column_name = 'favorite'"));
            assertEquals(0, count(s, "SELECT count(*) FROM user_favorites"));
        }
    }

    @Test
    void withoutFavourites_noCollection() throws SQLException {
        flyway("1.1.14").migrate();
        try (Connection c = DriverManager.getConnection(url, user, password);
                Statement s = c.createStatement()) {
            insertSheet(s, notFavourite, "Zum Schluss", false, "2025-01-01 00:00:00");
        }

        flyway(null).migrate();

        try (Connection c = DriverManager.getConnection(url, user, password);
                Statement s = c.createStatement()) {
            assertEquals(0, count(s, "SELECT count(*) FROM sheet_collections"));
            assertEquals(0, count(s, "SELECT count(*) FROM REVINFO"));
        }
    }

    private static void insertSheet(Statement s, UUID id, String title, boolean favorite, String created)
            throws SQLException {
        s.execute(String.format(
                Locale.ROOT,
                "INSERT INTO sheets (id, version, title, favorite, fingerprint, fingerprint_version, created)"
                        + " VALUES ('%s', 0, '%s', %s, '%s', 1, '%s')",
                id,
                title,
                favorite,
                id.toString().replace("-", ""),
                created));
    }

    private static long count(Statement s, String sql) throws SQLException {
        try (ResultSet r = s.executeQuery(sql)) {
            r.next();
            return r.getLong(1);
        }
    }
}
