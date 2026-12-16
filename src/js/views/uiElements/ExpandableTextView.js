"use strict";

define(["backbone", "showdownXssFilter"], (Backbone, sanitizeHTML) => {
  const BASE_CLASS = "expandable-text";
  const CLASS_NAMES = {
    preview: `${BASE_CLASS}__preview`,
    text: `${BASE_CLASS}__text`,
    toggle: `${BASE_CLASS}__toggle`,
  };
  const LABELS = { readMore: "Read more", readLess: "Read less" };

  /**
   * @class ExpandableTextView
   * @classdesc Show a preview of formatted text and let the reader expand it.
   * @classcategory Views/UIElements
   * @augments Backbone.View
   * @screenshot views/uiElements/ExpandableTextView.png
   * @since 0.0.0
   */
  const ExpandableTextView = Backbone.View.extend(
    /** @lends ExpandableTextView.prototype */ {
      className: BASE_CLASS,

      /**
       * Set the text and the length of the preview.
       * @param {object} options View options
       * @param {string} options.content HTML to sanitize and display
       * @param {number} options.maxLines Number of lines to show when collapsed
       */
      initialize({ content, maxLines }) {
        this.content = content;
        this.maxLines = maxLines;
        this.observer = new ResizeObserver(() => this.measurePreview());
      },

      /**
       * Render the text and check whether it fits once it's visible.
       * @returns {ExpandableTextView} This view
       */
      render() {
        this.onClose();
        this.expanded = false;
        this.preview = document.createElement("div");
        this.preview.className = CLASS_NAMES.preview;
        this.preview.tabIndex = -1;
        this.text = document.createElement("div");
        this.text.className = CLASS_NAMES.text;
        this.text.innerHTML = sanitizeHTML(this.content);
        this.preview.append(this.text);

        this.button = document.createElement("button");
        this.button.type = "button";
        this.button.className = CLASS_NAMES.toggle;
        this.button.addEventListener("click", () => this.toggleExpanded());
        this.el.replaceChildren(this.preview);

        // Watch the full text so clipping the preview doesn't trigger a resize.
        this.observer.observe(this.text);
        return this;
      },

      /** Measure the preview and find links that start below the last line */
      measurePreview() {
        const { text } = this;
        // Clamp only to measure. The ellipsis can cover a link on the last line
        // and leave it in the tab order.
        text.style.webkitLineClamp = this.maxLines;
        const { height: previewHeight } = text.getBoundingClientRect();
        text.style.webkitLineClamp = "";
        const { height, top } = text.getBoundingClientRect();
        this.previewHeight = height > previewHeight ? `${previewHeight}px` : "";
        this.links = Array.from(text.querySelectorAll("a[href]"), (link) => ({
          link,
          clipped: link.getBoundingClientRect().top >= top + previewHeight,
        }));
        this.updateDisplay();
      },

      /** Expand the text or return to the preview */
      toggleExpanded() {
        this.expanded = !this.expanded;
        this.updateDisplay();
        if (!this.expanded) this.preview.scrollIntoView({ block: "nearest" });
      },

      /** Show the full text or the preview and update the button */
      updateDisplay() {
        const { button, preview, previewHeight } = this;
        if (!previewHeight) {
          if (document.activeElement === button) preview.focus();
          this.expanded = false;
          button.remove();
        } else if (!button.parentElement) {
          this.el.append(button);
        }
        preview.style.maxHeight = this.expanded ? "" : previewHeight;
        button.setAttribute("aria-expanded", this.expanded);
        button.textContent = this.expanded ? LABELS.readLess : LABELS.readMore;
        this.updateLinkFocus();
      },

      /** Keep links that start on the last visible line in the tab order */
      updateLinkFocus() {
        this.links.forEach(({ link, clipped }) => {
          const hidden = clipped && !this.expanded;
          if (hidden && link === document.activeElement) this.button.focus();
          link.toggleAttribute("inert", hidden);
        });
      },

      /** Stop watching the text when the view closes */
      onClose() {
        this.observer.disconnect();
      },

      /** @inheritdoc */
      remove() {
        this.onClose();
        return Backbone.View.prototype.remove.call(this);
      },
    },
  );

  return ExpandableTextView;
});
