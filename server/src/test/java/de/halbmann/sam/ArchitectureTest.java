package de.halbmann.sam;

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
}
