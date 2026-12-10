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
   * @returns {MapAsset[]} All the layers, shown or not, excluding terrains.
   */
  function getAllLayers(mapModel) {
    return typeof mapModel.getAllLayers === "function"
      ? mapModel.getAllLayers()
      : mapModel.get("allLayers")?.models || [];
  }

  /**
   * @param {Map} mapModel The map model.
   * @returns {MapAsset|undefined} The active terrain. Only the first terrain
   * is rendered, and it is not part of `getAllLayers()`.
   */
  function getTerrain(mapModel) {
    return mapModel.get?.("terrains")?.first?.();
  }

  /**
   * @param {Map} mapModel The map model.
   * @returns {MapAsset[]} The layers that are shown in the map: visible, with
   * an opacity above zero, and not temporarily hidden. In legend order, then
   * the active terrain, if shown.
   */
  function getExportLayers(mapModel) {
    const layers = getAllLayers(mapModel).filter((layer) => layer.isVisible());
    const terrain = getTerrain(mapModel);
    if (terrain?.isVisible()) layers.push(terrain);
    return layers;
  }

  /**
   * @param {Map} mapModel The map model.
   * @returns {MapAsset[]} The shown layers, and the terrain, that are still
   * loading. A layer is only added to the map once it has loaded, so these
   * are not drawn yet.
   */
  getExportLayers.getLoadingLayers = (mapModel) =>
    getExportLayers(mapModel).filter(
      (layer) => layer.get("status") === "loading",
    );

  /**
   * @param {Map} mapModel The map model.
   * @returns {MapAsset[]} The layers, and the terrain, that failed to load
   * while they are meant to be shown. They are never added to the map, so
   * they are missing from the export. A failed layer is switched off, so it
   * only counts once the user switches it back on. The terrain has no
   * switch, so its visibility before the error is used.
   */
  getExportLayers.getFailedLayers = (mapModel) => {
    const failed = getAllLayers(mapModel).filter(
      (layer) => layer.get("status") === "error" && layer.isVisible(),
    );
    const terrain = getTerrain(mapModel);
    if (
      terrain?.get("status") === "error" &&
      terrain.get("visibilityBeforeError") === true
    ) {
      failed.push(terrain);
    }
    return failed;
  };

  return getExportLayers;
});
