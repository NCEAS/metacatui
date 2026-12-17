"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "models/maps/assets/MapAsset",
  "common/IconUtilities",
  "showdownXssFilter",
  "text!templates/maps/layer-item.html",
], ($, _, Backbone, MapAsset, IconUtilities, sanitizeHTML, Template) => {
  const CLASS_NAMES = {
    BASE: "list-item",
    LABEL: "list-item__label",
    ICON: "list-item__icon",
    ICON_FONT: "icon",
    VISIBILITY_TOGGLE: "list-item__visibility-toggle",
    SELECTED: "list-item--selected",
    SHOWN: "list-item--shown",
    LABEL_TEXT: "list-item__label-text",
    HIGHLIGHTED_TEXT: "list-item__highlighted-text",
    CATEGORIZED: "list-item__categorized",
    SETTINGS: "list-item__settings",
    SETTINGS_TOGGLE: "list-item__settings-toggle",
    BADGE: "map-view__badge",
    TOOLTIP: "map-tooltip",
    BUTTON: "map-view__button",
    FILTER_ICON: "list-item__filter-icon",
    FILTER_ICON_ACTIVE: "list-item__filter-icon--active",
    STATUS_ICON: "list-item__status-icon",
    STATUS_ICON_VISIBLE: "list-item__status-icon--visible",
    VISIBILITY_ICON: "icon-eye-open",
    UNAVAILABLE_ICON: "icon-eye-close",
    SETTINGS_ICON: "icon-gear",
    FILTER_GLYPH: "icon-filter",
    WARNING_ICON: "icon-warning-sign",
    SPINNER_ICON: "icon-spinner",
    SPINNING: "icon-spin",
    SMALL_ICON: "icon-small",
    LOADING: "loading",
    TOOLTIP_CONTAINER: "tooltip",
    TOOLTIP_ARROW: "tooltip-arrow",
    TOOLTIP_INNER: "tooltip-inner",
  };
  const LAYER_STATUS = { ERROR: "error", READY: "ready" };
  const ZOOM_HINTS = {
    tooHigh: "Zoom in to see this layer",
    tooLow: "Zoom out to see this layer",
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
       * Whether the layer item is a under a category. Flat layer item and categorized
       * layer item are styled differently.
       * @type {boolean}
       */
      isCategorized: undefined,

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

      /**
       * Executed when a new LayerItemView is created
       * @param {object} [options] - A literal object with options to pass to the view
       */
      initialize(options) {
        // Get all the options and apply them to this view
        if (typeof options === "object") {
          Object.assign(this, options);
        }
      },

      /** @inheritdoc */
      render() {
        if (!this.model) {
          return this;
        }

        this.stopListening(this.model);
        this.$el.html(
          this.template({
            label: sanitizeHTML(this.model.get("label")),
            classNames: CLASS_NAMES,
          }),
        );
        this.labelEl = this.el.querySelector(`.${CLASS_NAMES.LABEL}`);
        /**
         * The visibility button stays focusable when the layer is unavailable.
         * @type {HTMLButtonElement}
         * @since 0.0.0
         */
        this.eye = this.el.querySelector(`.${CLASS_NAMES.VISIBILITY_TOGGLE}`);
        const label = this.labelEl.textContent.trim();
        this.eye.setAttribute("aria-label", `${TOGGLE_LABEL_PREFIX} ${label}`);
        this.$(`.${CLASS_NAMES.SETTINGS}`).attr(
          "aria-label",
          `${DETAILS_LABEL_PREFIX} ${label}`,
        );

        // Insert the icon on the left
        if (!this.isCategorized) {
          this.insertIcon();
        }

        if (this.model.get("filters")?.getEditableFilters().length) {
          this.insertFilterIcon();
        }

        // Reserve a fixed-size slot for the status icon up front so that it
        // showing/hiding later never shifts the filter icon or label text.
        this.insertStatusIconSlot();

        // Ensure the view's main element has the given class name
        this.el.classList.add(this.className);

        // Show the item as hidden and/or selected depending on the model properties
        // that are set initially
        this.showVisibility();
        this.showSelection();
        // Show the current status of this layer
        this.showStatus();

        this.listenTo(this.model, "change:selected", this.showSelection);
        this.listenTo(
          this.model,
          "change:visible change:zoomRangeStatus",
          () => {
            this.showVisibility();
            this.showStatus();
            this.toggleFilterIconVisibility();
          },
        );
        this.listenTo(
          this.model,
          "change:status change:isLoadingLayer",
          this.showStatus,
        );
        this.listenTo(
          this.model,
          "change:filters",
          this.toggleFilterIconVisibility,
        );

        // Set the initial visibility of the filter icon
        this.toggleFilterIconVisibility();

        return this;
      },

      /** Replace only the open eye so the unavailable icon stays in place */
      insertIcon() {
        const { model } = this;
        let icon = model.get("icon");
        if (!icon || typeof icon !== "string" || !IconUtilities.isSVG(icon)) {
          icon = model.defaults().icon;
        }
        const iconContainer = document.createElement("span");
        iconContainer.classList.add(CLASS_NAMES.ICON);
        iconContainer.innerHTML = icon;
        this.eye.firstElementChild.replaceWith(iconContainer);

        const iconStatus = model.get("iconStatus");
        if (iconStatus && iconStatus === "fetching") {
          this.listenToOnce(model, "change:iconStatus", this.insertIcon);
        }
      },

      /**
       * Insert the filter icon to the right of the label element text. This
       * icon appears for layers that are "filterable" based on their
       * atrributes. Filter attributes for each layer are defined in the map
       * model. Layer items with this icon will have the Filter feature (built
       * using VectorFilterView).
       * @since 2.34.0
       */
      insertFilterIcon() {
        const filterIconEl = document.createElement("span");
        const classes = [CLASS_NAMES.ICON, CLASS_NAMES.FILTER_ICON];
        filterIconEl.classList.add(...classes);
        filterIconEl.title = "Filter by property"; // add tooltip
        filterIconEl.innerHTML = `<i class="${CLASS_NAMES.ICON_FONT} ${CLASS_NAMES.FILTER_GLYPH}"></i>`;
        this.labelEl.appendChild(filterIconEl);
      },

      /**
       * Create the (always-present, fixed-size) slot used to show the loading
       * spinner or error icon next to the label. Kept in the DOM permanently
       * and toggled via visibility so it never changes the label row's layout.
       * @since 2.41.0
       */
      insertStatusIconSlot() {
        const statusIconEl = document.createElement("span");
        statusIconEl.classList.add(CLASS_NAMES.STATUS_ICON);
        this.statusIconSlot = statusIconEl;
        this.labelEl.appendChild(statusIconEl);
      },

      /**
       * Highlight the filter icon when a visible layer has an active filter.
       * @since 2.34.0
       */
      toggleFilterIconVisibility() {
        const icon = this.el.querySelector(`.${CLASS_NAMES.FILTER_ICON}`);
        if (!icon) return;

        icon.classList.toggle(
          CLASS_NAMES.FILTER_ICON_ACTIVE,
          this.model.get("filters").hasActiveFilters() &&
            this.model.isVisible(),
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

        this.model.setVisibility(!this.model.get("visible"));
      },

      /** Show whether the layer details are open */
      showSelection() {
        const selected = this.model.get("selected");
        this.$(`.${CLASS_NAMES.SETTINGS}`)
          .toggleClass(CLASS_NAMES.SELECTED, selected)
          .attr("aria-expanded", selected);
      },

      /**
       * Keep the button pressed when the layer is on, even outside its zoom
       * range. Highlight the row only when the layer is also in range.
       */
      showVisibility() {
        this.eye.setAttribute("aria-pressed", this.model.get("visible"));
        this.$el.toggleClass(
          CLASS_NAMES.SHOWN,
          this.model.isEnabledAtCurrentHeight(),
        );
      },

      /** Show layer errors before zoom hints, loading or badges */
      showStatus() {
        this.removeStatuses();
        const status = this.model.get("status");
        const range = this.model.get("zoomRangeStatus");
        const unavailable = status === LAYER_STATUS.ERROR || Boolean(range);
        this.eye.setAttribute("aria-disabled", unavailable);
        this.eye.title = unavailable ? "" : TOGGLE_TITLE;

        if (status === LAYER_STATUS.ERROR) {
          this.showError(this.model.get("statusDetails"));
        } else if (range) {
          const hint = ZOOM_HINTS[range];
          if (hint) this.describeUnavailable(hint);
        } else if (this.model.get("isLoadingLayer")) {
          this.showLoading();
        } else if (status === LAYER_STATUS.READY) {
          const notice = this.model.get("notification");
          if (notice?.badge) this.showBadge(notice.badge, notice.style);
        }
      },

      /** Clear the status icon, badge, tooltip and button description */
      removeStatuses() {
        this.statusIconSlot.replaceChildren();
        this.statusIconSlot.classList.remove(CLASS_NAMES.STATUS_ICON_VISIBLE);
        this.badge?.remove();
        this.badge = null;
        this.eye.removeAttribute("aria-describedby");
        this.$el.tooltip("destroy");
      },

      /**
       * Create a badge element and insert it to the right of the layer label.
       * @param {string} text - The text to display in the badge
       * @param {string} [style] - The style of the badge. Can be any of the styles
       * defined in the {@link MapConfig#Notification} style property, e.g. 'green'
       */
      showBadge(text, style) {
        this.badge = document.createElement("span");
        this.badge.classList.add(CLASS_NAMES.BADGE);
        this.badge.innerText = text;
        this.labelEl.append(this.badge);
        if (style) {
          const badgeClass = `${CLASS_NAMES.BADGE}--${style}`;
          this.badge.classList.add(badgeClass);
        }
      },

      /**
       * Show a warning icon and explain why the layer failed to load.
       * @param {string} [message] Error details to include in the tooltip
       */
      showError(message = "") {
        // Show a warning icon in the reserved status icon slot
        this.statusIconSlot.innerHTML = `<i class="${CLASS_NAMES.WARNING_ICON} ${CLASS_NAMES.ICON_FONT}"></i>`;
        this.statusIconSlot.classList.add(CLASS_NAMES.STATUS_ICON_VISIBLE);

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
        this.statusIconSlot.append(description);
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
       * Searches and only displays self if layer label matches the text. Highlights the
       * matched text.
       * @param {string} [text] - The search text from user input.
       * @returns {boolean} - True if a layer label matches the text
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
