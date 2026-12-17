"use strict";

define([
  "underscore",
  "backbone",
  "showdownXssFilter",
  "common/TrustedContentUtilities",
  "views/maps/LayerControlsView",
  "text!templates/maps/layer-details.html",
], (_, Backbone, sanitizeHTML, trustedContent, LayerControlsView, Template) => {
  const BASE_CLASS = "layer-details";
  const HTTP_PREFIX = /^https?:\/\//i;
  const CLASS_NAMES = {
    base: BASE_CLASS,
    open: `${BASE_CLASS}--open`,
    header: `${BASE_CLASS}__header`,
    label: `${BASE_CLASS}__label`,
    toggle: `${BASE_CLASS}__toggle`,
    body: `${BASE_CLASS}__body`,
    actions: `${BASE_CLASS}__actions`,
    zoom: `${BASE_CLASS}__zoom`,
    badge: "map-view__badge",
    button: "map-view__button",
    emphasis: "map-view__button--emphasis",
    closeIcon: "icon-remove",
    zoomIcon: "icon-fullscreen",
    iconOnLeft: "icon-on-left",
  };
  const LABELS = {
    close: "Close layer details",
    download: "Download",
    moreInfo: "More info",
    zoom: "Zoom to extent",
  };

  /**
   * @class LayerDetailsView
   * @classdesc The selected layer's header, controls and dataset actions.
   * @classcategory Views/Maps
   * @name LayerDetailsView
   * @augments Backbone.View
   * @screenshot views/maps/LayerDetailsView.png
   * @since 2.18.0
   * @constructs
   */
  const LayerDetailsView = Backbone.View.extend(
    /** @lends LayerDetailsView.prototype */ {
      type: "LayerDetailsView",
      className: CLASS_NAMES.base,
      classes: CLASS_NAMES,
      template: _.template(Template),
      events: {
        [`click button.${CLASS_NAMES.toggle}`]: "close",
        [`click button.${CLASS_NAMES.zoom}`]: "zoomToExtent",
      },

      /**
       * Set whether the panel opens on the first render.
       * @param {object} [options] Panel options
       * @param {MapAsset} [options.model] The layer to display
       * @param {boolean} [options.isOpen] Whether the panel starts open
       */
      initialize(options) {
        this.isOpen = options?.isOpen ?? false;
      },

      /**
       * Show the selected layer's controls only while the panel is open.
       * @returns {LayerDetailsView} This view
       */
      render() {
        this.clearPanel();
        const { model } = this;
        if (!this.isOpen || !model) return this;

        this.el.classList.add(this.classes.open);
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            labels: LABELS,
            notice: model.get("notification"),
          }),
        );
        const heading = this.el.querySelector(`.${this.classes.label}`);
        heading.insertAdjacentHTML(
          "afterbegin",
          sanitizeHTML(model.get("label") || ""),
        );

        /**
         * Controls for the layer shown in the open panel.
         * @type {LayerControlsView|null}
         * @since 0.0.0
         */
        this.controls = new LayerControlsView({ model });
        this.$el.children(`.${this.classes.body}`).prepend(this.controls.el);
        this.controls.render();
        this.renderActions();
        return this;
      },

      /**
       * Add the layer's HTTP(S) links and hide unavailable controls on error.
       * @since 0.0.0
       */
      renderActions() {
        const { model } = this;
        const zoom = this.el.querySelector(`button.${this.classes.zoom}`);
        const links = [
          [LABELS.download, model.get("downloadLink")],
          [LABELS.moreInfo, model.get("moreInfoLink")],
        ];
        links.forEach(([label, url]) => {
          // Browsers can treat "https:/example.org" as a path on this site.
          if (!HTTP_PREFIX.test(url) || !trustedContent.isHttpUrl(url)) return;
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.textContent = label;
          zoom.before(link);
        });

        const { settingsEl } = this.controls;
        const updateStatus = () => {
          const hasError = model.get("status") === "error";
          const focused = document.activeElement;
          if (hasError && (focused === zoom || settingsEl.contains(focused))) {
            this.el.querySelector(`button.${CLASS_NAMES.toggle}`).focus();
          }
          settingsEl.hidden = hasError;
          zoom.hidden = hasError;
        };
        updateStatus();
        this.listenTo(model, "change:status", updateStatus);
      },

      /**
       * Show the layer before zooming to its extent.
       * @since 0.0.0
       */
      zoomToExtent() {
        this.model.show();
        this.model.zoomTo(this.model);
      },

      /**
       * Update the layer and refresh the controls if the panel is open.
       * @param {MapAsset|null} newModel The layer to display, or null to clear it
       */
      updateModel(newModel) {
        this.model = newModel;
        if (!this.isOpen) return;
        if (newModel) this.render();
        else this.close();
      },

      /** Open the panel and mark its layer as selected */
      open() {
        if (!this.isOpen) {
          this.isOpen = true;
          this.render();
        }
        this.model?.set("selected", true);
      },

      /** Close the panel and clear its layer's selection */
      close() {
        this.isOpen = false;
        this.clearPanel();
        this.model?.set("selected", false);
      },

      /**
       * Remove the current layer's controls and status listener.
       * @since 0.0.0
       */
      clearPanel() {
        // Keep listening for layer selections while the panel is closed.
        this.stopListening(null, "change:status");
        this.controls?.remove();
        this.controls = null;
        this.$el.empty();
        this.el.classList.remove(this.classes.open);
      },

      /**
       * Close the panel without deselecting the layer on the map.
       * @since 0.0.0
       */
      onClose() {
        this.stopListening();
        this.updateModel(null);
      },

      /**
       * Stop listening for layer selections and remove the panel.
       * @returns {LayerDetailsView} This view
       * @since 0.0.0
       */
      remove() {
        this.onClose();
        return Backbone.View.prototype.remove.call(this);
      },
    },
  );

  return LayerDetailsView;
});
