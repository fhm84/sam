package de.halbmann.sam.cli;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import io.smallrye.config.PropertiesConfigSource;
import io.smallrye.config.SmallRyeConfig;
import io.smallrye.config.SmallRyeConfigBuilder;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class ClientSecretCheckTest {

    @Test
    void passesWithTheSecretFromEnv() {
        assertEquals(
                Optional.empty(), ClientSecretCheck.problem(config("prod", Map.of("SAM_CLI_CLIENT_SECRET", "s3cret"))));
    }

    @Test
    void refusesProdWithoutTheVariable() {
        assertEquals(Optional.of(ClientSecretCheck.MESSAGE), ClientSecretCheck.problem(config("prod", Map.of())));
    }

    @Test
    void refusesProdWithAnEmptyOrBlankVariable() {
        assertTrue(ClientSecretCheck.problem(config("prod", Map.of("SAM_CLI_CLIENT_SECRET", "")))
                .isPresent());
        assertTrue(ClientSecretCheck.problem(config("prod", Map.of("SAM_CLI_CLIENT_SECRET", "  ")))
                .isPresent());
    }

    @Test
    void devUsesTheProvidersDevSecret() {
        assertEquals(Optional.empty(), ClientSecretCheck.problem(config("dev", Map.of())));
    }

    /** Like the CLI jar: application.properties' prod secret at 250, env vars at 300, provider file. */
    private static SmallRyeConfig config(String profile, Map<String, String> env) {
        return new SmallRyeConfigBuilder()
                .addDefaultInterceptors()
                .withProfile(profile)
                .withSources(new PropertiesConfigSource(
                        Map.of("%prod.quarkus.oidc-client.credentials.secret", "${SAM_CLI_CLIENT_SECRET}"),
                        "application.properties",
                        250))
                .withSources(new PropertiesConfigSource(env, "env", 300))
                .withSources(new OidcProviderConfigSourceFactory())
                .build();
    }
}
