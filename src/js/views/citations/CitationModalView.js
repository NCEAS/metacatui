define([
  "underscore",
  "backbone",
  "clipboard",
  "showdownXssFilter",
  "views/CitationView",
  "text!templates/citations/citationModal.html",
], (_, Backbone, Clipboard, sanitizeHTML, CitationView, Template) => {
  "use strict";

  const CLASS_NAMES = {
    modal: "modal fade hide citation-modal",
    fade: "fade",
    titleIcon: "icon icon-on-left icon-quote-right",
    citationContainer: "citation-container",
    copyFooter: "modal-footer",
    copyButton: "copy-citation",
    copyFallback: "copy-fallback",
    copyIcon: "icon icon-on-left icon-copy",
    checkIcon: "icon icon-on-left icon-ok success",
    success: "success",
    alert: "alert-info",
  };
  const MESSAGES = {
    title: "Cite this Dataset",
    copy: "Copy To Clipboard",
    copied: "Copied!",
    error: "Something went wrong displaying the citation.",
  };
  const TITLE_ID_PREFIX = "citation-title-";

  /**
   * @class CitationModalView
   * @classdesc A dialog for reading and copying citations.
   * @classcategory Views
   * @augments Backbone.View
   */
  const CitationModalView = Backbone.View.extend(
    /** @lends CitationModalView.prototype */ {
      /**
       * Classes to add to the modal
       * @type {string}
       */
      className: CLASS_NAMES.modal,

      /** @inheritdoc */
      attributes() {
        return {
          role: "dialog",
          tabindex: "-1",
          "aria-modal": "true",
          "aria-labelledby": `${TITLE_ID_PREFIX}${this.cid}`,
        };
      },

      /**
       * The underscore template for the main part of this view (modal)
       * @type {Underscore.Template}
       */
      template: _.template(Template),

      /**
       * The citation model that contains the citation data
       * @type {Backbone.Model|null}
       */
      model: null,

      /**
       * The citation style to use
       * @type {string}
       * @default "apaAllAuthors"
       * @see {@link CitationView#styles}
       */
      style: "apaAllAuthors",

      /**
       * The events this view will listen for. See
       * {@link https://backbonejs.org/#View-events}
       * @type {object}
       */
      events: {
        shown: "listenForCopy",
        hidden: "onHidden",
      },

      /**
       * Show a formatted citation from a model or use the supplied content.
       * @param {object} [options] View options
       * @param {Backbone.Model} [options.model] Citation or source metadata
       * @param {string} [options.style] Citation style for the model
       * @param {string} [options.content] Text or HTML to sanitize and display
       * instead of formatting a model
       * @param {string} [options.title] Dialog title
       */
      initialize(options = {}) {
        this.title = options.title ?? MESSAGES.title;
        this.content = options.content;
        this.style = options.style || this.style;
        this.citations = [];
      },

      /** @inheritdoc */
      render() {
        this.el.innerHTML = this.template({
          classes: CLASS_NAMES,
          titleId: this.el.getAttribute("aria-labelledby"),
          title: this.title,
        });
        this.citationContainer = this.el.querySelector(
          `.${CLASS_NAMES.citationContainer}`,
        );
        this.copyFooter = this.el.querySelector(`.${CLASS_NAMES.copyFooter}`);
        this.copyButton = this.el.querySelector(`.${CLASS_NAMES.copyButton}`);
        this.copyFallback = this.el.querySelector(
          `.${CLASS_NAMES.copyFallback}`,
        );
        this.copyInput = this.copyFallback.querySelector("textarea");

        this.setCopied(false);
        this.renderCitations();
        return this;
      },

      /** Show supplied content now or format the citation on first open */
      renderCitations() {
        if (this.content != null) {
          this.citationContainer.innerHTML = sanitizeHTML(this.content);
          this.copyFooter.hidden = !this.citationContainer.textContent.trim();
          this.citationContainer
            .querySelectorAll('a[target="_blank"]')
            .forEach((link) => {
              link.setAttribute("rel", "noopener noreferrer");
            });
          return;
        }

        // Let the canonical handler subscribe to `rendered` before we
        // insert the dataset citation.
        this.$el.one("shown", () => {
          try {
            this.insertCitation();
            this.trigger("rendered");
          } catch {
            this.copyButton.disabled = true;
            MetacatUI.appView.showAlert({
              message: MESSAGES.error,
              classes: CLASS_NAMES.alert,
              container: this.citationContainer,
              replaceContents: true,
              includeEmail: true,
            });
          }
        });
      },

      /**
       * Insert a citation before or after the existing citations.
       * @param {Backbone.Model} [model] Citation source (defaults to
       * this.model)
       * @param {boolean} [after] Append by default, or prepend when false
       * @returns {CitationView|null} The inserted view, or null if the dialog
       * has no citation container
       */
      insertCitation(model, after = true) {
        const container = this.citationContainer;
        if (!container) return null;

        const citationView = new CitationView({
          model: model || this.model,
          style: this.style,
          createTitleLink: false,
        });

        this.citations.push(citationView);
        this.listenTo(citationView.model, "change", this.updateCopyFallback);

        const citation = citationView.render().el;
        if (after) container.append(citation);
        else container.prepend(citation);
        return citationView;
      },

      /** Set up the copy button and its fallback for copying by hand */
      listenForCopy() {
        if (this.copyFooter.hidden) return;
        this.clipboard = new Clipboard(this.copyButton, {
          target: () => this.citationContainer,
        });
        this.clipboard.on("success", () => {
          this.copyFallback.hidden = true;
          this.setCopied(true);
        });
        this.clipboard.on("error", () => {
          this.setCopied(false);
          this.copyFallback.hidden = false;
          this.copyInput.focus();
          this.updateCopyFallback();
        });
      },

      /** Update the manual copy text when a citation changes */
      updateCopyFallback() {
        if (this.copyFallback.hidden) return;
        this.copyInput.value = this.citationContainer.innerText;
        if (document.activeElement === this.copyInput) this.copyInput.select();
      },

      /**
       * Show “Copied!” briefly without resizing the button.
       * @param {boolean} copied Whether the copy succeeded
       */
      setCopied(copied) {
        clearTimeout(this.copyTimer);
        const button = this.copyButton;
        button.style.width = copied ? getComputedStyle(button).width : "";
        button.classList.toggle(CLASS_NAMES.success, copied);
        button.querySelector("i").className = copied
          ? CLASS_NAMES.checkIcon
          : CLASS_NAMES.copyIcon;
        button.querySelector("span").textContent = copied
          ? MESSAGES.copied
          : MESSAGES.copy;
        if (copied)
          this.copyTimer = setTimeout(() => this.setCopied(false), 500);
      },

      /** Show the citation dialog */
      show() {
        this.$el.modal("show");
      },

      /**
       * Remove the copy listener on `hidden`. If the dialog closes mid-fade,
       * Bootstrap can still fire `shown` after `hide` and attach the listener.
       */
      onHidden() {
        this.clipboard?.destroy();
        this.clipboard = null;
        this.setCopied(false);
        this.copyFallback.hidden = true;
        this.$el.detach();
      },

      /** Remove the citation dialog */
      onClose() {
        const modal = this.$el.data("modal");
        if (modal?.isShown) {
          this.$el.removeClass(CLASS_NAMES.fade).modal("hide");
        } else if (modal?.$backdrop) {
          // Removing the owner during fade-out cancels the pending hidden event.
          modal.removeBackdrop();
          this.onHidden();
        }
        this.citations.forEach((citation) => citation.remove());
        this.remove();
      },
    },
  );

  return CitationModalView;
});
