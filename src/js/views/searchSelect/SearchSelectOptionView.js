"use strict";

define([
  "backbone",
  "semantic",
  "models/searchSelect/SearchSelectOption",
  "xss",
], (Backbone, Semantic, OptionModel, filterXSS) => {
  const CLASS_NAMES = {
    icon: "icon",
    iconOnLeft: "icon-on-left",
    iconOnRight: "icon-on-right",
  };
  const VALUE_ATTRIBUTE = "data-value";
  const TEXT_ATTRIBUTE = "data-text";
  // Allowed HTML tags must be a subset of showdown xss filter, since dropdown
  // labels can support more limited HTML than a markdown -> HTML doc.
  const LABEL_FORMATTING = {
    allowList: { b: [], em: [], i: [], strong: [], sub: [], sup: [], u: [] },
    stripIgnoreTag: true,
  };

  /**
   * @class
   * @classdesc One option (item) in a SearchSelectView dropdown menu.
   * @classcategory Views/SearchSelect
   * @augments SearchSelect
   * @class
   * @since 2.31.0
   * @screenshot views/searchSelect/SearchSelectOptionView.png
   */
  return Backbone.View.extend(
    /** @lends SearchSelectOptionView.prototype */
    {
      /** @inheritdoc */
      type: "SearchSelectOptionView",

      /** @inheritdoc */
      className: Semantic.CLASS_NAMES.dropdown.item,

      /**
       * The height and width in pixels of the image to display in the option.
       * Format: [width, height]
       * @type {number[]}
       */
      imageSize: [32, 32],

      /** @inheritdoc */
      events: {
        mouseenter: "addTooltip",
      },

      /**
       * Options for the Formantic UI popup module to configure the tooltip
       * that is shown on hover. Set to false to disable.
       * @see https://fomantic-ui.com/modules/popup.html#/settings
       * @type {object|boolean}
       */
      tooltipSettings: {
        position: "top left",
        variation: `${Semantic.CLASS_NAMES.variations.inverted} ${Semantic.CLASS_NAMES.variations.mini}`,
        delay: {
          show: 300,
          hide: 10,
        },
        exclusive: true,
      },

      /**
       * Set up the option and redraw it when its label or value changes.
       * @param {object} [opts] Options for the view
       * @param {SearchSelectOption} [opts.model] The option to display
       * @param {boolean} [opts.useListbox] Render a listbox option
       * @param {boolean} [opts.useOptionId] Use the option ID as the dropdown value
       */
      initialize(opts = {}) {
        this.model = opts?.model || new OptionModel();
        this.useOptionId = opts.useOptionId;
        if (opts.useListbox) {
          this.el.id = this.cid;
          this.el.setAttribute("role", "option");
          this.el.setAttribute("aria-selected", "false");
        }
        this.listenTo(this.model, "change", this.render);
      },

      /** @inheritdoc */
      render() {
        this.removeTooltip();

        const label = this.model.get("label");
        if (this.model.get("allowLabelFormatting")) {
          this.el.innerHTML = filterXSS(label, LABEL_FORMATTING);
        } else {
          this.el.textContent = label;
        }

        const text = this.el.textContent;
        const value = this.model.get("value") ?? "";
        if (this.useOptionId) {
          this.el.setAttribute(VALUE_ATTRIBUTE, this.model.cid);
          // Keep both the label and the original value searchable.
          this.el.setAttribute(TEXT_ATTRIBUTE, `${text}\n${value}`);
        } else {
          this.el.setAttribute(VALUE_ATTRIBUTE, value === "" ? text : value);
        }

        const decorEl = this.createIconEl() || this.createImageEl();
        if (decorEl) this.el.prepend(decorEl);
        return this;
      },

      /**
       * Creates an icon element for the option.
       * @returns {HTMLElement|null} The icon element, or null if no icon is
       * specified.
       */
      createIconEl() {
        const iconName = this.model.get("icon");
        if (!iconName) return null;
        const iconEl = document.createElement("i");
        iconEl.classList.add(
          CLASS_NAMES.icon,
          CLASS_NAMES.iconOnLeft,
          `icon-${iconName}`,
        );
        return iconEl;
      },

      /**
       * Creates an image element for the option.
       * @returns {HTMLElement|null} The image element, or null if no image is
       * specified.
       */
      createImageEl() {
        const image = this.model.get("image");
        if (!image) return null;

        const imageWidth = this.imageSize?.[0] || 32;
        const imageHeight = this.imageSize?.[1] || 32;
        const imgEl = document.createElement("img");
        imgEl.src = image;
        imgEl.style.cssText = `
          width: 100%;
          height: 100%;
          max-width: ${imageWidth}px;
          max-height:${imageHeight}px;
        `;
        return imgEl;
      },

      /**
       * Adds a tooltip to the option element. The tooltip is created when the
       * user first hovers over the option.
       */
      addTooltip() {
        const view = this;
        if (this.tooltipCreated || !this.tooltipSettings) return;
        const html = this.tooltipHTML();
        if (!html) return;
        this.$el.popup({
          html,
          ...this.tooltipSettings,
        });
        if (!this.tooltipCreated) {
          view.$el.popup("show");
        }
        this.tooltipCreated = true;
      },

      /** Removes the tooltip from the option element */
      removeTooltip() {
        if (!this.tooltipCreated) return;
        this.$el.popup("destroy");
        this.tooltipCreated = false;
      },

      /**
       * Create HTML for a tooltip for a given option.
       * @returns {string|null} An HTML string to use for the content of the
       * tooltip.
       */
      tooltipHTML() {
        // TODO: Should inherit tooltip from parent view
        return this.model.get("description") || null;
      },

      /**
       * Returns true if the option is currently filtered out (hidden) by
       * Semantic UI in the menu.
       * @returns {boolean} True if the option is filtered, false otherwise.
       */
      isFiltered() {
        const filteredClass = Semantic.CLASS_NAMES.dropdown.filtered;
        return this.el.classList.contains(filteredClass);
      },
    },
  );
});
