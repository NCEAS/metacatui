"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "collections/maps/MapAssets",
  "showdownXssFilter",
  "text!templates/maps/layer-item.html",
], ($, _, Backbone, MapAssets, sanitizeHTML, Template) => {
  const CLASS_NAMES = {
    BASE: "list-item",
    LABEL: "list-item__label",
    TEXT: "list-item__text",
    TITLE: "list-item__title",
    ICON: "list-item__icon",
    ICON_FONT: "icon",
    VISIBILITY_TOGGLE: "list-item__visibility-toggle",
    SELECTED: "list-item--selected",
    SHOWN: "list-item--shown",
    LABEL_TEXT: "list-item__label-text",
    HIGHLIGHTED_TEXT: "list-item__highlighted-text",
    SETTINGS: "list-item__settings",
    SETTINGS_TOGGLE: "list-item__settings-toggle",
    BADGE: "map-view__badge",
    TOOLTIP: "map-tooltip",
    BUTTON: "map-view__button",
    FILTER_ICON: "list-item__filter-icon",
    FILTER_ICON_ACTIVE: "list-item__filter-icon--active",
    STATUS_ICON: "list-item__status-icon",
    STATUS_ICON_VISIBLE: "list-item__status-icon--visible",
    VIEW_STATUS: "list-item__view-status",
    VISIBILITY_ICON: "icon-eye-open",
    CLOSED_ICON: "list-item__closed-eye",
    UNAVAILABLE_ICON: "icon-eye-close",
    ERROR: "list-item__error",
    SETTINGS_ICON: "icon-gear",
    FILTER_GLYPH: "icon-filter",
    SPINNER_ICON: "icon-spinner",
    SPINNING: "icon-spin",
    SMALL_ICON: "icon-small",
    LOADING: "loading",
    TOOLTIP_CONTAINER: "tooltip",
    TOOLTIP_ARROW: "tooltip-arrow",
    TOOLTIP_INNER: "tooltip-inner",
  };
  const ERROR_STATUS = "error";
  const ICON_STATUS = { FETCHING: "fetching", SUCCESS: "success" };
  const ERROR_ATTRIBUTE = "data-error";
  const FILTER_EVENTS =
    "change:filters change:visible change:zoomRangeStatus parentVisibilityChanged";
  const STATUS_EVENTS =
    "change:visible change:visibilityBeforeError change:zoomRangeStatus change:status change:isLoadingLayer";
  const VIEW_STATUS_EVENTS = `${STATUS_EVENTS} change:colorPalette`;
  const ZOOM_HINTS = {
    tooHigh: "Available when zoomed in",
    tooLow: "Available when zoomed out",
  };
  const MESSAGES = {
    filtersApplied: "Filters applied",
    noViewsAvailable: "No views are available.",
    selectView: "Select a view",
    unavailable: "Unavailable",
  };
  const TOGGLE_TITLE = "Toggle layer visibility";
  const TOGGLE_LABEL_PREFIX = "Toggle visibility of";
  const DETAILS_LABEL_PREFIX = "Layer details for";
  const UNAVAILABLE_ID_SUFFIX = "-unavailable";

  /**
   * @class LayerItemView
   * @classdesc A layer row with buttons to toggle visibility and open layer details.
   * @classcategory Views/Maps
   * @name LayerItemView
   * @augments Backbone.View
   * @screenshot views/maps/LayerItemView.png
   * @since 2.18.0
   * @constructs
   */
  const LayerItemView = Backbone.View.extend(
    /** @lends LayerItemView.prototype */ {
      /**
       * The type of View this is
       * @type {string}
       */
      type: "LayerItemView",

      /**
       * The HTML classes to use for this view's element
       * @type {string}
       */
      className: CLASS_NAMES.BASE,

      /**
       * The model that this view uses
       * @type {MapAsset}
       */
      model: undefined,

      /**
       * The primary HTML template for this view
       * @type {Underscore.template}
       */
      template: _.template(Template),

      /**
       * The text to show in a tooltip when the MapAsset's status is set to 'error'. If
       * the model also has a 'statusMessage', that will be appended to the end of this
       * error message.
       * @type {string}
       */
      errorMessage: "There was a problem showing this layer.",

      /**
       * A function that gives the events this view will listen to and the associated
       * function to call.
       * @returns {object} Returns an object with events in the format 'event selector':
       * 'function'
       */
      events() {
        const events = {};
        events[`click .${CLASS_NAMES.SETTINGS}`] = "toggleSelected";
        events.click = "toggleVisibility";
        const eye = `.${CLASS_NAMES.VISIBILITY_TOGGLE}[aria-describedby]`;
        events[`focusin ${eye}`] = () => this.$el.tooltip("show");
        events[`focusout ${eye}`] = () => this.$el.tooltip("hide");
        events[`keydown ${eye}`] = (event) => {
          if (event.key === "Escape") this.$el.tooltip("hide");
        };
        return events;
      },

      /** @inheritdoc */
      render() {
        if (!this.model) {
          return this;
        }

        this.stopListening();
        const isView = Boolean(this.model.compoundLayer);
        this.$el.html(
          this.template({
            label: sanitizeHTML(this.model.get("label")),
            classNames: CLASS_NAMES,
            isView,
            notice: isView ? null : this.model.get("notification"),
          }),
        );
        this.labelEl = this.el.querySelector(`.${CLASS_NAMES.LABEL}`);
        /**
         * Show view names, zoom hints or errors below the layer name.
         * @type {HTMLSpanElement}
         * @since 0.0.0
         */
        this.statusEl = this.el.querySelector(`.${CLASS_NAMES.VIEW_STATUS}`);
        this.statusIconSlot = this.el.querySelector(
          `.${CLASS_NAMES.STATUS_ICON}`,
        );
        /**
         * The visibility button stays focusable when the layer is unavailable.
         * @type {HTMLButtonElement}
         * @since 0.0.0
         */
        this.eye = this.el.querySelector(`.${CLASS_NAMES.VISIBILITY_TOGGLE}`);
        const label = this.el
          .querySelector(`.${CLASS_NAMES.LABEL_TEXT}`)
          .textContent.trim();
        this.eye.setAttribute("aria-label", `${TOGGLE_LABEL_PREFIX} ${label}`);
        if (!isView) {
          this.$(`.${CLASS_NAMES.SETTINGS}`).attr(
            "aria-label",
            `${DETAILS_LABEL_PREFIX} ${label}`,
          );
          this.insertIcon();
          this.showSelection();
          this.listenTo(this.model, "change:selected", this.showSelection);
          this.insertFilterIcon();
        }

        // Ensure the view's main element has the given class name
        this.el.classList.add(this.className);

        this.showStatus();
        this.listenTo(this.model, STATUS_EVENTS, this.showStatus);
        if (this.model.assets) {
          this.listenTo(this.model.assets, VIEW_STATUS_EVENTS, this.showStatus);
        }

        return this;
      },

      /** Show the layer type's icon until a custom SVG is ready */
      insertIcon() {
        const iconContainer = document.createElement("span");
        iconContainer.classList.add(CLASS_NAMES.ICON);
        iconContainer.setAttribute("aria-hidden", "true");
        const showIcon = () => {
          iconContainer.innerHTML =
            this.model.get("iconStatus") === ICON_STATUS.SUCCESS
              ? this.model.get("icon")
              : this.model.defaults().icon;
        };
        showIcon();
        if (this.model.get("iconStatus") === ICON_STATUS.FETCHING) {
          this.listenToOnce(this.model, "change:iconStatus", showIcon);
        }
        this.labelEl.prepend(iconContainer);
      },

      /**
       * Add a filter indicator beside the name if Layer Details offers filters.
       * @since 2.34.0
       */
      insertFilterIcon() {
        const layers = MapAssets.renderLayersFor(this.model);
        const hasEditableFilters = layers.some(
          (layer) => layer.get("filters")?.getEditableFilters().length,
        );
        if (!hasEditableFilters) return;

        const filterIconEl = document.createElement("span");
        filterIconEl.classList.add(CLASS_NAMES.FILTER_ICON);
        filterIconEl.title = MESSAGES.filtersApplied;
        filterIconEl.innerHTML = `<i class="${CLASS_NAMES.ICON_FONT} ${CLASS_NAMES.FILTER_GLYPH}"></i>`;
        this.statusIconSlot.before(filterIconEl);
        this.toggleFilterIconVisibility();
        this.listenTo(
          this.model.assets || this.model,
          FILTER_EVENTS,
          this.toggleFilterIconVisibility,
        );
      },

      /**
       * Show one filter icon if the layer or any of its visible views is filtered.
       * @since 2.34.0
       */
      toggleFilterIconVisibility() {
        const icon = this.el.querySelector(`.${CLASS_NAMES.FILTER_ICON}`);
        if (!icon) return;

        icon.classList.toggle(
          CLASS_NAMES.FILTER_ICON_ACTIVE,
          MapAssets.renderLayersFor(this.model).some(
            (layer) =>
              layer.isVisible() && layer.get("filters")?.hasActiveFilters(),
          ),
        );
      },

      /**
       * Open or close the layer details.
       * @param {Event} event The settings button click
       */
      toggleSelected(event) {
        this.model.set("selected", !this.model.get("selected"), {
          keyboardTrigger:
            event.originalEvent?.detail === 0 ? event.currentTarget : null,
        });
      },

      /**
       * Toggle the layer or explain why it's unavailable.
       * @param {object} event Click event on the layer row
       */
      toggleVisibility(event) {
        if (event.target.closest(`.${CLASS_NAMES.SETTINGS}`)) return;
        if (this.eye.getAttribute("aria-disabled") === "true") {
          if (this.eye.hasAttribute("aria-describedby")) {
            this.$el.tooltip("show");
          }
          return;
        }

        this.model.setVisibility(!this.model.isSwitchedOn());
      },

      /** Show whether the layer details are open */
      showSelection() {
        const selected = this.model.get("selected");
        this.$(`.${CLASS_NAMES.SETTINGS}`)
          .toggleClass(CLASS_NAMES.SELECTED, selected)
          .attr("aria-expanded", selected);
      },

      /**
       * Keep the eye pressed when the layer is on, even if the button is disabled.
       * @param {boolean} failed Whether the layer or all of its views failed
       * @param {boolean} outsideRange Whether the current zoom disables the button
       * @since 0.0.0
       */
      updateEye(failed, outsideRange) {
        const unavailable = failed || outsideRange;
        const on = this.model.isSwitchedOn();
        this.$el.toggleClass(CLASS_NAMES.SHOWN, on && !unavailable);
        this.eye.setAttribute("aria-pressed", on);
        this.eye.setAttribute("aria-disabled", unavailable);
        this.eye.toggleAttribute(ERROR_ATTRIBUTE, failed);
        this.eye.title = unavailable ? "" : TOGGLE_TITLE;
      },

      /** Give errors priority over zoom hints and the loading spinner */
      showStatus() {
        this.removeStatuses();
        if (this.model.assets) {
          this.showDatasetStatus();
          return;
        }
        const range = this.model.get("zoomRangeStatus");
        const failed = this.model.get("status") === ERROR_STATUS;
        this.updateEye(failed, Boolean(range));

        if (failed) {
          this.showError(this.model.get("statusDetails"));
        } else if (range) {
          const hint = ZOOM_HINTS[range];
          if (hint) {
            this.statusEl.textContent = hint;
            this.describeUnavailable(hint);
          }
        } else if (this.model.get("isLoadingLayer")) {
          this.showLoading();
        }
      },

      /**
       * List the visible views or explain why none are showing.
       * @since 0.0.0
       */
      showDatasetStatus() {
        const [failed, working] = _.partition(
          this.model.assets.models,
          (view) => view.get("status") === ERROR_STATUS,
        );
        // An unselected view in range can still keep the dataset eye enabled.
        const outsideRange = working.every((view) =>
          view.has("zoomRangeStatus"),
        );
        this.updateEye(!working.length, outsideRange);

        if (!working.length) {
          this.showError(MESSAGES.noViewsAvailable);
          return;
        }
        if (!this.model.isSwitchedOn() && !outsideRange) return;

        const visible = working.filter((view) =>
          view.isEnabledAtCurrentHeight(),
        );
        if (visible.length) {
          if (visible.some((view) => view.get("isLoadingLayer")))
            this.showLoading();
          const names = visible.map((view) => {
            let name = view.get("label");
            if (view.get("colorPalettes")?.length > 1) {
              const palette = view.get("colorPalette");
              name += ` · ${palette.get("label") || palette.get("property")}`;
            }
            return name;
          });
          this.statusEl.innerHTML = sanitizeHTML(names.join(", "));
          return;
        }

        // If every selected view failed, zooming won't help.
        const selected = working.find((view) => view.isSwitchedOn());
        const failedSelection = failed.find((view) => view.isSwitchedOn());
        let message;
        if (!selected && failedSelection) {
          message = `${failedSelection.get("label")} unavailable`;
        } else if (!selected && !outsideRange) {
          message = MESSAGES.selectView;
        } else {
          // With no selections, turning the dataset back on selects all views.
          const target = selected || working[0];
          const hint = ZOOM_HINTS[target.get("zoomRangeStatus")];
          if (!hint) return;
          message = `${target.get("label")} · ${hint}`;
        }
        this.statusEl.innerHTML = sanitizeHTML(message);
        if (outsideRange) this.describeUnavailable(this.statusEl.textContent);
      },

      /** Clear the status, spinner, tooltip and button description */
      removeStatuses() {
        this.statusEl.replaceChildren();
        this.statusEl.classList.remove(CLASS_NAMES.ERROR);
        this.statusIconSlot.replaceChildren();
        this.statusIconSlot.classList.remove(CLASS_NAMES.STATUS_ICON_VISIBLE);
        this.eye.removeAttribute("aria-describedby");
        this.$el.tooltip("destroy");
      },

      /**
       * Mark the layer unavailable and explain why it failed to load.
       * @param {string} [message] Error details to include in the tooltip
       */
      showError(message = "") {
        this.statusEl.textContent = MESSAGES.unavailable;
        this.statusEl.classList.add(CLASS_NAMES.ERROR);

        // Show a tooltip with the error message
        let fullMessage = this.errorMessage;
        if (message) {
          fullMessage = `${fullMessage} Error details: ${message}`;
        }

        this.describeUnavailable(fullMessage);
      },

      /**
       * Explain why the layer is unavailable on hover, focus or click.
       * @param {string} message Tooltip text and accessible description
       * @since 0.0.0
       */
      describeUnavailable(message) {
        const description = document.createElement("span");
        description.id = `${this.cid}${UNAVAILABLE_ID_SUFFIX}`;
        description.hidden = true;
        description.textContent = message;
        this.statusEl.append(description);
        this.eye.setAttribute("aria-describedby", description.id);
        this.$el.tooltip({
          placement: "top",
          trigger: "hover",
          title: message,
          container: "body",
          animation: false,
          template: `<div class="${CLASS_NAMES.TOOLTIP_CONTAINER} ${CLASS_NAMES.TOOLTIP}"><div class="${CLASS_NAMES.TOOLTIP_ARROW}"></div><div class="${CLASS_NAMES.TOOLTIP_INNER}"></div></div>`,
        });
        if (this.eye === document.activeElement) this.$el.tooltip("show");
      },

      /**
       * Remove the layer row and its tooltip from the page.
       * @returns {LayerItemView} This view
       * @since 0.0.0
       */
      remove() {
        this.$el.tooltip("destroy");
        return Backbone.View.prototype.remove.call(this);
      },

      /**
       * Show a spinner icon to the right of the Map Asset label to indicate that this
       * layer is loading
       */
      showLoading() {
        // Show a spinner icon in the reserved status icon slot
        this.statusIconSlot.innerHTML = `<i class="${CLASS_NAMES.SPINNER_ICON} ${CLASS_NAMES.SPINNING} ${CLASS_NAMES.SMALL_ICON} ${CLASS_NAMES.LOADING} ${CLASS_NAMES.ICON_FONT}"></i>`;
        this.statusIconSlot.classList.add(CLASS_NAMES.STATUS_ICON_VISIBLE);
      },

      /**
       * Show the row if the layer or any of its views matches the search.
       * Highlight matches in the layer name.
       * @param {string} [text] Search text
       * @returns {boolean} Whether to show the row
       */
      search(text) {
        const label = this.labelEl.querySelector(`.${CLASS_NAMES.LABEL_TEXT}`);
        label.innerHTML = sanitizeHTML(this.model.get("label"));
        if (text) {
          const regex = new RegExp(text, "ig");
          const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
          const nodes = [];
          while (walker.nextNode()) nodes.push(walker.currentNode);
          let matched = false;
          // Highlight text nodes so tags and attributes stay unchanged.
          nodes.forEach((node) => {
            const matches = Array.from(node.textContent.matchAll(regex));
            if (matches.length) matched = true;
            matches.reverse().forEach((match) => {
              const range = document.createRange();
              range.setStart(node, match.index);
              range.setEnd(node, match.index + match[0].length);
              const highlight = document.createElement("span");
              highlight.className = CLASS_NAMES.HIGHLIGHTED_TEXT;
              range.surroundContents(highlight);
            });
          });
          if (!matched && this.model.assets) {
            const viewLabel = document.createElement("template");
            matched = this.model.assets.some((view) => {
              viewLabel.innerHTML = sanitizeHTML(view.get("label"));
              return viewLabel.content.textContent.search(regex) !== -1;
            });
          }
          if (!matched) {
            this.$el.hide();
            return false;
          }
        }

        this.$el.show();
        return true;
      },
    },
  );

  /**
   * CSS class names used by layer items.
   * @type {Object<string, string>}
   * @since 2.41.0
   */
  LayerItemView.CLASS_NAMES = CLASS_NAMES;

  return LayerItemView;
});
