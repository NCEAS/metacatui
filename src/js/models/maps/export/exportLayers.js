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
   * an opacity above zero, and not temporarily hidden. In legend order, then
   * the active terrain, if shown. Only the first terrain is rendered, and it is
   * not part of `getAllLayers()`.
   */
  function getExportLayers(mapModel) {
    const layers = (
      typeof mapModel.getAllLayers === "function"
        ? mapModel.getAllLayers()
        : mapModel.get("allLayers")?.models || []
    ).filter((layer) => layer.isVisible());
    const terrain = mapModel.get?.("terrains")?.first?.();
    if (terrain?.isVisible()) layers.push(terrain);
    return layers;
  }

  return getExportLayers;
});
