"use strict";

/**
 * Loads the portal logo for the citations band.
 * @module loadLogo
 * @classcategory Views/Maps/Export/Canvas
 * @since 0.0.0
 */
define([], () => {
  /**
   * @param {AbortSignal} [signal] Rejects with an AbortError when aborted.
   * @param {Portal} [portalModel] The portal whose logo is loaded.
   * @returns {Promise<HTMLImageElement|null>} The logo, or null if the portal
   * has none or it fails to load.
   */
  function loadLogo(signal, portalModel) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      const url = portalModel?.get("logo")?.get("imageURL");
      if (!url) {
        resolve(null);
        return;
      }
      const image = new Image();
      // Without CORS access the canvas would be tainted and could not be saved.
      image.crossOrigin = "anonymous";
      const abort = () => {
        image.onload = null;
        image.onerror = null;
        image.src = "";
        reject(new DOMException("Aborted", "AbortError"));
      };
      const settle = (value) => {
        signal?.removeEventListener("abort", abort);
        resolve(value);
      };
      image.onload = () => settle(image);
      image.onerror = () => settle(null);
      signal?.addEventListener("abort", abort, { once: true });
      image.src = url;
    });
  }

  return loadLogo;
});
