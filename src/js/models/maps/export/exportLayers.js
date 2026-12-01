"use strict";

/**
 * Finds the layers whose content belongs in the map export.
 * @module exportLayers
 * @classcategory Models/Maps/Export
 * @since 0.0.0
 */
define([], () => {
  /**
   * @param {Map} mapModel The map model.
   * @returns {MapAsset[]} The layers that are shown in the map: visible, with
   * an opacity above zero, and not temporarily hidden. In legend order.
   */
  function getExportLayers(mapModel) {
    const layers =
      typeof mapModel.getAllLayers === "function"
        ? mapModel.getAllLayers()
        : mapModel.get("allLayers")?.models || [];
    return layers.filter((layer) => layer.isVisible());
  }

  return getExportLayers;
});
