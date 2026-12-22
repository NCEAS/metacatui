"use strict";

define([
  "underscore",
  "backbone",
  "showdownXssFilter",
  "common/TrustedContentUtilities",
  "views/maps/LayerControlsView",
  "views/maps/LayerItemView",
  "views/citations/CitationModalView",
  "text!templates/maps/layer-details.html",
], (
  _,
  Backbone,
  sanitizeHTML,
  trustedContent,
  LayerControlsView,
  LayerItemView,
  CitationModalView,
  Template,
) => {
  const BASE_CLASS = "layer-details";
  const HTTP_PREFIX = /^https?:\/\//i;
  const VIEW_NAME_ID_SUFFIX = "name";
  const ERROR_STATUS = "error";
  const VIEW_EVENTS = "change:zoomRangeStatus change:status";
  const ACTION_EVENTS =
    "change:status change:zoomRangeStatus change:loadingZoomExtent";
  const CLASS_NAMES = {
    base: BASE_CLASS,
    open: `${BASE_CLASS}--open`,
    header: `${BASE_CLASS}__header`,
    label: `${BASE_CLASS}__label`,
    toggle: `${BASE_CLASS}__toggle`,
    body: `${BASE_CLASS}__body`,
    actions: `${BASE_CLASS}__actions`,
    view: `${BASE_CLASS}__view`,
    zoom: `${BASE_CLASS}__zoom`,
    cite: `${BASE_CLASS}__cite`,
    // Skip the fade so switching layers can close the dialog immediately.
    citationModal: "modal hide citation-modal",
    badge: "map-view__badge",
    button: "map-view__button",
    closeIcon: "icon-remove",
    downloadIcon: "icon-download-alt",
    moreInfoIcon: "icon-info-sign",
    spinner: "icon-spinner",
    spinning: "icon-spin",
    zoomIcon: "icon-fullscreen",
    citeIcon: "icon-quote-right",
    iconOnLeft: "icon-on-left",
  };
  const LABELS = {
    close: "Close layer details",
    download: "Download",
    moreInfo: "More info",
    zoomToLayer: "Zoom to layer",
    zoom: "Zoom to extent",
    cite: "Cite",
    citeLayer: "Cite this Data Layer",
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
        [`click button.${CLASS_NAMES.cite}`]: "openCitationModal",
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

        const credits = [
          model.get("attribution"),
          ...(model.assets?.pluck("attribution") || []),
        ];
        const attribution = _.uniq(credits.filter(Boolean)).join("<br>");
        if (attribution) {
          /**
           * Citation dialog for the selected layer.
           * @type {CitationModalView|null}
           * @since 0.0.0
           */
          this.citationModal = new CitationModalView({
            title: LABELS.citeLayer,
            content: attribution,
            className: CLASS_NAMES.citationModal,
          }).render();
        }
        const credit = this.citationModal?.citationContainer;
        /**
         * Zoom to the layer itself or the dataset's configured view.
         * @type {MapAsset|null|undefined}
         * @since 0.0.0
         */
        this.zoomTarget = model.assets ? model.zoomTarget : model;
        this.el.classList.add(this.classes.open);
        this.$el.html(
          this.template({
            classNames: CLASS_NAMES,
            labels:
              model.assets || model.hasZoomRange()
                ? { ...LABELS, zoom: LABELS.zoomToLayer }
                : LABELS,
            notice: model.get("notification"),
            hasAttribution: Boolean(
              credit?.textContent.trim() || credit?.querySelector("img[src]"),
            ),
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
        const body = this.el.querySelector(`:scope > .${CLASS_NAMES.body}`);
        body.prepend(this.controls.el);
        this.controls.render();
        const actions = body.querySelector(`:scope > .${CLASS_NAMES.actions}`);
        /**
         * Each dataset view keeps its row when it moves out of zoom range.
         * @type {object[]|null|undefined}
         * @since 0.0.0
         */
        this.views = model.assets?.map((asset) =>
          this.renderView(asset, actions),
        );
        this.renderActions();
        return this;
      },

      /**
       * Keep the view's row in place and show its controls only in zoom range.
       * @param {MapAsset} model One view of the dataset
       * @param {HTMLElement} actions Shared actions below the views
       * @returns {{item: LayerItemView, controls: (LayerControlsView|null)}}
       * The row and its current controls
       * @since 0.0.0
       */
      renderView(model, actions) {
        const section = document.createElement("section");
        section.className = CLASS_NAMES.view;
        actions.before(section);
        const item = new LayerItemView({ model }).render();
        section.append(item.el);
        const name = item.el.querySelector(
          `.${LayerItemView.CLASS_NAMES.LABEL_TEXT}`,
        );
        name.id = `${item.cid}-${VIEW_NAME_ID_SUFFIX}`;
        name.setAttribute("role", "heading");
        name.setAttribute("aria-level", "6");
        section.setAttribute("aria-labelledby", name.id);

        const view = { item };
        const update = () => {
          const outOfRange = model.has("zoomRangeStatus");
          const failed = model.get("status") === ERROR_STATUS;
          const focused = document.activeElement;
          // A load error hides the settings but leaves the description in place.
          if (
            (outOfRange && view.controls?.el.contains(focused)) ||
            (failed && view.controls?.settingsEl.contains(focused))
          ) {
            item.eye.focus();
          }
          if (outOfRange) {
            view.controls?.remove();
            view.controls = null;
            return;
          }
          if (!view.controls) {
            view.controls = new LayerControlsView({ model });
            section.append(view.controls.el);
            view.controls.render(name.id);
          }
          view.controls.settingsEl.hidden = failed;
        };
        item.listenTo(model, VIEW_EVENTS, update);
        update();
        return view;
      },

      /**
       * Add the layer's HTTP(S) links and hide unavailable controls on error.
       * @since 0.0.0
       */
      renderActions() {
        const { model, classes } = this;
        const zoom = this.el.querySelector(`button.${classes.zoom}`);
        const zoomIcon = zoom.querySelector("i");
        const links = [
          [LABELS.download, model.get("downloadLink"), classes.downloadIcon],
          [LABELS.moreInfo, model.get("moreInfoLink"), classes.moreInfoIcon],
        ];
        links.forEach(([label, url, iconClass]) => {
          // Browsers can treat "https:/example.org" as a path on this site.
          if (!HTTP_PREFIX.test(url) || !trustedContent.isHttpUrl(url)) return;
          const link = document.createElement("a");
          link.className = classes.button;
          link.href = url;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          const icon = document.createElement("i");
          icon.classList.add(iconClass, classes.iconOnLeft);
          icon.setAttribute("aria-hidden", "true");
          link.append(icon, label);
          zoom.before(link);
        });

        const target = this.zoomTarget;
        if (!target) {
          zoom.remove();
          return;
        }
        const { settingsEl } = this.controls;
        const updateStatus = () => {
          const hasError = model.get("status") === ERROR_STATUS;
          const canZoom = target.canZoomToExtent();
          const focused = document.activeElement;
          if (
            (!canZoom && focused === zoom) ||
            (hasError && settingsEl.contains(focused))
          ) {
            this.el.querySelector(`button.${CLASS_NAMES.toggle}`).focus();
          }
          settingsEl.hidden = hasError;
          zoom.hidden = hasError;
          const loading = target.get("loadingZoomExtent") === true;
          // Keep focus on Zoom while the layer's bounds load.
          zoom.disabled = !canZoom;
          zoom.setAttribute("aria-disabled", zoom.disabled || loading);
          zoom.setAttribute("aria-busy", loading);
          zoomIcon.classList.toggle(classes.zoomIcon, !loading);
          zoomIcon.classList.toggle(classes.spinner, loading);
          zoomIcon.classList.toggle(classes.spinning, loading);
        };
        updateStatus();
        this.listenTo(target, ACTION_EVENTS, updateStatus);
      },

      /**
       * Show the layer credits and return focus to Cite when the dialog closes.
       * @param {Event} event The Cite button click
       * @since 0.0.0
       */
      openCitationModal(event) {
        const button = event.currentTarget;
        this.citationModal.$el.one("hidden", () => {
          if (button.isConnected) button.focus();
        });
        this.citationModal.show();
      },

      /**
       * Show the target layer or view before zooming to its extent.
       * @since 0.0.0
       */
      zoomToExtent() {
        const target = this.zoomTarget;
        if (!target?.canZoomToExtent() || target.get("loadingZoomExtent"))
          return;
        target.show();
        target.zoomTo(target);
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

      /**
       * Open the panel and skip the rest of the layer list for keyboard users.
       * @param {HTMLButtonElement} [keyboardTrigger] The layer's settings button
       */
      open(keyboardTrigger = null) {
        if (!this.isOpen) {
          this.isOpen = true;
          this.render();
        }
        this.model?.set("selected", true);
        /**
         * Return focus here when the user closes the panel.
         * @type {HTMLButtonElement|null}
         * @since 0.0.0
         */
        this.keyboardTrigger = keyboardTrigger;
        if (keyboardTrigger) {
          this.el.querySelector(`button.${CLASS_NAMES.toggle}`).focus();
        }
      },

      /**
       * Close the panel and clear its layer's selection.
       * @param {Event} [event] The Close button click, if the user closed the panel
       */
      close(event) {
        this.isOpen = false;
        this.clearPanel();
        this.model?.set("selected", false);
        if (event) this.keyboardTrigger?.focus();
        this.keyboardTrigger = null;
      },

      /**
       * Remove the layer's controls, citation dialog and status listener.
       * @since 0.0.0
       */
      clearPanel() {
        // Keep listening for layer selections while the panel is closed.
        this.stopListening(null, ACTION_EVENTS);
        this.zoomTarget = null;
        this.views?.forEach(({ item, controls }) => {
          item.remove();
          controls?.remove();
        });
        this.views = null;
        this.controls?.remove();
        this.controls = null;
        this.$el.empty();
        this.citationModal?.onClose();
        this.citationModal = null;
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
