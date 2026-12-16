"use strict";

define(["views/searchSelect/SearchSelectView"], (SearchSelectView) => {
  const CLASS_NAMES = { panelBody: "layer-details__body" };
  // Disable Fomantic's window-based positioning inside the scrolling panel.
  const MENU_SETTINGS = { direction: "downward", transition: "fade" };
  const MAX_MENU_HEIGHT = "8rem";

  /**
   * @class LayerSelectView
   * @classdesc A searchable dropdown that fits its menu inside Layer Details.
   * @classcategory Views/Maps
   * @augments SearchSelectView
   * @since 0.0.0
   */
  return SearchSelectView.extend(
    /** @lends LayerSelectView.prototype */ {
      type: "LayerSelectView",
      useListbox: true,

      /** @inheritdoc */
      initialize(options) {
        SearchSelectView.prototype.initialize.call(this, options);
        this.listenTo(this, "open", this.positionMenu);
      },

      /** @inheritdoc */
      renderSelectUI() {
        SearchSelectView.prototype.renderSelectUI.call(this);
        this.$selectUI.dropdown("setting", MENU_SETTINGS);
      },

      /** Open towards the side with more space each time the menu opens. */
      positionMenu() {
        const body = this.el.closest(`.${CLASS_NAMES.panelBody}`);
        if (!body) return;
        const panel = body.getBoundingClientRect();
        const field = this.selectContainerEl.getBoundingClientRect();
        const above = field.top - panel.top;
        const below = panel.bottom - field.bottom;
        this.$selectUI.dropdown(above > below ? "set upward" : "remove upward");
        const space = Math.max(above, below);
        this.menuEl.style.maxHeight = `min(${MAX_MENU_HEIGHT}, ${space}px)`;
      },
    },
  );
});
