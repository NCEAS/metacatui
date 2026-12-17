"use strict";

define(["backbone"], (Backbone) => {
  const BLOCK = "export-panel";

  const TEMPLATE = `
    <div class="${BLOCK}__header">
      <div class="${BLOCK}__title-group">
        <i class="icon-camera ${BLOCK}__icon"></i>
        <h3 class="${BLOCK}__title">Export map</h3>
      </div>
      <button class="map-view__button ${BLOCK}__close-button" type="button" data-action="close" aria-label="Close export" title="Close export">
        <i class="icon-remove"></i>
      </button>
    </div>
    <p class="${BLOCK}__instructions">
      Pan and zoom to position the map inside the dashed frame. Right-click and drag, or Ctrl-click and drag, to rotate it.
      Resize your browser window to adjust the size of the frame. The legend, scale bar and north arrow shown will be in
      the saved PNG. Data citations will be appended beneath the map.
    </p>
    <p class="${BLOCK}__details" data-role="details"></p>
    <ul class="${BLOCK}__notices" data-role="notices" hidden></ul>
    <p class="${BLOCK}__status" data-role="status" role="status" aria-live="polite"></p>
    <p class="${BLOCK}__download" data-role="download" aria-live="polite" hidden></p>
    <div class="${BLOCK}__actions">
      <button class="map-view__button map-view__button--active ${BLOCK}__button ${BLOCK}__save" type="button" data-action="save">Save PNG</button>
    </div>`;

  /**
   * @class ExportPanelView
   * @classdesc The panel that is docked at the bottom of the map toolbar while the
   * map is being exported. It explains how to position the map, reports the size
   * of the image and anything that will be left out or reduced, and has the Save
   * button and a close (X) button. After a save it offers a link to download
   * the image again, in case the browser blocked the automatic download. It
   * does not change the map; the
   * {@link MapExportController} listens to its events.
   * @classcategory Views/Maps/Export
   * @name ExportPanelView
   * @augments Backbone.View
   * @screenshot views/maps/export/ExportPanelView.png
   * @since 0.0.0
   * @constructs
   * @fires ExportPanelView#save
   * @fires ExportPanelView#close
   */
  const ExportPanelView = Backbone.View.extend(
    /** @lends ExportPanelView.prototype */ {
      /**
       * The type of View this is
       * @type {string}
       */
      type: "ExportPanelView",

      /**
       * The HTML classes to use for this view's element
       * @type {string}
       */
      className: BLOCK,

      /** @inheritdoc */
      events: {
        "click [data-action='save']": "handleSave",
        "click [data-action='close']": "handleClose",
      },

      /**
       * Renders this view
       * @returns {ExportPanelView} Returns the rendered view
       */
      render() {
        this.el.innerHTML = TEMPLATE;
        return this;
      },

      /**
       * Moves keyboard focus to the panel, so that it leaves the toolbar link
       * that was used to open it.
       */
      focus() {
        this.el.setAttribute("tabindex", "-1");
        this.el.focus({ preventScroll: true });
      },

      /**
       * @param {string} role The value of the element's data-role attribute.
       * @returns {HTMLElement|null} The element.
       */
      getPart(role) {
        return this.el.querySelector(`[data-role='${role}']`);
      },

      /**
       * @returns {HTMLButtonElement|null} The Save button.
       */
      getSaveButton() {
        return this.el.querySelector("[data-action='save']");
      },

      /**
       * @returns {HTMLButtonElement|null} The close (X) button.
       */
      getCloseButton() {
        return this.el.querySelector(`.${BLOCK}__close-button`);
      },

      /**
       * Show the size of the image that will be saved.
       * @param {{width: number, height: number}|null} size The size in pixels,
       * or null when it is not known.
       */
      setOutputSize(size) {
        const el = this.getPart("details");
        if (!el) return;
        el.textContent = size
          ? `Image size: ${size.width.toLocaleString()} \u00d7 ${size.height.toLocaleString()} px`
          : "";
      },

      /**
       * Show things the user should know about, such as layers that did not fit
       * in the legend.
       * @param {string[]} messages The messages. Pass none to hide the list.
       */
      setNotices(messages) {
        const list = this.getPart("notices");
        if (!list) return;
        list.replaceChildren(
          ...messages.map((message) => {
            const item = document.createElement("li");
            item.textContent = message;
            return item;
          }),
        );
        list.hidden = messages.length === 0;
      },

      /**
       * Show progress or an error message. The message is announced by screen
       * readers.
       * @param {string} message The message. Pass an empty string to clear it.
       * @param {object} [options] Options.
       * @param {boolean} [options.isError] True to style the message as an error.
       */
      setStatus(message, { isError = false } = {}) {
        const el = this.getPart("status");
        if (!el) return;
        el.textContent = message;
        el.classList.toggle(`${BLOCK}__status--error`, isError);
      },

      /**
       * Show or hide the link that downloads the saved image again. The browser
       * gives no sign of whether the automatic download worked, so the link is
       * there for when it was blocked. Clicking it is a direct user action,
       * which browsers allow.
       * @param {{url: string, fileName: string}|null} download The object URL
       * and file name of the image, or null to hide the link.
       * @since 0.0.0
       */
      setDownload(download) {
        const row = this.getPart("download");
        if (!row) return;
        row.hidden = !download;
        if (!download) {
          row.replaceChildren();
          return;
        }
        const link = document.createElement("a");
        link.className = `${BLOCK}__download-link`;
        link.dataset.role = "download-link";
        link.href = download.url;
        link.download = download.fileName;
        link.textContent = "Download it again";
        // Filled in after the row is shown, so screen readers announce it.
        row.replaceChildren("Didn\u2019t get the file? ", link);
      },

      /**
       * Enable or disable the Save button.
       * @param {boolean} enabled Whether the button is enabled.
       */
      setSaveEnabled(enabled) {
        const button = this.getSaveButton();
        if (button) button.disabled = !enabled;
      },

      /**
       * Called when the Save button is clicked.
       * @param {Event} event The click event.
       */
      handleSave(event) {
        event.preventDefault();
        /**
         * @event ExportPanelView#save
         */
        this.trigger("save");
      },

      /**
       * Called when the close (X) button is clicked.
       * @param {Event} event The click event.
       */
      handleClose(event) {
        event.preventDefault();
        /**
         * @event ExportPanelView#close
         */
        this.trigger("close");
      },
    },
  );

  return ExportPanelView;
});
