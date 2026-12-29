package de.halbmann.sam.business.ensembles.controller;

import java.util.UUID;

/** Fired inside the transaction that changes an ensemble's voices or their options. */
record EnsembleVoicesChanged(UUID ensembleId) {}
