"use strict";

/**
 * Captures the map as a PNG: renders the map at a higher resolution, crops it
 * to the export frame, and draws the legend, scale bar, north arrow
 * and the white bands below the frame.
 * @module MapExporter
 * @classcategory Views/Maps/Export/Canvas
 * @since 0.0.0
 */
define([
  "common/CanvasTextUtilities",
  "views/maps/export/constants",
  "views/maps/export/canvas/loadLogo",
  "views/maps/export/canvas/layout/ExportLayout",
  "views/maps/export/canvas/layout/FrameLayout",
  "views/maps/export/canvas/layout/PlacementLayout",
  "views/maps/export/canvas/painters/FramePainter",
  "views/maps/export/canvas/painters/CitationsPainter",
  "views/maps/export/waitForSettled",
], (
  CanvasTextUtilities,
  constants,
  loadLogo,
  ExportLayout,
  FrameLayout,
  PlacementLayout,
  FramePainter,
  CitationsPainter,
  waitForSettled,
) => {
  const {
    FONT_FAMILY,
    EXPORT_BACKGROUND_COLOR,
    EXPORT_RESOLUTION_MULTIPLIER,
    EXPORT_MAX_RETRIES,
    EXPORT_RETRY_FACTOR,
  } = constants;

  /**
   * Creates the error that an aborted export rejects with.
   * @returns {DOMException} An `AbortError`.
   */
  const abortError = () => new DOMException("Aborted", "AbortError");

  /**
   * Encodes the canvas, then frees it. The encoder cannot be interrupted, so
   * an abort rejects at once and the canvas is freed when encoding finishes.
   * @param {HTMLCanvasElement} canvas The canvas.
   * @param {AbortSignal} [signal] Aborts the wait.
   * @returns {Promise<Blob|null>} The PNG.
   */
  const encodePng = (canvas, signal) =>
    new Promise((resolve, reject) => {
      const release = () => {
        // eslint-disable-next-line no-param-reassign
        canvas.width = 0;
        // eslint-disable-next-line no-param-reassign
        canvas.height = 0;
      };
      if (signal?.aborted) {
        release();
        reject(abortError());
        return;
      }
      const onAbort = () => reject(abortError());
      signal?.addEventListener("abort", onAbort, { once: true });
      canvas.toBlob((blob) => {
        signal?.removeEventListener("abort", onAbort);
        release();
        resolve(blob);
      }, "image/png");
    });

  /**
   * @typedef {object} ExportResult
   * @property {Blob} blob The PNG.
   * @property {number} width The image width, in pixels.
   * @property {number} height The image height, in pixels.
   * @property {number} scale The factor the resolution was multiplied by.
   * @property {boolean} reducedResolution True if the factor is lower than
   * requested, because of memory limits.
   * @property {boolean} settled False if the map was still loading data when
   * the time limit was reached, or if a visible layer failed to load.
   * @property {number} failedLayers How many visible layers failed to load.
   * @property {boolean} scaleBarShown False if the scale could not be
   * determined, so the scale bar was left out.
   */

  /**
   * Renders and draws one image.
   * @param {object} options See {@link exportMap}.
   * @param {number} multiplier The preferred resolution factor.
   * @param {Function} measure The `measure` function.
   * @param {HTMLImageElement|null} logo The logo, if any.
   * @param {function(number): void} onScale Called with the resolution factor
   * in use, so that the caller knows it if this rejects.
   * @returns {Promise<object>} The blob and image details.
   */
  async function captureOnce(options, multiplier, measure, logo, onScale) {
    const { surface, model, frame, signal, onStatus } = options;
    const wait = () => options.waitForSettled(surface, model, { signal });
    const container = surface.getViewportSize();
    const baseRatio = surface.getPixelRatio();
    const limits = surface.getRenderLimits();

    // Imagery credits and palette ranges can arrive while layers load, so the
    // content is read again after each wait.
    const computeLayout = () => {
      const content = options.getContent ? options.getContent() : options;
      return ExportLayout.compute({
        frame,
        entries: content.entries,
        citations: content.citations,
        measure,
        logo,
        attribution: content.attribution,
      });
    };
    const chooseScale = (layout) =>
      FrameLayout.computeResolutionScale({
        desired: multiplier,
        baseRatio,
        container,
        frame,
        extraHeight: layout.extraHeight,
        limits,
      }).scale;

    // The preview's own tiles load first, at the resolution already on screen.
    onStatus("loadingPreview");
    await wait();
    if (signal?.aborted) throw abortError();

    let scale = chooseScale(computeLayout());
    onScale(scale);
    surface.setResolutionScale(scale);
    onStatus("loadingDetail");
    const { settled, failedLayers = 0 } = await wait();
    if (signal?.aborted) throw abortError();
    onStatus("rendering");

    // Taller bands can leave less room for resolution; shorter ones are not
    // worth another wait.
    const layout = computeLayout();
    const finalScale = Math.min(scale, chooseScale(layout));
    if (finalScale < scale) {
      scale = finalScale;
      onScale(scale);
      surface.setResolutionScale(scale);
    }

    const { scaleBar, northArrow } = PlacementLayout.placeForView({
      frame,
      layout,
      metersPerPixel: surface.getMetersPerPixel(
        PlacementLayout.scaleAnchor(frame),
      ),
      measure,
    });
    const northRotation = -surface.getHeading();

    const out = document.createElement("canvas");
    let drawn = false;
    surface.captureFrame((source) => {
      if (!source.width || !source.height) return;
      const crop = FrameLayout.computeCrop({
        frame,
        container,
        canvas: { width: source.width, height: source.height },
      });
      const s = crop.sw / frame.width;
      out.width = crop.sw;
      out.height = crop.sh + Math.round(layout.extraHeight * s);
      const ctx = out.getContext("2d");
      ctx.fillStyle = EXPORT_BACKGROUND_COLOR;
      ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(
        source,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        0,
        0,
        crop.sw,
        crop.sh,
      );

      ctx.save();
      ctx.scale(s, s);
      FramePainter.paintFrame(ctx, {
        layout,
        scaleBar,
        northArrow,
        northRotation,
      });
      CitationsPainter.paintLegendBand(ctx, layout.overflowBand, frame.width);
      CitationsPainter.paintCitations(ctx, layout.citationsBand, frame.width);
      ctx.restore();
      drawn = true;
    });
    if (!drawn) throw new Error("The map could not be rendered.");

    const { width, height } = out;
    const blob = await encodePng(out, signal);
    if (!blob) throw new Error("The image could not be created.");
    return {
      blob,
      width,
      height,
      scale,
      settled,
      failedLayers,
      scaleBarShown: Boolean(scaleBar),
    };
  }

  /**
   * Exports the map as a PNG. The scene is rendered at up to
   * `EXPORT_RESOLUTION_MULTIPLIER` times its on-screen resolution, less if
   * the GPU or memory limits require. If rendering fails, it is retried at a
   * lower resolution: 75% of the last, or less if the surface reports a
   * lower scale it can draw (`maxResolutionScale` on the error). The map's
   * resolution and render loop settings are always restored.
   * @param {object} options Options.
   * @param {ExportSurface} options.surface The map.
   * @param {Map} [options.model] The map model, whose layers are checked
   * while waiting for the map to load.
   * @param {object} options.frame The frame (`left`, `top`, `width` and
   * `height`), in CSS pixels relative to the map's top left.
   * @param {LegendEntry[]} options.entries The legend entries.
   * @param {string[]} options.citations The citations, one string each.
   * @param {string} [options.attribution] The text below the citations.
   * @param {Function} [options.getContent] Returns `{entries, citations,
   * attribution}`. Called again after the map has loaded, so it replaces
   * those options.
   * @param {HTMLImageElement|null} [options.logo] The logo, or null for none.
   * Loaded from `portalModel` here when omitted.
   * @param {Portal} [options.portalModel] The portal whose logo is used.
   * @param {AbortSignal} [options.signal] Aborts the export.
   * @param {function(string): void} [options.onStatus] Called with
   * "loadingPreview", "loadingDetail" and "rendering".
   * @param {Function} [options.waitForSettled] Replaces
   * {@link module:waitForSettled}, for testing.
   * @returns {Promise<ExportResult>} The image. Rejects with an AbortError if
   * aborted.
   */
  async function exportMap(options) {
    const opts = { onStatus: () => {}, waitForSettled, ...options };
    const { surface } = opts;
    const desired = EXPORT_RESOLUTION_MULTIPLIER;

    const measure = CanvasTextUtilities.createMeasurer(
      document.createElement("canvas").getContext("2d"),
      FONT_FAMILY,
    );
    const logo =
      opts.logo !== undefined
        ? opts.logo
        : await loadLogo(opts.signal, opts.portalModel);

    let multiplier = desired;
    let lastError = null;
    for (let attempt = 0; attempt <= EXPORT_MAX_RETRIES; attempt += 1) {
      let scale = multiplier;
      const restoreRenderLoop = surface.guardRenderLoop();
      try {
        // eslint-disable-next-line no-await-in-loop
        const result = await captureOnce(
          opts,
          multiplier,
          measure,
          logo,
          (s) => {
            scale = s;
          },
        );
        return { ...result, reducedResolution: result.scale < desired };
      } catch (error) {
        if (error?.name === "AbortError") throw error;
        lastError = error;
        // A surface that knows the largest scale it can draw says so.
        multiplier = Math.min(
          scale * EXPORT_RETRY_FACTOR,
          error?.maxResolutionScale ?? Infinity,
        );
      } finally {
        surface.setResolutionScale(1);
        // eslint-disable-next-line no-await-in-loop
        await restoreRenderLoop();
      }
    }
    throw lastError;
  }

  return { exportMap };
});
