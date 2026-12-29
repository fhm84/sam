package de.halbmann.sam;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import de.halbmann.sam.business.sheets.controller.FingerprintService;
import io.quarkus.test.junit.QuarkusTest;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.eclipse.microprofile.config.ConfigProvider;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.FlywayException;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * {@code V1.1.21__SheetFingerprintsFollowEdits.sql} with data, in a scratch database: its SQL has to
 * compute the same fingerprints as {@link FingerprintService}, and it stops at duplicates.
 */
@QuarkusTest
class SheetFingerprintMigrationTest {

    private final String database =
            "fingerprint_migration_" + UUID.randomUUID().toString().substring(0, 8);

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
    void everySheetGetsTheFingerprintTheServiceComputes() throws SQLException {
        String[][] sheets = {
            // title, publisher, composer, arranger
            {"Für Elise", "Ludwig Doblinger (B. Herzmansky)", "Ludwig van Beethoven", null},
            {"  Böhmischer   Traum – Polka!  ", "", "Norbert Gälle", "Siegfried Rundel"},
            {"Škoda lásky (Rosamunde)", "   ", "Jaromír Vejvoda", " "},
            {"\u0130stanbul \uFB01nale \u2460 \u00BD \u212Aelvin", "\t", "\u00A0", "Ærø Łódź"},
            {"Straße / Weiß & Söhne", "Müller\u2019s", "Dvor\u030Ca\u0301k", "Zdeněk Gurský"},
            {"Катюша", "Музыка", "Матвей Блантер", null},
            {"!!!", null, "...", null},
            {null, null, null, null},
        };
        Map<UUID, String> expected = new HashMap<>();
        flyway("1.1.20").migrate();
        try (Connection c = DriverManager.getConnection(url, user, password)) {
            for (String[] sheet : sheets) {
                UUID id = UUID.randomUUID();
                insertSheet(c, id, sheet[0], sheet[1], insertPerson(c, sheet[2]), insertPerson(c, sheet[3]));
                expected.put(id, FingerprintService.sheetFingerprint(sheet[0], sheet[1], sheet[2], sheet[3]));
            }
        }

        flyway(null).migrate();

        Map<UUID, String> migrated = new HashMap<>();
        try (Connection c = DriverManager.getConnection(url, user, password);
                Statement s = c.createStatement();
                ResultSet r = s.executeQuery("SELECT id, fingerprint FROM sheets")) {
            while (r.next()) {
                migrated.put(r.getObject("id", UUID.class), r.getString("fingerprint"));
            }
        }
        assertEquals(expected, migrated);
    }

    @Test
    void duplicates_stopItAndAreNamed_andNothingChanges() throws SQLException {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        flyway("1.1.20").migrate();
        try (Connection c = DriverManager.getConnection(url, user, password)) {
            insertSheet(c, first, "A Banda", "Rundel", null, null);
            insertSheet(c, second, "a banda", "RUNDEL", null, null);
        }

        Flyway flyway = flyway(null);
        String message = assertThrows(FlywayException.class, flyway::migrate).getMessage();

        assertTrue(message.contains(first.toString()) && message.contains(second.toString()), message);
        assertTrue(message.contains("Nothing was changed"), message);
        try (Connection c = DriverManager.getConnection(url, user, password);
                Statement s = c.createStatement();
                ResultSet r = s.executeQuery(
                        "SELECT (SELECT count(*) FROM sheets WHERE fingerprint = replace(id::text,"
                                + " '-', '')), (SELECT count(*) FROM pg_constraint WHERE conname = 'ukfcbv63f6xe2tib2tl6xty2qv9')")) {
            r.next();
            assertEquals(2, r.getInt(1), "fingerprints as before");
            assertEquals(1, r.getInt(2), "still unique");
        }
    }

    private static UUID insertPerson(Connection c, String name) throws SQLException {
        if (name == null) {
            return null;
        }
        UUID id = UUID.randomUUID();
        try (PreparedStatement s = c.prepareStatement("INSERT INTO persons (id, version, name) VALUES (?, 0, ?)")) {
            s.setObject(1, id);
            s.setString(2, name);
            s.executeUpdate();
        }
        return id;
    }

    /** With a fingerprint that is out of date. */
    private static void insertSheet(Connection c, UUID id, String title, String publisher, UUID composer, UUID arranger)
            throws SQLException {
        try (PreparedStatement s = c.prepareStatement("INSERT INTO sheets (id, version, title, publisher, composer_id,"
                + " arranger_id, fingerprint, fingerprint_version) VALUES (?, 0, ?, ?, ?, ?, ?, 1)")) {
            s.setObject(1, id);
            s.setString(2, title);
            s.setString(3, publisher);
            s.setObject(4, composer);
            s.setObject(5, arranger);
            s.setString(6, id.toString().replace("-", ""));
            s.executeUpdate();
        }
    }
}
