"use strict";

/**
 * Loads the logo for the citations band.
 * @module loadLogo
 * @classcategory Views/Maps/Export/Canvas
 * @since 0.0.0
 */
define(["views/maps/export/constants"], (constants) => {
  /**
   * @param {AbortSignal} [signal] Rejects with an AbortError when aborted.
   * @returns {Promise<HTMLImageElement|null>} The logo, or null if it fails to
   * load.
   */
  function loadLogo(signal) {
    return new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      const image = new Image();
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
      image.src = `${MetacatUI.root}${constants.EXPORT_LOGO_PATH}`;
    });
  }

  return loadLogo;
});
