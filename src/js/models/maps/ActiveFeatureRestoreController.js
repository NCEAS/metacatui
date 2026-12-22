"use strict";

define(["backbone", "common/SearchParams"], (Backbone, SearchParams) => {
  const READY_STATUS = "ready";
  const ERROR_STATUS = "error";

  /**
   * @param {unknown} value Candidate id.
   * @returns {string|null} Trimmed id string or null.
   * @since 2.40.0
   */
  function normalizeId(value) {
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    return trimmed.length ? trimmed : null;
  }

  /**
   * Extract a feature id from either a Feature model or plain attrs object.
   * @param {Backbone.Model|object} feature Feature model or attrs object.
   * @returns {string|undefined} Stable feature id when present.
   * @since 2.40.0
   */
  function getFeatureId(feature) {
    if (feature instanceof Backbone.Model) {
      return feature.get("featureID");
    }
    return feature?.featureID;
  }

  /**
   * Extract map layer id from either a Feature model or plain attrs object.
   * @param {Backbone.Model|object} feature Feature model or attrs object.
   * @returns {string|null} Layer id if available.
   * @since 2.40.0
   */
  function getLayerId(feature) {
    const mapAsset =
      feature instanceof Backbone.Model
        ? feature.get("mapAsset")
        : feature?.mapAsset;
    if (!mapAsset || typeof mapAsset.get !== "function") return null;
    return normalizeId(mapAsset.get("layerId"));
  }

  /**
   * Build a stable key for a feature selection entry.
   * @param {{featureId: string, layerId: (string|null)}} featureState Entry.
   * @returns {string} Stable serialization key.
   * @since 2.40.0
   */
  function getFeatureStateKey(featureState) {
    return JSON.stringify(featureState);
  }

  /**
   * Normalize a single feature entry into feature/layer form.
   * @param {unknown} entry Candidate feature state entry.
   * @returns {{featureId: string, layerId: (string|null)}|null} Normalized entry.
   * @since 2.40.0
   */
  function normalizeFeatureStateEntry(entry) {
    if (typeof entry === "string") {
      const featureId = normalizeId(entry);
      if (!featureId) return null;
      return { featureId, layerId: null };
    }

    if (!entry || typeof entry !== "object") return null;

    const featureId = normalizeId(entry.featureId || entry.featureID);
    if (!featureId) return null;

    return {
      featureId,
      layerId: normalizeId(entry.layerId) || null,
    };
  }

  /**
   * Normalize and deduplicate feature state entries.
   * @param {unknown[]} entries Candidate entries.
   * @returns {Array.<{featureId: string, layerId: (string|null)}>} Normalized entries.
   * @since 2.40.0
   */
  function normalizeFeatureState(entries) {
    if (!Array.isArray(entries)) return [];
    const normalized = [];
    const seen = new Set();

    entries.forEach((entry) => {
      const normalizedEntry = normalizeFeatureStateEntry(entry);
      if (!normalizedEntry) return;

      const key = getFeatureStateKey(normalizedEntry);
      if (seen.has(key)) return;

      seen.add(key);
      normalized.push(normalizedEntry);
    });

    return normalized;
  }

  /**
   * Create a feature state entry from a selected feature model/attrs object.
   * @param {Backbone.Model|object} feature Selected feature entry.
   * @returns {{featureId: string, layerId: (string|null)}|null} Feature state entry.
   * @since 2.40.0
   */
  function getFeatureStateFromSelection(feature) {
    const featureId = normalizeId(getFeatureId(feature));
    if (!featureId) return null;

    return {
      featureId,
      layerId: getLayerId(feature),
    };
  }

  /**
   * Convert selected features to normalized feature state entries.
   * @param {Array<Backbone.Model|object>} features Selected features.
   * @returns {Array.<{featureId: string, layerId: (string|null)}>} Normalized entries.
   * @since 2.40.0
   */
  function getFeatureStateFromSelections(features = []) {
    return normalizeFeatureState(
      features
        .map((feature) => getFeatureStateFromSelection(feature))
        .filter((featureState) => featureState != null),
    );
  }

  /**
   * Whether a resolved feature satisfies a requested feature state.
   * @param {{featureId: string, layerId: (string|null)}} requestedFeature Requested entry.
   * @param {{featureId: string, layerId: (string|null)}} resolvedFeature Resolved entry.
   * @returns {boolean} True when resolved entry satisfies request.
   * @since 2.40.0
   */
  function matchesRequestedFeature(requestedFeature, resolvedFeature) {
    if (!requestedFeature || !resolvedFeature) return false;
    if (requestedFeature.featureId !== resolvedFeature.featureId) return false;
    if (!requestedFeature.layerId) return true;
    return requestedFeature.layerId === resolvedFeature.layerId;
  }

  /**
   * Check whether a requested feature is resolved by any resolved entry.
   * @param {{featureId: string, layerId: (string|null)}} requestedFeature Requested entry.
   * @param {Array.<{featureId: string, layerId: (string|null)}>} resolvedFeatures Resolved entries.
   * @returns {boolean} True when request is resolved.
   * @since 2.40.0
   */
  function isFeatureResolved(requestedFeature, resolvedFeatures = []) {
    return resolvedFeatures.some((resolvedFeature) =>
      matchesRequestedFeature(requestedFeature, resolvedFeature),
    );
  }

  /**
   * Merge current and newly found features without duplicating feature ids.
   * @param {Array<Backbone.Model|object>} currentFeatures Currently selected features.
   * @param {Array<Backbone.Model|object>} newFeatures Newly resolved features.
   * @returns {Array<Backbone.Model|object>} Merged feature list.
   * @since 2.40.0
   */
  function mergeFeatureSelections(currentFeatures = [], newFeatures = []) {
    const merged = [];
    const seenKeys = new Set();

    currentFeatures.concat(newFeatures).forEach((feature) => {
      if (!feature) return;

      const featureState = getFeatureStateFromSelection(feature);
      if (featureState) {
        const featureKey = getFeatureStateKey(featureState);
        if (seenKeys.has(featureKey)) return;
        seenKeys.add(featureKey);
      }

      merged.push(feature);
    });

    return merged;
  }

  /**
   * Use JSON so IDs can contain separator characters.
   * @param {string[]} featureKeys Keys for the requested features
   * @param {string[]} layerIds Client IDs of searchable layer models
   * @returns {string} Key for this set of features and layers
   * @since 2.41.0
   */
  function serializeRestoreScopeKey(featureKeys, layerIds) {
    return JSON.stringify({
      featureKeys: [...new Set(featureKeys)].sort(),
      layerIds: [...new Set(layerIds)].sort(),
    });
  }

  /**
   * Manage asynchronous feature restore state for a map model.
   * @param {object} options Controller options.
   * @param {MapModel} options.mapModel Owning map model.
   * @class MapFeatureRestoreController
   * @since 2.40.0
   */
  function MapFeatureRestoreController({ mapModel }) {
    this.mapModel = mapModel;
  }

  /**
   * Check whether a layer supports Backbone-style event listening.
   * @param {object} layer Candidate layer object.
   * @returns {boolean} True when the layer has on/off event functions.
   * @since 2.41.0
   */
  function isObservableLayer(layer) {
    return (
      layer && typeof layer.on === "function" && typeof layer.off === "function"
    );
  }

  MapFeatureRestoreController.prototype = {
    /**
     * Get the current restore session from the owning map.
     * @returns {object|null} Current restore session.
     * @since 2.40.0
     */
    getSession() {
      return this.mapModel.featureRestoreSession || null;
    },

    /**
     * Set the current restore session on the owning map.
     * @param {object|null} session Restore session.
     * @returns {object|null} The assigned session.
     * @since 2.40.0
     */
    setSession(session) {
      this.mapModel.featureRestoreSession = session;
      return session;
    },

    /**
     * Merge selected features with in-flight restore entries for URL sync.
     * @param {Array.<{featureId: string, layerId: (string|null)}>} selectedFeatures
     * Currently selected feature state entries.
     * @returns {Array.<{featureId: string, layerId: (string|null)}>}
     * Feature state entries to write to URL.
     * @since 2.40.0
     */
    getRequestedFeaturesForUrlSync(selectedFeatures = []) {
      const normalizedSelected = normalizeFeatureState(selectedFeatures);
      const restoringFeatures = normalizeFeatureState(
        this.getSession()?.requestedFeatures,
      );
      if (!restoringFeatures.length) return normalizedSelected;

      const merged = restoringFeatures.slice();
      normalizedSelected.forEach((selectedFeature) => {
        const selectedKey = getFeatureStateKey(selectedFeature);
        if (
          merged.some(
            (featureState) => getFeatureStateKey(featureState) === selectedKey,
          )
        ) {
          return;
        }

        const replaceIndex =
          selectedFeature.layerId &&
          merged.findIndex(
            (featureState) =>
              featureState.featureId === selectedFeature.featureId &&
              featureState.layerId == null,
          );

        if (replaceIndex >= 0) {
          merged[replaceIndex] = selectedFeature;
        } else {
          merged.push(selectedFeature);
        }
      });

      return normalizeFeatureState(merged);
    },

    /**
     * Cancel and clear any in-flight asynchronous feature restore waiters.
     * @since 2.40.0
     */
    clearSession() {
      const session = this.getSession();
      if (!session) return;

      this.setSession(null);
      session.cancelers.forEach((cancel) => {
        if (typeof cancel === "function") cancel();
      });
    },

    /**
     * Defer zoom checks until the camera reaches the shared location.
     * @returns {MapAsset[]} Enabled layers that support feature lookup
     * @since 0.0.0
     */
    getEnabledLayers() {
      return this.mapModel
        .getRenderLayers()
        .filter(
          (layer) =>
            layer.get("visible") !== false &&
            layer.compoundLayer?.get("visible") !== false &&
            typeof layer.getFeatureById === "function" &&
            layer.get("status") !== ERROR_STATUS,
        );
    },

    /**
     * Stop restoring features from hidden or removed layers.
     * @param {MapAsset[]} layers The affected views
     * @param {Feature[]} removed Selections cleared with these views
     * @since 2.41.0
     */
    clearFeatureRestoreEntriesForLayers(layers, removed) {
      const unavailableIds = new Set(
        layers.map((layer) => normalizeId(layer.get("layerId"))),
      );
      // Another category can still supply the feature. Check zoom limits only
      // after the camera reaches the shared destination.
      const waitingForArrival = this.getSession()?.waitingForArrival;
      this.getEnabledLayers().forEach((layer) => {
        if (waitingForArrival || !layer.get("zoomRangeStatus")) {
          unavailableIds.delete(normalizeId(layer.get("layerId")));
        }
      });
      // A cleared selection shouldn't reopen on a layer with the same ID.
      const deselected = getFeatureStateFromSelections(removed);
      const selected = this.mapModel.getSelectedFeatureStateForUrlState();
      const requestsChanged = this.removeRestoreEntries((entry) => {
        if (isFeatureResolved(entry, selected)) return false;
        if (isFeatureResolved(entry, deselected)) return true;
        return entry.layerId && unavailableIds.has(entry.layerId);
      });
      // Removing requests already restarts the lookup. Otherwise, update
      // listeners when a different layer can still supply the same feature.
      if (!requestsChanged && this.getSession()?.requestedFeatures.length) {
        this.applyRestoreState();
      }
    },

    /**
     * Keep a pending URL restore from selecting features hidden by Reset.
     * @param {Feature[]} features The features that are no longer visible
     * @since 0.0.0
     */
    clearHiddenFeatures(features) {
      const hidden = getFeatureStateFromSelections(features);
      this.removeRestoreEntries((entry) => isFeatureResolved(entry, hidden));
    },

    /**
     * Remove matching requests from the share URL and keep waiting for the rest.
     * @param {Function} matches Returns true for each request to remove
     * @returns {boolean} Whether any requests were removed
     * @since 0.0.0
     */
    removeRestoreEntries(matches) {
      const activeFeatures = this.getRestoreFeatures();
      const remainingFeatures = activeFeatures.filter(
        (entry) => !matches(entry),
      );
      if (remainingFeatures.length === activeFeatures.length) return false;

      const restoreState = this.mapModel.get("restoreState") || {};
      this.mapModel.set("restoreState", {
        ...restoreState,
        activeFeatures: remainingFeatures,
      });
      SearchParams.updateActiveFeatures(remainingFeatures);
      const session = this.getSession();
      if (session) session.requestedFeatures = remainingFeatures;
      if (remainingFeatures.length) this.mapModel.applyFeatureRestoreState();
      else this.clearSession();
      return true;
    },

    /**
     * Reuse the current session if the requested features and searchable
     * layers haven't changed. Otherwise, cancel it and start a new one.
     * Viewfinder adds a feature to the URL only after selecting it.
     * @param {Array<{featureId: string, layerId: ?string}>} [activeFeatures]
     * Features to keep in the URL while they load
     * @param {string[]} [searchableLayerIds] Client IDs of searchable layers in range
     * @returns {object} Current restore session
     * @since 2.40.0
     */
    beginSession(activeFeatures = [], searchableLayerIds = []) {
      const sessionKey = serializeRestoreScopeKey(
        activeFeatures.map(getFeatureStateKey),
        searchableLayerIds,
      );
      const previous = this.getSession();
      if (previous?.key === sessionKey) return previous;

      this.clearSession();
      const { mapModel } = this;
      const interactions = mapModel.get("interactions");
      const listener = new Backbone.Model();
      const session = this.setSession({
        cancelers: [() => listener.stopListening()],
        key: sessionKey,
        deadline: previous?.deadline,
        requestedFeatures: activeFeatures,
        listener,
      });
      const cancel = () => {
        if (!this.isActiveSession(session)) return;
        this.clearSession();
        // Otherwise a later layer update can retry the cancelled URL entries.
        if (activeFeatures.length) mapModel.syncSelectedFeaturesToUrl();
      };
      session.cancel = cancel;
      listener.listenTo(interactions, "change:zoomTarget", (_model, target) => {
        // The widget clears the target when it starts our own flight.
        if (target && target.cancel !== cancel) cancel();
      });
      // Listen for viewer input because our own flight also moves the camera.
      listener.listenTo(interactions, "viewerInput", cancel);
      return session;
    },

    /**
     * Track a cancel function for in-flight feature restore waiting.
     * @param {Function} cancel Cancel function returned by a waiter.
     * @param {object} session The restore session that owns the waiter.
     * @since 2.40.0
     */
    addWaiter(cancel, session = this.getSession()) {
      if (typeof cancel !== "function" || !session) return;
      if (this.getSession() !== session) {
        cancel();
        return;
      }

      session.cancelers.push(cancel);
    },

    /**
     * Check whether a restore session is still active.
     * @param {object} session The restore session to check.
     * @returns {boolean} True if the session is still current.
     * @since 2.40.0
     */
    isActiveSession(session) {
      return this.getSession() === session;
    },

    /**
     * Check the layer's current filters when a requested feature loads.
     * @param {Array<{featureId: string, layerId: ?string}>} requests
     * Features still to restore
     * @param {MapAsset[]} layers Visible layers that support feature lookup
     * @returns {object} Visible feature attributes, hidden request keys and
     * missing requests grouped by the layer that can supply them
     * @since 2.40.0
     */
    findFeatureAttributes(requests, layers) {
      const found = [];
      const hiddenKeys = new Set();
      const missing = new Map();
      requests.forEach((request) => {
        const candidates = request.layerId
          ? layers.filter(
              (layer) => normalizeId(layer.get("layerId")) === request.layerId,
            )
          : layers;
        const unresolved = [];
        for (let i = 0; i < candidates.length; i += 1) {
          const layer = candidates[i];
          const feature = layer.getFeatureById(request.featureId);
          const attrs = feature && layer.getFeatureAttributes?.(feature);
          if (!attrs) {
            unresolved.push(layer);
          } else if (
            attrs.mapAsset?.featureIsVisible?.(attrs.properties) !== false
          ) {
            found.push(attrs);
            return;
          }
        }

        if (!unresolved.length) hiddenKeys.add(getFeatureStateKey(request));
        unresolved.forEach((layer) => {
          if (!missing.has(layer)) missing.set(layer, []);
          missing.get(layer).push(request);
        });
      });
      return { found, hiddenKeys, missing };
    },

    /**
     * Read normalized feature state from restoreState.
     * @returns {Array.<{featureId: string, layerId: (string|null)}>} Restore entries.
     * @since 2.40.0
     */
    getRestoreFeatures() {
      const restoreState = this.mapModel.get("restoreState") || {};
      const stateFeatures = restoreState.activeFeatures;
      return normalizeFeatureState(stateFeatures);
    },

    /**
     * Wait for the shared flight to finish before checking layer ranges.
     * Links without coordinates use the first camera height.
     * @param {object|null} destination Camera position from the shared URL
     * @since 0.0.0
     */
    restoreAtDestination(destination) {
      this.clearSession();
      const { mapModel } = this;
      const interactions = mapModel.get("interactions");
      const needsHeight =
        mapModel.heightLimitedLayers.length &&
        !interactions.has("cameraPosition");
      if (!destination && !needsHeight) {
        this.applyRestoreState();
        return;
      }

      const session = this.beginSession(this.getRestoreFeatures());
      session.waitingForArrival = true;
      const complete = () => {
        if (!this.isActiveSession(session)) return;
        this.clearSession();
        this.applyRestoreState();
      };
      if (destination) {
        mapModel.zoomTo({ ...destination, complete, cancel: session.cancel });
      } else {
        session.listener.listenToOnce(
          interactions,
          "change:cameraPosition",
          complete,
        );
      }
    },

    /**
     * Restore shared features from layers in range at the destination.
     * Retry missing features as the layer or its tiles load.
     * @since 2.40.0
     */
    applyRestoreState() {
      if (this.getSession()?.waitingForArrival) return;
      const { mapModel } = this;
      if (!mapModel.shouldSyncUrlState()) {
        this.clearSession();
        return;
      }

      const activeFeatures = this.getRestoreFeatures();
      const selectedFeatures = mapModel.getSelectedFeatures();
      const selected = getFeatureStateFromSelections(selectedFeatures?.models);
      const pending = activeFeatures.filter(
        (request) => !isFeatureResolved(request, selected),
      );
      if (!pending.length) {
        this.clearSession();
        return;
      }

      const enabledLayers = this.getEnabledLayers();
      if (!enabledLayers.length) {
        this.clearSession();
        // Older links without layer IDs can use any layer the viewer shows.
        this.removeRestoreEntries((entry) => !!entry.layerId);
        return;
      }
      const searchableLayers = enabledLayers.filter(
        (layer) => !layer.get("zoomRangeStatus"),
      );
      const { found, hiddenKeys, missing } = this.findFeatureAttributes(
        pending,
        searchableLayers,
      );
      if (hiddenKeys.size) {
        // Removing requests restarts the restore for the remaining features.
        this.removeRestoreEntries((entry) =>
          hiddenKeys.has(getFeatureStateKey(entry)),
        );
        return;
      }
      const layers = [...missing.keys()];
      const canWait = layers.some(
        (layer) =>
          layer.get("status") !== READY_STATUS ||
          typeof layer.waitForFeatureById === "function",
      );
      const existingSession = this.getSession();
      let session;
      if (canWait) {
        // Layers can share a URL ID across categories but need separate listeners.
        session = this.beginSession(
          activeFeatures,
          layers.map((layer) => layer.cid),
        );
      } else {
        this.clearSession();
      }

      if (found.length) {
        mapModel.selectFeatures(
          mergeFeatureSelections(selectedFeatures?.models || [], found),
        );
      }

      if (!session) {
        if (missing.size) mapModel.syncSelectedFeaturesToUrl();
      } else if (session !== existingSession) {
        this.waitForFeatures(missing, () => this.applyRestoreState());
      }
    },

    /**
     * Prepare to select a Viewfinder card's feature. Call complete on
     * arrival if the layer has zoom limits, or immediately otherwise.
     * @param {MapAsset} layer Layer containing the feature
     * @param {string} featureId Feature to select
     * @returns {{complete: Function, cancel: Function}} Callbacks for this flight
     * @since 0.0.0
     */
    prepareCardSelection(layer, featureId) {
      const { mapModel } = this;
      const session = this.beginSession();
      const requests = [{ featureId }];
      const layers = [layer];
      const { cancel, listener } = session;
      listener.listenTo(mapModel.getSelectedFeatures(), "update", cancel);
      listener.listenTo(mapModel, "change:activeVisualizationUrl", cancel);
      listener.listenTo(layer, "change:visible remove", cancel);
      if (layer.compoundLayer) {
        listener.listenTo(layer.compoundLayer, "change:visible remove", cancel);
      }

      const selectIfFound = () => {
        const { found, missing } = this.findFeatureAttributes(requests, layers);
        if (missing.size && layer.waitForFeatureById) return;
        cancel();
        if (found.length) mapModel.selectFeatures(found);
      };

      const complete = () => {
        if (!this.isActiveSession(session)) return;
        if (!layer.isEnabledAtCurrentHeight()) {
          cancel();
          return;
        }
        listener.listenTo(layer, "change:zoomRangeStatus", cancel);
        if (layer.get("status") === READY_STATUS) selectIfFound();
        if (this.isActiveSession(session)) {
          this.waitForFeatures(new Map([[layer, requests]]), selectIfFound);
        }
      };
      return { complete, cancel };
    },

    /**
     * Retry a shared link or Viewfinder lookup when the layer loads.
     * A tileset can be ready before the requested feature's tile loads.
     * @param {Map<MapAsset, object[]>} missing Requests to retry for each layer
     * @param {Function} retry Look for the requested features again
     * @since 0.0.0
     */
    waitForFeatures(missing, retry) {
      const session = this.getSession();
      if (!session) return;
      const { mapModel } = this;
      // Retries only get the time left after the first lookup.
      const now = Date.now();
      if (session.deadline == null) {
        session.deadline = now + mapModel.get("featureRestoreTimeoutMs");
      }
      const timeoutId = setTimeout(session.cancel, session.deadline - now);
      this.addWaiter(() => clearTimeout(timeoutId), session);

      const retryIfActive = () => {
        if (this.isActiveSession(session)) retry();
      };
      const watchTiles = (layer, requests) => {
        if (!this.isActiveSession(session) || !layer.waitForFeatureById) return;
        const selected = getFeatureStateFromSelections(
          mapModel.getSelectedFeatures()?.models || [],
        );
        requests.forEach((request) => {
          if (isFeatureResolved(request, selected)) return;
          this.addWaiter(
            layer.waitForFeatureById(request.featureId, retryIfActive),
            session,
          );
        });
      };

      missing.forEach((requests, layer) => {
        if (layer.get("status") === READY_STATUS || !isObservableLayer(layer)) {
          watchTiles(layer, requests);
          return;
        }

        const onStatus = () => {
          if (layer.get("status") !== READY_STATUS) return;
          session.listener.stopListening(layer, "change:status", onStatus);
          retryIfActive();
          watchTiles(layer, requests);
        };
        session.listener.listenTo(layer, "change:status", onStatus);
      });
    },
  };

  return MapFeatureRestoreController;
});
