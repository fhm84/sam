package de.halbmann.sam.cli;

import java.util.NoSuchElementException;
import java.util.Optional;
import org.eclipse.microprofile.config.Config;

/**
 * Refuses to run a command without the {@code sam-cli} client secret.
 *
 * <p>The packaged jar runs in the {@code prod} profile, where the secret comes only from {@code
 * SAM_CLI_CLIENT_SECRET}. Unset or empty, the OIDC client still sends its token request, just
 * without client authentication, and every single call fails with the provider's {@code
 * invalid_client}, which doesn't say what is missing. In dev and tests the provider's dev secret
 * from {@code oidc/<provider>.properties} applies, so the check passes there.
 */
final class ClientSecretCheck {

    static final String SECRET = "quarkus.oidc-client.credentials.secret";

    static final String MESSAGE = "SAM_CLI_CLIENT_SECRET is not set: commands that call SAM need the secret of"
            + " the sam-cli client (see \"Authentication\" in cli/README.md).";

    private ClientSecretCheck() {}

    /** {@return the error to print, or empty when a secret is configured} */
    static Optional<String> problem(Config config) {
        String secret;
        try {
            secret = config.getOptionalValue(SECRET, String.class).orElse(null);
        } catch (NoSuchElementException e) {
            // ${SAM_CLI_CLIENT_SECRET} without the variable
            secret = null;
        }
        return secret == null || secret.isBlank() ? Optional.of(MESSAGE) : Optional.empty();
    }
}
