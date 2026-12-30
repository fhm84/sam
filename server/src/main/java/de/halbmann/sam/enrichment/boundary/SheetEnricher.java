package de.halbmann.sam.enrichment.boundary;

import de.halbmann.sam.enrichment.entity.SheetEnrichmentResult;
import dev.langchain4j.service.SystemMessage;
import dev.langchain4j.service.UserMessage;
import dev.langchain4j.service.V;
import io.quarkiverse.langchain4j.RegisterAiService;

@RegisterAiService(chatMemoryProviderSupplier = RegisterAiService.NoChatMemoryProviderSupplier.class)
public interface SheetEnricher {

    @SystemMessage(fromResource = "/prompts/enrichment/sheet-enricher-system.txt")
    @UserMessage(fromResource = "/prompts/enrichment/sheet-enricher-user.txt")
    SheetEnrichmentResult enrich(@V("metadata") String metadata, @V("language") String language);
}
