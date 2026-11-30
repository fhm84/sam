package de.halbmann.sam.business.ensembles.entity;

import de.halbmann.sam.business.shared.entity.AbstractEntity;
import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.envers.Audited;

@Getter
@Setter
@Entity
@Audited
@Cacheable
@Table(name = "ensembles")
public class EnsembleEntity extends AbstractEntity {

    @NotBlank
    String name;

    @Column(columnDefinition = "text")
    String description;

    /** The ensemble's collection for trying out new pieces; one of its own collections. */
    UUID trialCollectionId;

    @OneToMany(cascade = CascadeType.ALL, mappedBy = "ensemble", orphanRemoval = true)
    List<EnsembleVoiceEntity> voices = new ArrayList<>();
}
