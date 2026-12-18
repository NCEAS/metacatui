"use strict";

/**
 * Reads the source attributions for the map export from the Map model, and
 * formats the attribution line that follows them.
 * @module citations
 * @classcategory Models/Maps/Export
 * @since 0.0.0
 */
define(["common/HtmlUtilities", "models/maps/export/exportLayers"], (
  HtmlUtilities,
  getExportLayers,
) => {
  const { htmlToText } = HtmlUtilities;

  /**
   * @typedef {object} Citation
   * @property {string[]} layers The names of the layers that share this text.
   * @property {string} text The attribution text.
   */

  /**
   * @param {MapAsset} layer The layer.
   * @returns {string} The attribution, or the imagery provider's credit when
   * the layer has no attribution of its own.
   */
  function getAttributionText(layer) {
    const attribution = htmlToText(layer.get("attribution"));
    if (attribution) return attribution;
    return htmlToText(layer.getProviderCredit?.());
  }

  /**
   * Gets the attributions of the visible layers. Layers with identical text are
   * grouped.
   * @param {Map} mapModel The map model.
   * @returns {Citation[]} The citations, in layer order.
   */
  function getCitations(mapModel) {
    const byText = new window.Map();
    getExportLayers(mapModel).forEach((layer) => {
      const text = getAttributionText(layer);
      if (!text) return;
      if (!byText.has(text)) byText.set(text, { layers: [], text });
      const name = htmlToText(layer.get("label"));
      const { layers } = byText.get(text);
      if (name && !layers.includes(name)) layers.push(name);
    });
    return Array.from(byText.values());
  }

  /**
   * @param {Citation} citation The citation.
   * @returns {string} e.g. "Layer A, Layer B: attribution text".
   */
  function formatCitation(citation) {
    return citation.layers.length
      ? `${citation.layers.join(", ")}: ${citation.text}`
      : citation.text;
  }

  /**
   * Builds the attribution line shown below the citations, which says where
   * the map was made. It takes plain values rather than reading the app
   * config, so the caller decides where they come from.
   * @param {object} [options] Options.
   * @param {string} [options.repositoryName] The repository's name. Without
   * it there is no attribution.
   * @param {string} [options.appUrl] The URL of the app, without a trailing
   * slash, e.g. "https://example.org/catalog".
   * @param {string} [options.portalName] The name of the portal that contains
   * the map, if any.
   * @param {string} [options.portalLabel] The portal's label, used in its URL.
   * @param {string} [options.portalTerm] The plural term used in portal URLs.
   * Defaults to "portals".
   * @returns {string} The attribution, or an empty string when there is no
   * repository name.
   * @example
   * formatAttribution({
   *   repositoryName: "Arctic Data Center",
   *   appUrl: "https://arcticdata.io/catalog",
   *   portalName: "Permafrost Discovery Gateway",
   *   portalLabel: "pdg",
   * });
   * // "This map was generated in the Arctic Data Center's Permafrost
   * // Discovery Gateway: https://arcticdata.io/catalog/portals/pdg"
   * @since 0.0.0
   */
  function formatAttribution({
    repositoryName,
    appUrl = "",
    portalName,
    portalLabel,
    portalTerm,
  } = {}) {
    if (!repositoryName) return "";
    if (!portalName) {
      return `This map was generated in the ${repositoryName}: ${appUrl}`;
    }
    const url = portalLabel
      ? `${appUrl}/${portalTerm || "portals"}/${portalLabel}`
      : appUrl;
    return `This map was generated in the ${repositoryName}'s ${portalName}: ${url}`;
  }

  getCitations.formatCitation = formatCitation;
  getCitations.formatAttribution = formatAttribution;
  return getCitations;
});
