package de.halbmann.sam.business.sheets.boundary;

import static org.junit.jupiter.api.Assertions.assertEquals;

import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;

/**
 * The fuzzy sheet search ({@code title % :query}) uses {@code pg_trgm.similarity_threshold}, a
 * setting of the database session. Every pooled connection must have it, or the same search finds
 * different sheets depending on the connection it gets.
 */
@QuarkusTest
class SimilarityThresholdTest {

    private static final int CONNECTIONS = 5;

    @Inject
    DataSource dataSource;

    @Test
    void everyPooledConnectionHasTheThreshold() throws SQLException {
        List<Connection> open = new ArrayList<>();
        try {
            // held at the same time, so that each is another connection of the pool
            for (int i = 0; i < CONNECTIONS; i++) {
                open.add(dataSource.getConnection());
            }
            for (Connection connection : open) {
                assertEquals(0.35, threshold(connection), 0.0001);
            }
        } finally {
            for (Connection connection : open) {
                connection.close();
            }
        }
    }

    private static double threshold(final Connection connection) throws SQLException {
        try (Statement statement = connection.createStatement()) {
            // loads the extension's library, which defines the setting
            statement.execute("SELECT similarity('a', 'a')");
            try (ResultSet result =
                    statement.executeQuery("SELECT current_setting('pg_trgm.similarity_threshold')::float8")) {
                result.next();
                return result.getDouble(1);
            }
        }
    }
}
