package de.halbmann.sam.cli;

import io.quarkus.runtime.Quarkus;
import io.quarkus.runtime.QuarkusApplication;
import io.quarkus.runtime.annotations.QuarkusMain;
import jakarta.inject.Inject;
import java.util.Optional;
import org.eclipse.microprofile.config.ConfigProvider;
import picocli.CommandLine;

/**
 * Entry point: executes the Picocli top command exactly once and exits with its return code.
 * The injected {@link CommandLine} comes from the quarkus-picocli extension and creates
 * subcommands via CDI, so {@code @Inject} works inside commands.
 */
@QuarkusMain
public class CliLauncher implements QuarkusApplication {

    @Inject
    CommandLine commandLine;

    @Inject
    CliErrorReporter errorReporter;

    public static void main(String[] args) {
        Quarkus.run(CliLauncher.class, args);
    }

    @Override
    public int run(String... args) {
        // Safety net for exceptions no command handled itself: concise message, full stack trace
        // only with --stacktrace, and a proper non-zero exit code instead of a raw dump.
        commandLine.setExecutionExceptionHandler((e, cmd, parseResult) -> {
            errorReporter.printError("Unexpected error", e);
            return 1;
        });
        // Every command calls SAM; help and version don't, so they work without a secret
        commandLine.setExecutionStrategy(parseResult -> {
            boolean helpOnly = parseResult.asCommandLineList().stream()
                    .anyMatch(cmd -> cmd.isUsageHelpRequested() || cmd.isVersionHelpRequested());
            if (!helpOnly && parseResult.hasSubcommand()) {
                Optional<String> problem = ClientSecretCheck.problem(ConfigProvider.getConfig());
                if (problem.isPresent()) {
                    System.err.println(problem.get());
                    return CommandLine.ExitCode.USAGE;
                }
            }
            return new CommandLine.RunLast().execute(parseResult);
        });
        return commandLine.execute(args);
    }
}
