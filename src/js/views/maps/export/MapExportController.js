"use strict";

define([
  "underscore",
  "backbone",
  "views/maps/export/constants",
  "views/maps/export/canvas/layout/FrameLayout",
  "views/maps/export/canvas/MapExporter",
  "views/maps/export/ExportOverlayView",
  "views/maps/export/HeadingDrag",
  "views/maps/export/surface/ExportSurface",
  "models/maps/export/citations",
], (
  _,
  Backbone,
  constants,
  FrameLayout,
  MapExporter,
  ExportOverlayView,
  HeadingDrag,
  ExportSurface,
  getCitations,
) => {
  const EXPORT_MODE_CLASS = "map-view--export-mode";
  const SECTION_KEY = "export";

  const MESSAGES = {
    tooSmall:
      "The map area is too small to export. Make the window larger or close other panels.",
    /**
     * Builds the notice for legend layers that did not fit.
     * @param {number} count The number of layers listed below the map.
     * @returns {string} The notice.
     * @since 0.0.0
     */
    overflow: (count) =>
      count === 1
        ? "1 layer did not fit in the legend. It will be listed below the map."
        : `${count} layers did not fit in the legend. They will be listed below the map.`,
    noScale:
      "The scale bar will be left out, because the scale cannot be determined for this view.",
    reduced:
      "The resolution will be reduced to fit within this device's memory limits.",
    loadingPreview: "Waiting for preview tiles\u2026",
    loadingDetail: "Loading higher resolution data\u2026",
    rendering: "Creating the image\u2026",
    canceled: "Export canceled.",
    /**
     * Builds the message shown after a complete image is saved. The browser
     * does not report whether the download worked, so it does not claim it.
     * @param {string} fileName The name of the file.
     * @returns {string} The message.
     * @since 0.0.0
     */
    saved: (fileName) => `Created ${fileName}.`,
    resized:
      "The map was resized while the image was being created, so the export was canceled. Try again.",
    incomplete:
      "The map was still loading when this image was saved, so parts of it may be missing. Wait for the map to finish loading, then save again.",
    layersFailed:
      "Some layers could not be loaded, so they are missing from the saved image, although they may still be listed in the legend or citations.",
    failed:
      "The map could not be exported. Try zooming out, or making the window smaller, then try again.",
  };

  /**
   * Creates a file name like "map-export-20250131-142501.png".
   * @param {Date} [date] The date to use.
   * @returns {string} The file name.
   * @since 0.0.0
   */
  function makeFileName(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    const day = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
    const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
    return `map-export-${day}-${time}.png`;
  }

  /**
   * How long to keep an image's object URL after it is no longer offered, so
   * that a download that has just started can finish reading it.
   */
  const REVOKE_DELAY_MS = 10000;

  /**
   * Starts downloading a URL as a file. The browser does not report whether
   * the download started or was blocked.
   * @param {string} url The URL, usually an object URL.
   * @param {string} fileName The file name.
   * @since 0.0.0
   */
  function downloadUrl(url, fileName) {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /**
   * @param {object} frame A frame, with a `width` and `height`.
   * @returns {boolean} True when the frame is too small to export.
   * @since 0.0.0
   */
  function isTooSmall(frame) {
    return (
      frame.width < constants.EXPORT_MIN_FRAME_PX ||
      frame.height < constants.EXPORT_MIN_FRAME_PX / 2
    );
  }

  /**
   * @param {object} a A frame.
   * @param {object} b A frame.
   * @returns {boolean} True when the frames differ by less than a pixel.
   * @since 0.0.0
   */
  function isSameFrame(a, b) {
    return ["left", "top", "width", "height"].every(
      (key) => Math.abs(a[key] - b[key]) < 1,
    );
  }

  /**
   * Input types that are typed into or open a picker, so may use Escape (e.g.
   * to close search suggestions). Checkboxes, buttons and the like do not.
   */
  const TEXT_INPUT_TYPES = [
    "text",
    "search",
    "email",
    "url",
    "tel",
    "password",
    "number",
    "date",
    "datetime-local",
    "month",
    "time",
    "week",
  ];

  /**
   * @param {Element} el An element.
   * @returns {boolean} True when the element is a field that is typed into
   * or opens a picker.
   * @since 0.0.0
   */
  function isTextEntry(el) {
    if (el instanceof HTMLInputElement) {
      return TEXT_INPUT_TYPES.includes(el.type);
    }
    return el.matches("textarea, select") || el.isContentEditable;
  }

  /**
   * @param {KeyboardEvent} event A keydown event.
   * @param {HTMLElement} rootEl The map view's element.
   * @returns {boolean} True when the key is for another control: one that has
   * already handled it, a text field (e.g. to close search suggestions), or a
   * dialog outside the map (e.g. a modal opened over the portal).
   * @since 0.0.0
   */
  function isKeyForOtherControl(event, rootEl) {
    if (event.defaultPrevented) return true;
    const { target } = event;
    if (!(target instanceof Element)) return false;
    if (isTextEntry(target)) return true;
    const dialog = target.closest(
      "dialog, [role='dialog'], [role='alertdialog'], .modal",
    );
    return Boolean(dialog && !rootEl?.contains(dialog));
  }

  /**
   * @class MapExportController
   * @classdesc Runs the "Export Map" tool. When the toolbar's export section is
   * pinned, it puts the map in export mode: the camera is locked to a top-down
   * view, a dashed frame and a preview of the legend, scale bar and north arrow
   * are shown over the map, and the other toolbar panels are replaced by the
   * export panel. It then creates the PNG when the user clicks Save, starts the
   * download, and keeps the image available from a "Download again" link in
   * the panel, in case the browser blocked the download. Export mode ends on
   * Escape or the panel's close (X) button.
   *
   * States: "idle" (not exporting), "active" (the user is positioning the map)
   * and "capturing" (the image is being created; the map and the toolbar are
   * locked; the mask's Cancel button or Escape aborts the capture, and the
   * panel's close button leaves export mode).
   * @classcategory Views/Maps/Export
   * @name MapExportController
   * @since 0.0.0
   */
  class MapExportController {
    /**
     * @param {object} options Options.
     * @param {Map} options.model The Map model.
     * @param {ToolbarView} options.toolbar The rendered toolbar, which must
     * have an export section.
     * @param {ExportSurface} options.surface The map, through the export
     * interface (see {@link MapWidgetContainerView#getExportSurface}).
     * @param {HTMLElement} options.rootEl The map view's element, which gets
     * the export mode class.
     * @param {Portal} [options.portalModel] The portal that contains the map,
     * which provides the logo and name shown on the export.
     * @param {object} [options.repository] The repository the app belongs to,
     * for the attribution line on the export. Without a `name` there is no
     * attribution.
     * @param {string} [options.repository.name] The repository's name.
     * @param {string} [options.repository.url] The URL of the app, without a
     * trailing slash.
     * @param {string} [options.repository.portalTerm] The plural term used in
     * portal URLs, e.g. "portals".
     * @param {object} [options.exporter] Replaces `MapExporter`, for testing.
     * @param {function(string, string): void} [options.downloadUrl] Replaces
     * the function that starts the download from the image's object URL and
     * file name, for testing.
     */
    constructor(options) {
      this.model = options.model;
      this.toolbar = options.toolbar;
      this.surface = ExportSurface.assertSurface(options.surface);
      this.rootEl = options.rootEl;
      this.portalModel = options.portalModel;
      this.repository = options.repository || {};
      this.exporter = options.exporter || MapExporter;
      this.downloadUrl = options.downloadUrl || downloadUrl;
      this.state = "idle";
      this.overlay = null;
      this.frame = null;
      this.abortController = null;
      this.removeHeadingDrag = null;
      this.imageUrl = null;

      this.panel = this.toolbar.getSectionByKey(SECTION_KEY)?.sectionView;

      this.handleKeydown = (event) => {
        if (event.key !== "Escape") return;
        if (isKeyForOtherControl(event, this.rootEl)) return;
        this.cancel();
      };
      this.handleResize = _.debounce(() => this.updateFrame(), 100);

      this.listenTo(this.toolbar, "toolbar:sectionPinned", (key) => {
        if (key === SECTION_KEY) this.enter();
      });
      this.listenTo(this.toolbar, "toolbar:sectionReleased", (key) => {
        if (key === SECTION_KEY) this.exit();
      });
      if (this.panel) {
        this.listenTo(this.panel, "save", this.save);
        this.listenTo(this.panel, "close", this.exit);
      }
    }

    /**
     * @returns {boolean} True when the map is in export mode.
     */
    isActive() {
      return this.state !== "idle";
    }

    /**
     * Put the map in export mode.
     */
    enter() {
      const { surface } = this;
      if (this.state !== "idle" || surface.isClosed()) return;
      this.state = "active";
      this.rootEl.classList.add(EXPORT_MODE_CLASS);
      this.interactions = this.model.get("interactions");
      this.interactions?.disableFeatureInteraction();
      this.interactions?.set("layerDetailsDisabled", true);
      if (surface.capabilities.topDown) surface.enterTopDown();
      if (surface.capabilities.heading) {
        this.removeHeadingDrag = HeadingDrag.bindHeadingDrag(surface, {
          isEnabled: () => this.state === "active",
        });
      }

      this.overlay = new ExportOverlayView({
        model: this.model,
        surface,
        portalModel: this.portalModel,
        attribution: this.getAttribution(),
      });
      this.overlay.render();
      surface.el.appendChild(this.overlay.el);
      this.listenTo(this.overlay, "summary", () => this.updatePanel());
      this.listenTo(this.overlay, "cancel", this.cancel);

      document.addEventListener("keydown", this.handleKeydown);
      window.addEventListener("resize", this.handleResize);
      if (typeof ResizeObserver === "function") {
        this.resizeObserver = new ResizeObserver(() => this.handleResize());
        this.resizeObserver.observe(surface.el);
        if (this.toolbar.contentContainer) {
          this.resizeObserver.observe(this.toolbar.contentContainer);
        }
      }

      this.panel?.setStatus("");
      this.updateFrame();
      this.overlay.start();
      // The links stay fully visible while one of them has focus.
      this.panel?.focus?.();
    }

    /**
     * @returns {string} The line below the citations that names the
     * repository and, for a portal map, the portal and its URL. Empty when
     * the repository has no name.
     * @since 0.0.0
     */
    getAttribution() {
      const { repository, portalModel } = this;
      return getCitations.formatAttribution({
        repositoryName: repository.name,
        appUrl: repository.url,
        portalTerm: repository.portalTerm,
        portalName: portalModel?.get("name"),
        portalLabel: portalModel?.get("label"),
      });
    }

    /**
     * Take the map out of export mode, and release the toolbar section.
     */
    exit() {
      if (this.state === "idle") return;
      this.abortController?.abort();
      this.abortController = null;
      this.state = "idle";

      document.removeEventListener("keydown", this.handleKeydown);
      window.removeEventListener("resize", this.handleResize);
      this.handleResize.cancel?.();
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;

      if (this.overlay) {
        this.stopListening(this.overlay);
        this.overlay.onClose();
        this.overlay = null;
      }
      this.setInert(false);
      this.removeHeadingDrag?.();
      this.removeHeadingDrag = null;
      this.surface.setCameraInputsEnabled(true);
      if (this.surface.capabilities.topDown) this.surface.exitTopDown();
      this.rootEl.classList.remove(EXPORT_MODE_CLASS);
      this.interactions?.enableFeatureInteraction();
      this.interactions?.set("layerDetailsDisabled", false);
      this.interactions = null;
      this.panel?.setStatus("");
      this.releaseImage();
      this.toolbar.releaseSection(SECTION_KEY);
      this.surface.requestRender();
    }

    /**
     * Offer a saved image: keep its object URL, and show the "Download it
     * again" link in the panel.
     * @param {Blob} blob The image.
     * @param {string} fileName The file name.
     * @returns {string} The object URL.
     * @since 0.0.0
     */
    offerImage(blob, fileName) {
      this.releaseImage();
      const url = URL.createObjectURL(blob);
      this.imageUrl = url;
      this.panel?.setDownload({ url, fileName });
      return url;
    }

    /**
     * Stop offering the saved image, if there is one: hide the link and
     * revoke the object URL after a delay.
     * @since 0.0.0
     */
    releaseImage() {
      this.panel?.setDownload(null);
      const url = this.imageUrl;
      if (!url) return;
      this.imageUrl = null;
      setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
    }

    /**
     * Escape, or the Cancel button on the mask. Aborts the image if one is
     * being created, and otherwise leaves export mode.
     */
    cancel() {
      if (this.state === "capturing") {
        this.abortController?.abort();
      } else {
        this.exit();
      }
    }

    /**
     * Find the part of the map that is not covered by the toolbar.
     * @returns {{left: number, top: number, width: number, height: number}}
     * The frame, in CSS pixels relative to the map's top left corner.
     */
    getFrame() {
      const canvasRect = this.surface.getViewportRect();
      const sidebar = this.toolbar.contentContainer;
      const sidebarRect = sidebar?.offsetParent
        ? sidebar.getBoundingClientRect()
        : null;
      return FrameLayout.computeFrameRect(sidebarRect, canvasRect);
    }

    /**
     * Recompute the frame, e.g. after the window was resized.
     */
    updateFrame() {
      if (!this.overlay) return;
      const frame = this.getFrame();
      if (this.state === "capturing") {
        // The image is being made for the old frame.
        if (!isSameFrame(frame, this.frame)) {
          this.resizedDuringCapture = true;
          this.abortController?.abort();
        }
        return;
      }
      this.frame = frame;
      this.overlay.setFrame(this.frame);
      this.updatePanel();
    }

    /**
     * Update the export panel with the image size, and with anything the user
     * should know about.
     */
    updatePanel() {
      if (!this.panel || !this.overlay || !this.frame) return;
      if (this.state === "capturing") return;
      const { surface } = this;
      const summary = this.overlay.summary || {};
      const tooSmall = isTooSmall(this.frame);
      const resolution = FrameLayout.computeResolutionScale({
        desired: constants.EXPORT_RESOLUTION_MULTIPLIER,
        baseRatio: surface.getPixelRatio(),
        container: surface.getViewportSize(),
        frame: this.frame,
        extraHeight: summary.extraHeight || 0,
        limits: surface.getRenderLimits(),
      });

      const notices = [];
      if (tooSmall) notices.push(MESSAGES.tooSmall);
      if (summary.overflowCount) {
        notices.push(MESSAGES.overflow(summary.overflowCount));
      }
      if (summary.scaleBarShown === false) notices.push(MESSAGES.noScale);
      if (resolution.reduced) notices.push(MESSAGES.reduced);

      this.panel.setOutputSize(
        tooSmall
          ? null
          : { width: resolution.outputWidth, height: resolution.outputHeight },
      );
      this.panel.setNotices(notices);
      this.panel.setSaveEnabled(!tooSmall);
    }

    /**
     * Make the toolbar, other than the export panel, ignore the user.
     * @param {boolean} inert True to block the toolbar.
     */
    setInert(inert) {
      const { toolbar } = this;
      toolbar.linksContainer?.toggleAttribute("inert", inert);
      toolbar.sectionElements.forEach((section) => {
        if (section.key !== SECTION_KEY) {
          section.contentEl?.toggleAttribute("inert", inert);
        }
      });
    }

    /**
     * Create the image and download it. Export mode stays on afterwards, with
     * the image offered again from the panel (see {@link MapExportController#offerImage}).
     * @returns {Promise<void>} Resolves when the export has finished or has
     * been canceled. Never rejects; errors are shown in the export panel.
     */
    async save() {
      if (this.state !== "active") return;
      const frame = this.getFrame();
      if (isTooSmall(frame)) return;

      this.state = "capturing";
      this.frame = frame;
      this.resizedDuringCapture = false;
      const abortController = new AbortController();
      this.abortController = abortController;
      const { overlay, panel } = this;

      // Read before Save is disabled, which can drop focus from the button.
      const focusBefore = document.activeElement;
      overlay.stop();
      this.releaseImage();
      panel?.setSaveEnabled(false);
      panel?.setStatus(MESSAGES.loadingPreview);
      overlay.showMask(MESSAGES.loadingPreview, { returnFocusTo: focusBefore });
      this.surface.setCameraInputsEnabled(false);
      this.setInert(true);

      let result = null;
      try {
        const content = overlay.getContent();
        result = await this.exporter.exportMap({
          surface: this.surface,
          model: this.model,
          frame,
          entries: content.entries,
          citations: content.citations,
          logo: content.logo,
          attribution: content.attribution,
          portalModel: this.portalModel,
          getContent: () => overlay.getContent(),
          signal: abortController.signal,
          onStatus: (status) => {
            const message = MESSAGES[status];
            if (!message) return;
            overlay.showMask(message);
            panel?.setStatus(message);
          },
        });
        // Recheck now, since the debounced resize handler may not have run yet.
        this.updateFrame();
        if (abortController.signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
      } catch (error) {
        if (error?.name === "AbortError") {
          result = null;
          panel?.setStatus(
            this.resizedDuringCapture ? MESSAGES.resized : MESSAGES.canceled,
          );
        } else {
          // eslint-disable-next-line no-console
          console.error("Failed to export the map.", error);
          panel?.setStatus(MESSAGES.failed, { isError: true });
        }
      }

      // The user may have left export mode while the image was being created.
      if (
        this.state !== "capturing" ||
        this.abortController !== abortController
      ) {
        return;
      }
      this.abortController = null;
      this.state = "active";
      overlay.hideMask({ restoreFocus: false });
      this.surface.setCameraInputsEnabled(true);
      this.setInert(false);
      overlay.start();
      // The frame may have changed while the image was being created.
      this.updateFrame();
      // Save can still be disabled after the update, so fall back to the
      // close button.
      overlay.restoreFocus(panel?.getCloseButton());

      if (!result) return;
      const fileName = makeFileName();
      this.downloadUrl(this.offerImage(result.blob, fileName), fileName);
      if (result.settled) {
        panel?.setStatus(MESSAGES.saved(fileName));
      } else {
        // The user can retry once the map has loaded.
        panel?.setStatus(
          result.failedLayers ? MESSAGES.layersFailed : MESSAGES.incomplete,
          { isError: true },
        );
      }
    }

    /**
     * Leave export mode and stop listening.
     */
    onClose() {
      this.exit();
      this.stopListening();
    }
  }

  Object.assign(MapExportController.prototype, Backbone.Events);

  return MapExportController;
});
