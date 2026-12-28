package de.halbmann.sam;

import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage;
import static com.tngtech.archunit.core.domain.JavaClass.Predicates.resideOutsideOfPackage;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noMethods;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.JavaMethodCall;
import com.tngtech.archunit.junit.AnalyzeClasses;
import com.tngtech.archunit.junit.ArchTest;
import com.tngtech.archunit.lang.ArchRule;
import io.quarkus.hibernate.orm.panache.PanacheRepositoryBase;
import jakarta.persistence.EntityManager;
import java.util.Set;

@AnalyzeClasses(packages = "de.halbmann.sam")
class ArchitectureTest {

    /**
     * The business layer (services, repositories, entities) must not depend on JAX-RS.
     *
     * <p>JAX-RS types ({@code jakarta.ws.rs.*}) such as {@code Response}, {@code StreamingOutput},
     * etc. belong exclusively to the REST boundary ({@code api.impl.*}). Business logic must use
     * plain Java or framework-agnostic abstractions so it stays testable and portable.
     */
    @ArchTest
    static final ArchRule businessLayerMustNotUseJaxRs = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam.business..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("jakarta.ws.rs..")
            .because("business logic must not depend on JAX-RS; "
                    + "use framework-agnostic abstractions (e.g. StreamWriter) instead");

    /**
     * Repositories must not declare {@code @Transactional} — services own the transaction boundary.
     *
     * <p>Repository-level {@code @Transactional} is redundant when a service wraps the call, and
     * dangerous when a resource ever calls a repository directly (accidental per-call transaction).
     */
    @ArchTest
    static final ArchRule repositoriesMustNotBeTransactional = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam.business..boundary..")
            .should()
            .beAnnotatedWith("jakarta.transaction.Transactional")
            .because("transaction ownership belongs to the service layer, not repositories");

    @ArchTest
    static final ArchRule repositoryMethodsMustNotBeTransactional = noMethods()
            .that()
            .areDeclaredInClassesThat()
            .resideInAPackage("de.halbmann.sam.business..boundary..")
            .should()
            .beAnnotatedWith("jakarta.transaction.Transactional")
            .because("transaction ownership belongs to the service layer, not repositories");

    /**
     * Stored files are read and written through {@code FileSystemWrapper}'s streams only, so the
     * code works the same on local disk, S3 and (later) an encrypting store. The local wrapper's
     * {@code resolve} is for tests and the storage module itself.
     */
    @ArchTest
    static final ArchRule noLocalFileAccessToStoredFiles = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam..")
            .and()
            .haveSimpleNameNotEndingWith("Test")
            .should()
            .callMethod("de.halbmann.storage.local.LocalFileSystemWrapper", "resolve", "java.lang.String")
            .because("stored files must be accessed through the FileSystemWrapper streams, not local paths");

    /**
     * Same constraint for the classification and enrichment sub-systems.
     */
    @ArchTest
    static final ArchRule classificationLayerMustNotUseJaxRs = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam.classification.controller..")
            .or()
            .resideInAPackage("de.halbmann.sam.enrichment.controller..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("jakarta.ws.rs..")
            .because("service/controller classes must not depend on JAX-RS");

    private static final Set<String> PANACHE_QUERY_METHODS =
            Set.of("find", "list", "stream", "count", "delete", "update", "findAll", "listAll", "streamAll");

    private static final Set<String> ENTITY_MANAGER_QUERY_METHODS =
            Set.of("createQuery", "createNativeQuery", "createNamedQuery");

    /** A query: an EntityManager query, or a Panache repository method taking a query string. */
    private static final DescribedPredicate<JavaMethodCall> QUERY =
            DescribedPredicate.describe("a query (EntityManager query or Panache query string)", call -> {
                var target = call.getTarget();
                if (target.getOwner().isAssignableTo(EntityManager.class)) {
                    return ENTITY_MANAGER_QUERY_METHODS.contains(target.getName());
                }
                return target.getOwner().isAssignableTo(PanacheRepositoryBase.class)
                        && PANACHE_QUERY_METHODS.contains(target.getName())
                        && !target.getRawParameterTypes().isEmpty()
                        && target.getRawParameterTypes().get(0).isEquivalentTo(String.class);
            });

    /**
     * Queries live in repositories ({@code boundary} packages), behind named methods. A query in a
     * service is where the access rule (ADR-0021: {@code SheetReader}, {@code CollectionReader})
     * gets forgotten, and it can't be found when a rule changes.
     */
    @ArchTest
    static final ArchRule queriesOnlyInRepositories = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam..")
            .and()
            .resideOutsideOfPackage("de.halbmann.sam.business..boundary..")
            .and()
            .haveSimpleNameNotEndingWith("Test")
            .should()
            .callMethodWhere(QUERY)
            .because("queries belong in repository methods, where the access rules are applied");

    /**
     * Resources call services and never repositories: the services own the transaction, apply the
     * access rules and name the files, so a second resource doing the same (the share links) can't
     * drift from the first.
     */
    @ArchTest
    static final ArchRule resourcesDoNotUseRepositories = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam.api.impl..")
            .should()
            .dependOnClassesThat()
            .areAssignableTo(PanacheRepositoryBase.class)
            .because("resources go through the services, which apply the access rules and own the transaction");

    // ── Business areas ──────────────────────────────────────────────────────────

    /**
     * {@code business.shared} is what every area builds on (repository base, paging, export types,
     * exceptions, base entities): it knows none of them, else every area depends on every other.
     */
    @ArchTest
    static final ArchRule sharedKnowsNoArea = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam.business.shared..")
            .should()
            .dependOnClassesThat(resideInAPackage("de.halbmann.sam.business..")
                    .and(resideOutsideOfPackage("de.halbmann.sam.business.shared..")))
            .because("business.shared is the base of every area and must not depend on one");

    /**
     * Downloads (bundles, merged PDFs, file names) sit on top of documents, sheets and collections;
     * those don't call back up.
     */
    @ArchTest
    static final ArchRule downloadsSitOnTop = noClasses()
            .that()
            .resideInAnyPackage(
                    "de.halbmann.sam.business.documents..",
                    "de.halbmann.sam.business.sheets..",
                    "de.halbmann.sam.business.collections..")
            .should()
            .dependOnClassesThat()
            .resideInAPackage("de.halbmann.sam.business.downloads..")
            .because("downloads build on documents, sheets and collections, not the other way round");

    /**
     * The export formats of "download my parts" get the parts as plain values, already limited to what
     * the caller reads (ADR-0022). A new format can't widen that when it has no way to look anything up.
     */
    @ArchTest
    static final ArchRule exportersGetPlainValues = noClasses()
            .that()
            .resideInAPackage("de.halbmann.sam.business.downloads.exporter..")
            .should()
            .dependOnClassesThat()
            .resideInAnyPackage(
                    "de.halbmann.sam.business..boundary..",
                    "de.halbmann.sam.business..entity..",
                    "de.halbmann.sam.business.downloads.controller..",
                    "de.halbmann.sam.security..",
                    "de.halbmann.storage..",
                    "jakarta.persistence..")
            .because("the service decides which parts the caller gets; a format only writes them");

    // ── Access model (ADR-0021, docs/architecture/concepts/access-control.md) ──────────────

    /**
     * Sheets go out through {@code SheetService.forCaller}, which marks the caller's favourites and
     * leaves out the parts and documents they don't read. Calling the two steps by hand is how a new
     * read path forgets the second and shows substitutes the other parts.
     */
    @ArchTest
    static final ArchRule sheetsGoOutThroughForCaller = noClasses()
            .that()
            .doNotHaveFullyQualifiedName("de.halbmann.sam.business.sheets.controller.SheetService")
            .and()
            .haveSimpleNameNotEndingWith("Test")
            .should()
            .callMethodWhere(DescribedPredicate.describe(
                    "SheetAccessPolicy.limitParts or FavoriteService.mark",
                    call -> (call.getTarget().getOwner().getName().equals("de.halbmann.sam.security.SheetAccessPolicy")
                                    && call.getTarget().getName().equals("limitParts"))
                            || (call.getTarget()
                                            .getOwner()
                                            .getName()
                                            .equals("de.halbmann.sam.business.sheets.controller.FavoriteService")
                                    && call.getTarget().getName().equals("mark"))))
            .because("SheetService.forCaller does both steps; sheets handed out to a caller go through it");

    /**
     * Reading everything is the policies' decision: only they (and the readers that define the
     * constants) use {@code SheetReader.WHOLE_ARCHIVE} and {@code MemberReader.ALL}. A background
     * job that needs everything is added here on purpose, where a review sees it.
     */
    @ArchTest
    static final ArchRule onlyThePoliciesReadEverything = noClasses()
            .that()
            .doNotHaveFullyQualifiedName("de.halbmann.sam.security.SheetAccessPolicy")
            .and()
            .doNotHaveFullyQualifiedName("de.halbmann.sam.security.MemberAccessPolicy")
            .and()
            .doNotHaveFullyQualifiedName("de.halbmann.sam.business.sheets.boundary.SheetReader")
            .and()
            .doNotHaveFullyQualifiedName("de.halbmann.sam.business.members.boundary.MemberReader")
            .and()
            .haveSimpleNameNotEndingWith("Test")
            .should()
            .accessField("de.halbmann.sam.business.sheets.boundary.SheetReader", "WHOLE_ARCHIVE")
            .orShould()
            .accessField("de.halbmann.sam.business.members.boundary.MemberReader", "ALL")
            .because("the access policies decide who reads everything (ADR-0021)");

    /**
     * Role checks live in {@code security}: business code and resources ask {@code AccessContext}
     * ({@code isAdmin()}, {@code writesEverything()}, {@code managesEnsemble(..)}) or {@code
     * CurrentUserService.isLibrarianOrAdmin()}, so a rule like "the librarian or the admin" is
     * written once. Endpoints keep their {@code @RolesAllowed}.
     */
    @ArchTest
    static final ArchRule roleChecksOnlyInSecurity = noClasses()
            .that()
            .resideOutsideOfPackage("de.halbmann.sam.security..")
            .and()
            .haveSimpleNameNotEndingWith("Test")
            .should()
            .callMethod("de.halbmann.sam.security.CurrentUserService", "hasRole", "java.lang.String")
            .orShould()
            .callMethod("io.quarkus.security.identity.SecurityIdentity", "hasRole", "java.lang.String")
            .because("role checks are named once in AccessContext / CurrentUserService");

    /**
     * What to do outside a request (startup, background jobs) is decided in a few places, each on
     * purpose: the policies fail or read everything, personal data and favourites answer for no
     * user. Elsewhere, ask them instead of checking the request context.
     */
    @ArchTest
    static final ArchRule requestContextChecksOnlyInSecurity = noClasses()
            .that()
            .resideOutsideOfPackage("de.halbmann.sam.security..")
            .and()
            .doNotHaveFullyQualifiedName("de.halbmann.sam.business.sheets.controller.FavoriteService")
            .and()
            .haveSimpleNameNotEndingWith("Test")
            .should()
            .callMethod("io.quarkus.arc.ArcContainer", "requestContext")
            .because("the access classes decide what happens without a caller");
}
