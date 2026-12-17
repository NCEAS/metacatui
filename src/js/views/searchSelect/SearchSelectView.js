"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "semantic",
  "common/Utilities",
  "views/searchSelect/SeparatorView",
  "views/searchSelect/SearchSelectOptionsView",
  "models/searchSelect/SearchSelect",
], (
  $,
  _,
  Backbone,
  Semantic,
  Utilities,
  SeparatorView,
  OptionsView,
  SearchSelect,
) => {
  // The base class for the search select view
  const BASE_CLASS = "search-select";

  // Class names that we use in the view, including those from the dropdown
  // module
  const CLASS_NAMES = {
    inputLabel: [`${BASE_CLASS}-label`, "subtle"],
    popout: "popout-mode",
    accordion: "accordion-mode",
    chevronDown: "icon-chevron-down",
    chevronRight: "icon-chevron-right",
    dropdownIconRight: [
      Semantic.CLASS_NAMES.dropdown.base,
      "icon",
      "icon-on-right",
    ],
    accordionIcon: "accordion-mode-icon",
    popoutIcon: "popout-mode-icon",
    buttonStyle: Semantic.CLASS_NAMES.button.base,
    labeled: Semantic.CLASS_NAMES.button.labeled,
    compact: "compact",
    clear: "remove icon",
  };

  // The placeholder element needs both to work properly
  CLASS_NAMES.placeholder = [
    Semantic.CLASS_NAMES.dropdown.placeholder,
    Semantic.CLASS_NAMES.dropdown.text,
  ];

  // Classes to use for different types of messages
  const MESSAGE_TYPES = {
    error: {
      messageClass: "text-error",
      selectUIClass: "error",
    },
    warning: {
      messageClass: "text-warning",
      selectUIClass: "warning",
    },
    info: {
      messageClass: "text-info",
      selectUIClass: "",
    },
  };

  // The delimiter used to separate values in the dropdown
  const DELIMITER = ";";
  // Fomantic treats the delimiter as a shortcut. Keep semicolons searchable.
  const OPTION_ID_DELIMITER = "\n";
  const CLEAR_LABEL = "Clear selected values";
  const CLEAR_ICON = "×";

  const selectionCountText = (count, total) => `${count} of ${total} selected`;

  /**
   * @class SearchSelectView
   * @classdesc A select interface that allows the user to search from within
   * the options, and optionally select multiple items. Also allows the items to
   * be grouped, and to display an icon or image for each item.
   * @classcategory Views/SearchSelect
   * @augments Backbone.View
   * @since 2.14.0
   * @screenshot views/searchSelect/SearchSelectView.png
   */
  const SearchSelectView = Backbone.View.extend(
    /** @lends SearchSelectView.prototype */
    {
      /** @inheritdoc */
      type: "SearchSelect",

      /** @inheritdoc */
      className: BASE_CLASS,

      /**
       * The constructor function for the model that this view uses. Must be a
       * SearchSelect or an extension of it.
       * @type {function(new:SearchSelect, object=)}
       * @since 2.31.0
       */
      ModelType: SearchSelect,

      /**
       * Show a count in the field and keep selected options in the menu.
       * @type {boolean}
       * @since 0.0.0
       */
      showSelectionCount: false,

      /**
       * Use a listbox for a flat set of options. Keep focus in the search
       * field when the user picks an option or presses Escape.
       * @type {boolean}
       * @since 0.0.0
       */
      useListbox: false,

      /**
       * Options and selected values for the search select interface show a
       * tooltip with the description of the option when the user hovers over
       * the option. This object is passed to the Fomantic UI popup module to
       * configure the tooltip. Set to false to disable tooltips.
       * @see https://fomantic-ui.com/modules/popup.html#/settings
       * @type {object|boolean}
       * @since 2.31.0
       */
      tooltipSettings: {
        position: "top left",
        variation: `${Semantic.CLASS_NAMES.variations.inverted} ${Semantic.CLASS_NAMES.variations.mini}`,
        delay: {
          show: 450,
          hide: 10,
        },
        exclusive: true,
      },

      /** @inheritdoc */
      initialize(opts) {
        const options = opts || {};
        // Set options on the view and create the model
        const { modelAttrs, viewAttrs } = this.splitModelViewOptions(options);
        if (!options.model) this.createModel(modelAttrs);
        Object.assign(this, viewAttrs);
      },

      /**
       * Split the options passed to the view into model and view attributes.
       * @param {object} options The options passed to the view
       * @returns {object} An object with two keys: modelAttrs and viewAttrs
       * @since 2.31.0
       */
      splitModelViewOptions(options) {
        const modelAttrs = {};
        const viewAttrs = {};
        Object.keys(this.ModelType.prototype.defaults()).forEach((key) => {
          if (key in options) modelAttrs[key] = options[key];
        });
        // Include inherited view options, as Backbone does.
        _.allKeys(options).forEach((key) => {
          if (!Object.hasOwn(modelAttrs, key)) viewAttrs[key] = options[key];
        });
        return { modelAttrs, viewAttrs };
      },

      /**
       * Create a new SearchSelect model and set it on the view. If a model
       * already exists, it will be destroyed.
       * @param {object} [options] The options to pass to the model
       * @since 2.31.0
       */
      createModel(options) {
        const modelAttrs = options || {};

        if (this.model) {
          this.stopListening(this.model);
          this.model.destroy();
        }

        // Selected values can be part of other models
        if (modelAttrs.selected) {
          modelAttrs.selected = [...modelAttrs.selected];
        }
        this.model = new this.ModelType(modelAttrs);
      },

      /** @inheritdoc */
      render() {
        this.destroySelectUI();
        this.$el.empty();

        this.labelEl = this.createLabel();
        this.selectContainerEl = this.createSelectContainer();
        this.inputEl = this.createInput();
        this.iconEl = this.createIcon();
        this.placeholderEl = this.createPlaceholder();
        this.clearButton = this.createClearButton();
        this.menu = this.createMenu();
        this.menuEl = this.menu.el;

        this.el.append(this.labelEl || "", this.selectContainerEl || "");
        this.selectContainerEl.append(
          this.inputEl || "",
          this.iconEl || "",
          this.placeholderEl || "",
          this.clearButton || "",
          this.menuEl || "",
        );

        this.$selectUI = $(this.selectContainerEl);
        this.inactivate();
        this.showLoading();
        this.renderSelectUI();
        if (this.useListbox) this.setupListbox();
        this.showSelected();
        this.listenToModel();
        this.listenToSelectUI();
        this.checkForInvalidSelections();
        this.enable();
        this.hideLoading();

        return this;
      },

      /** Initialize the dropdown interface */
      renderSelectUI() {
        const view = this;
        const { $selectUI } = this;
        const options = this.model.get("options");

        $selectUI.dropdown({
          delimiter: view.showSelectionCount ? OPTION_ID_DELIMITER : DELIMITER,
          apiSettings: this.model.get("apiSettings"),
          // Don't let a search match across the label and its stored value.
          fullTextSearch: view.showSelectionCount ? "exact" : true,
          duration: 90,
          forceSelection: false,
          ignoreDiacritics: true,
          clearable: view.model.get("clearable"),
          allowAdditions: view.model.get("allowAdditions"),
          hideAdditions: false,
          allowReselection: true,
          useLabels: !view.showSelectionCount,
          onChange(value) {
            if (view.showSelectionCount) {
              if (!view.enabled) return;
              // IDs keep 0, "0" and "" distinct in the hidden input.
              const ids = $selectUI.dropdown("get values") || [];
              const values = ids.map((id) => options.get(id).get("value"));
              view.model.set("selected", values);
              return;
            }
            if (view.enabled) {
              // Fomantic escapes quotes in the hidden input. For single
              // selections, onChange gets the original value.
              const selected = view.model.get("allowMulti")
                ? $selectUI.dropdown("get values")
                : value;
              view.model.setSelected(selected ?? []);
            }
            // Fomantic adds the labels after the change event.
            requestAnimationFrame(() => {
              if (view.$selectUI !== $selectUI) return;
              view.addTooltipsToSelectionEls();
              view.addSeparators();
              view.addClickToTexts();
            });
          },
        });
        if (this.showSelectionCount) {
          $selectUI.dropdown("setting", {
            match: "text",
            message: { count: selectionCountText("{count}", options.length) },
            placeholder: selectionCountText(0, options.length),
          });
        }
        $selectUI.data("view", view);
      },

      /**
       * Link the search field to its listbox and current selection.
       * @since 0.0.0
       */
      setupListbox() {
        const { menuEl, placeholderEl, $selectUI } = this;
        placeholderEl.id = this.cid;
        this.$search = $selectUI.find(Semantic.DROPDOWN_SELECTORS.search);
        this.$search.attr({
          role: "combobox",
          "aria-autocomplete": "list",
          "aria-expanded": "false",
          "aria-controls": menuEl.id,
          "aria-describedby": placeholderEl.id,
        });
        if (this.labelEl) {
          menuEl.setAttribute("aria-labelledby", this.labelEl.id);
        }
        if (this.model.get("allowMulti")) {
          menuEl.setAttribute("aria-multiselectable", "true");
        }
        if (this.showSelectionCount) {
          placeholderEl.setAttribute("role", "status");
          // Fomantic would treat pasted search text as option IDs.
          this.$search.on("paste", (event) => event.stopPropagation());
        }
        this.bindListboxEvents();

        // Fomantic has no callback for changes to the highlighted option.
        this.menuObserver = new MutationObserver((changes) =>
          this.updateListbox(changes),
        );
        this.menuObserver.observe(menuEl, {
          attributeFilter: ["class"],
          subtree: true,
        });
      },

      /**
       * Sync changed options and identify the option Enter will choose.
       * @param {MutationRecord[]} [changes] Changes to the menu's CSS classes
       * @since 0.0.0
       */
      updateListbox(changes = []) {
        // Fomantic calls chosen options "active" and the highlight "selected".
        const { selected, active, filtered } = Semantic.CLASS_NAMES.dropdown;
        changes.forEach(({ target }) => {
          if (target.getAttribute("role") !== "option") return;
          const chosen = String(target.classList.contains(active));
          if (target.getAttribute("aria-selected") !== chosen) {
            target.setAttribute("aria-selected", chosen);
          }
        });

        if (this.$search.attr("aria-expanded") !== "true") return;
        const highlighted =
          this.menuEl.querySelector(`.${selected}:not(.${filtered})`) ||
          this.menuEl.querySelector(`.${active}:not(.${filtered})`);
        this.$search.attr("aria-activedescendant", highlighted?.id ?? null);
        // Fomantic can leave the bottom half of the last option out of view.
        if (changes.some(({ target }) => target === highlighted)) {
          highlighted.scrollIntoView({ block: "nearest" });
        }
      },

      /**
       * Track when the listbox opens and keep focus in the search field
       * when the user selects an option or presses Escape.
       * @since 0.0.0
       */
      bindListboxEvents() {
        const { $selectUI, $search } = this;
        $selectUI.dropdown("setting", {
          onShow: () => {
            if (this.showSelectionCount) {
              $selectUI.dropdown("select first unfiltered");
            }
            $search.attr("aria-expanded", "true");
            this.updateListbox();
            // Let the panel position the menu before Fomantic shows it.
            this.trigger("open");
          },
          onHide() {
            $search
              .attr("aria-expanded", "false")
              .removeAttr("aria-activedescendant");
          },
          templates: {
            message: (text) =>
              `<span role="status">${Utilities.encodeHTML(text)}</span>`,
          },
        });

        // Use mousemove because scrolling with the arrow keys can fire
        // mouseenter even when the pointer stays still.
        const { selected } = Semantic.CLASS_NAMES.dropdown;
        $selectUI.on("mousemove", '[role="option"]', ({ currentTarget }) => {
          if (currentTarget.classList.contains(selected)) return;
          $selectUI.dropdown("remove selected item");
          currentTarget.classList.add(selected);
        });

        const closeMenu = () => {
          // A pending search would reopen the menu after Escape.
          clearTimeout($selectUI.dropdown("internal", "timer"));
          $selectUI.dropdown("remove search term");
          $selectUI.dropdown("remove filtered item");
          $selectUI.dropdown("remove message");
          $selectUI.dropdown("hide", null, true);
        };
        if (!this.model.get("allowMulti")) {
          $selectUI.dropdown("setting", "action", (_text, value) => {
            $selectUI.dropdown("set selected", value);
            closeMenu();
          });
        }
        $search.on("keydown", (event) => {
          if (event.key !== "Escape" || !$selectUI.dropdown("is active")) {
            return;
          }
          event.stopPropagation();
          closeMenu();
        });
      },

      /**
       * Stop watching the menu and remove Fomantic's event handlers.
       * @since 0.0.0
       */
      destroySelectUI() {
        if (!this.$selectUI) return;
        this.menuObserver?.disconnect();
        this.$selectUI.dropdown("destroy");
        this.menu.remove();
        this.stopListening(this.menu.collection);
        this.$selectUI = null;
      },

      /**
       * Remove the dropdown and its view.
       * @returns {SearchSelectView} This view
       * @since 0.0.0
       */
      remove() {
        this.destroySelectUI();
        return Backbone.View.prototype.remove.call(this);
      },

      /**
       * Because we've modified the text elements to be hoverable to show the
       * tooltip, we needed to move them to a higher z-index which blocks the
       * click action on the dropdown input element. This function ensures that
       * the dropdown is shown when any part of the input is clicked, including
       * the selected text elements in a single-select dropdown.
       * @since 2.31.0
       */
      addClickToTexts() {
        const showMenu = () => {
          this.$selectUI.dropdown("show");
        };
        const texts = this.getTexts();
        if (!texts?.length) return;
        texts.forEach((text) => text.removeEventListener("click", showMenu));
        const text = this.getTexts()?.[0];
        if (!text) return;
        text.addEventListener("click", showMenu);
      },

      /**
       * Show the model's selection without writing it back to the model.
       * @since 2.31.0
       */
      showSelected() {
        const enabledBefore = this.enabled;
        this.enabled = false;
        try {
          if (this.showSelectionCount) {
            const ids = this.model
              .getSelectedModels()
              .map((option) => option.cid);
            this.$selectUI.dropdown("set exactly", ids);
          } else {
            // Add one at a time so that labels appear in the correct order.
            this.model.get("selected").forEach((value) => {
              this.$selectUI.dropdown("set selected", value);
            });
          }
        } finally {
          this.enabled = enabledBefore;
        }
      },

      /** @returns {HTMLElement[]} Labels for the selected dropdown values */
      getLabels() {
        return Array.from(
          this.selectContainerEl.querySelectorAll(
            `:scope ${Semantic.DROPDOWN_SELECTORS.label}`,
          ),
        );
      },

      /** @returns {HTMLElement[]} Text elements for the selected value */
      getTexts() {
        // default text is the placeholder
        return Array.from(
          this.selectContainerEl.querySelectorAll(
            `:scope ${Semantic.DROPDOWN_SELECTORS.text}:not(.${Semantic.CLASS_NAMES.dropdown.placeholder})`,
          ),
        );
      },

      /** Add tooltips to the selected labels or text elements */
      addTooltipsToSelectionEls() {
        const els = this.getLabels().concat(this.getTexts());
        els.forEach((el) => this.addTooltip(el));
      },

      /** Remove the separators between selected labels */
      removeAllSeparators() {
        this.separators?.forEach((sep) => sep.remove());
        this.separators = [];
      },

      /** Add separators between labels in the dropdown if required */
      addSeparators() {
        this.removeAllSeparators();
        const labels = this.getLabels();

        labels.forEach((label) => {
          const value = $(label).data("value");
          if (this.model.separatorRequired(value)) {
            this.addSeparator(label);
          }
        });
      },

      /**
       * Add a separator before the given label element
       * @param {HTMLElement} el The label element to add a separator before
       */
      addSeparator(el) {
        const separator = this.createSeparator();
        if (separator) {
          // Attach the separator to the label so that we can easily remove it
          // when the label is removed.
          $(el).data("separator", separator);
          // Add it before the label element.
          el.before(separator.el);
        }
      },

      /**
       * Update the view when certain model attributes change
       * @since 2.31.0
       */
      listenToModel() {
        this.stopListening(this.model);
        const view = this;
        const { $selectUI } = this;
        this.listenTo(this.model.get("options"), "add remove reset", () => {
          if (view.showSelectionCount) {
            // Refresh the option IDs and total count.
            view.render();
            return;
          }
          // A previously invalid selection may now be available.
          requestAnimationFrame(() => {
            if (view.$selectUI !== $selectUI) return;
            view.showSelected();
            view.checkForInvalidSelections();
            $selectUI.dropdown("save defaults");
            $selectUI.dropdown("refresh");
          });
        });
        this.listenTo(this.model, "change:submenuStyle", this.updateMenuMode);
        if (this.model.get("hideEmptyCategoriesOnSearch")) {
          this.listenTo(
            this.model,
            "change:searchTerm",
            (_model, searchTerm) => {
              if (searchTerm) {
                view.menu.hideEmptyCategories();
              } else {
                view.menu.showAllCategories();
              }
            },
          );
        }
      },

      /**
       * Listen to events from the select UI interface and update the model
       * @since 2.31.0
       */
      listenToSelectUI() {
        // Save the active search term in the model
        const updateSearchTerm = ({ type, target }) => {
          this.model.set("lastInteraction", type);
          this.model.set("searchTerm", target.value);
        };
        this.selectContainerEl.querySelectorAll("input").forEach((input) => {
          Object.assign(input, {
            onkeyup: updateSearchTerm,
            onblur: updateSearchTerm,
            onfocus: updateSearchTerm,
          });
        });
      },

      /**
       * Replace the options in the dropdown model.
       * @param {object|object[]} options Options grouped by category or listed
       * individually
       * @since 2.24.0
       */
      updateOptions(options) {
        this.model.updateOptions(options);
      },

      /**
       * Render a separator that highlights the other separators on hover.
       * @returns {SeparatorView} The rendered separator view
       * @since 2.15.0
       */
      createSeparator() {
        const separator = new SeparatorView({
          model: this.model,
          // hovering over one separator should highlight them all
          mouseEnterCallback: () =>
            this.separators.forEach((sep) => sep.highlight()),
          mouseOutCallback: () =>
            this.separators.forEach((sep) => sep.unhighlight()),
        });
        separator.render();
        if (!this.separators) this.separators = [];
        this.separators.push(separator);
        return separator;
      },

      /**
       * Show an error message if the user has selected an invalid value
       * @since 2.31.0
       */
      checkForInvalidSelections() {
        const view = this;
        const invalidSelections = view.model.hasInvalidSelections();
        if (invalidSelections) {
          view.showInvalidSelectionError(invalidSelections);
        } else {
          view.removeMessages();
        }
      },

      /**
       * Create the label for the search select interface
       * @returns {HTMLElement|null} The label element, or null if no label is
       * specified
       * @since 2.31.0
       */
      createLabel() {
        const inputLabel = this.model.get("inputLabel");
        if (!inputLabel) return null;
        const inputEl = document.createElement("label");
        inputEl.classList.add(...CLASS_NAMES.inputLabel);
        inputEl.textContent = inputLabel;
        return inputEl;
      },

      /**
       * Create the container for the select interface
       * @returns {HTMLElement} The select container element
       * @since 2.31.0
       */
      createSelectContainer() {
        const dropdownEl = document.createElement("div");
        const classesToAdd = [
          Semantic.CLASS_NAMES.base,
          Semantic.CLASS_NAMES.dropdown.dropdown,
          Semantic.CLASS_NAMES.dropdown.search,
          this.model.get("allowMulti")
            ? Semantic.CLASS_NAMES.dropdown.multiple
            : null,
          this.model.get("fluid")
            ? Semantic.CLASS_NAMES.variations.fluid
            : null,
          this.model.get("buttonStyle") ? CLASS_NAMES.buttonStyle : null,
          this.model.get("icon") ? Semantic.CLASS_NAMES.dropdown.icon : null,
          this.model.get("icon") ? CLASS_NAMES.labeled : null,
          this.model.get("icon")
            ? null
            : Semantic.CLASS_NAMES.dropdown.selection,
        ]
          .filter(Boolean)
          .flatMap((className) => className.split(" "));

        dropdownEl.classList.add(...classesToAdd);

        if (this.model.get("compact")) {
          this.el.classList.add(CLASS_NAMES.compact);
        }

        return dropdownEl;
      },

      /**
       * Store the selected values in a hidden form field.
       * @returns {HTMLInputElement} The field
       * @since 2.31.0
       */
      createInput() {
        const inputEl = document.createElement("input");
        inputEl.name = `${BASE_CLASS}-${this.cid}`;
        inputEl.type = "hidden";
        return inputEl;
      },

      /**
       * Create the icon element for the select interface
       * @returns {HTMLElement} The icon element
       * @since 2.31.0
       */
      createIcon() {
        let icon = this.model.get("icon");
        icon = icon ? `icon-${icon}` : "dropdown";
        const iconEl = document.createElement("i");
        iconEl.classList.add("icon", icon);
        return iconEl;
      },

      /**
       * Give Fomantic a button for its clear action.
       * @returns {HTMLButtonElement|null} The clear button for a listbox
       * @since 0.0.0
       */
      createClearButton() {
        if (!this.useListbox || !this.model.get("clearable")) return null;
        const button = document.createElement("button");
        button.type = "button";
        button.className = CLASS_NAMES.clear;
        button.setAttribute("aria-label", CLEAR_LABEL);
        button.textContent = CLEAR_ICON;
        // Fomantic would also select the highlighted option on Enter.
        button.addEventListener("keydown", (event) => {
          if (event.key === "Enter") event.stopPropagation();
        });
        button.addEventListener("click", () => this.$search.trigger("focus"));
        return button;
      },

      /**
       * Create the placeholder element for the select interface
       * @returns {HTMLElement} The placeholder element
       * @since 2.31.0
       */
      createPlaceholder() {
        const placeholder = this.model.get("placeholderText");
        const placeholderEl = document.createElement("span");
        placeholderEl.classList.add(...CLASS_NAMES.placeholder);
        placeholderEl.textContent = placeholder;
        return placeholderEl;
      },

      /**
       * Create the dropdown menu for the select interface
       * @returns {OptionsView} The dropdown menu
       * @since 2.31.0
       */
      createMenu() {
        const menu = new OptionsView({
          collection: this.model.get("options"),
          tooltipOptions: this.tooltipSettings,
          mode: this.model.get("submenuStyle"),
          useListbox: this.useListbox,
          useOptionId: this.showSelectionCount,
        });
        menu.render();
        return menu;
      },

      /**
       * Convert the submenu style to the style set in the model
       * @param {boolean} [force] Set to true to force the view to update
       * @since 2.31.0
       */
      updateMenuMode(force = false) {
        const mode = this.model.get("submenuStyle");
        this.menu.updateMode(mode, force);
      },

      /**
       * Show a message indicated that some of the selected values are not valid
       * choices.
       * @param {string[]} opts The values that are not valid choices
       */
      showInvalidSelectionError(opts) {
        let msg = "";
        if (opts?.length) {
          msg += Utilities.encodeHTML(opts.join(", "));
          if (opts.length > 1) {
            msg += " are not valid options. ";
          } else {
            msg += " is not a valid option. ";
          }
        }

        msg += "Please select from the available options.";

        this.showMessage(msg, "error", true);
      },

      /**
       * Get the option model given a dropdown text or label element. Label
       * elements are used for multi-select dropdowns, the value is a data
       * attribute. Text elements are for single-select dropdowns, so the value
       * is the current selection.
       * @param {HTMLElement} el The text or label element
       * @returns {SearchSelectOption|null|undefined} The matching option, null
       * for a missing element or value, or undefined when no option matches
       * @since 2.31.0
       */
      optionFromSelectionEl(el) {
        if (!el) return null;
        const value =
          $(el).data("value") || this.$selectUI.dropdown("get value");
        if (!value && value !== 0) return null;
        return this.model.get("options").getOptionByLabelOrValue(value);
      },

      /**
       * Create HTML for a tooltip for a given option. By default this method
       * returns the description of the option, but can be overridden in
       * extended SearchSelectViews to return a custom HTML string based on the
       * option.
       * @param {SearchSelectOption|null|undefined} option The option to create
       * a tooltip for
       * @param {JQuery} _$element The element to attach the tooltip to
       * @returns {string|null} An HTML string to use for the content of the
       * tooltip
       * @since 2.31.0
       */
      tooltipHTML(option, _$element) {
        return option?.get("description") || null;
      },

      /**
       * Add a tooltip to a given element using the description in the options
       * object that's set on the view.
       * @param {HTMLElement} element The element that gets the tooltip
       * @param  {object} [settings] Additional settings to override those set
       * in view.tooltipSettings
       */
      addTooltip(element, settings) {
        // Tooltips are disabled when tooltipSettings is false
        const viewSettings = this.tooltipSettings;
        if (!viewSettings) return;

        const $element = $(element);
        const opt = this.optionFromSelectionEl(element);
        const html = this.tooltipHTML(opt, $element);
        if (!html) return;

        $element.popup({
          html,
          ...viewSettings,
          ...settings,
        });
      },

      /** Visually indicate that the select interface is enabled */
      enable() {
        this.enabled = true;
        this.$search?.attr("aria-disabled", "false");
        if (this.clearButton) this.clearButton.disabled = false;
        this.selectContainerEl.classList.remove(
          Semantic.CLASS_NAMES.dropdown.disabled,
        );
      },

      /** Visually indicate that the select interface is inactive */
      inactivate() {
        this.enabled = false;
        this.$search?.attr("aria-disabled", "true");
        if (this.clearButton) this.clearButton.disabled = true;
        this.selectContainerEl.classList.add(
          Semantic.CLASS_NAMES.dropdown.disabled,
        );
      },

      /**
       * Show an error, warning, or informational message, and highlight the
       * select interface in an appropriate colour.
       * @param  {string} message The message to display. Use an empty string to
       * only highlight the select interface without showing any message text
       * @param  {string} [type] one of "error", "warning", or "info"
       * @param  {boolean} [removeOnChange] set to true to remove the message as
       * soon as the user changes the selection
       */
      showMessage(message, type = "info", removeOnChange = true) {
        if (!this.selectContainerEl) return;

        let level = typeof type === "string" ? type.toLowerCase() : "info";
        if (!Object.hasOwn(MESSAGE_TYPES, level)) {
          level = "info";
        }

        this.removeMessages();
        const { selectUIClass, messageClass } = MESSAGE_TYPES[level];
        if (selectUIClass) this.selectContainerEl.classList.add(selectUIClass);

        if (typeof message === "string" && message.length) {
          this.message = document.createElement("p");
          this.message.className = messageClass;
          this.message.style.margin = "0.2rem";
          this.message.innerHTML = `<small>${message}</small>`;
        }

        if (this.message) this.el.append(this.message);

        if (removeOnChange) {
          this.listenToOnce(this.model, "change:selected", this.removeMessages);
        }
      },

      /** Remove all messages and classes set by the showMessage function */
      removeMessages() {
        if (!this.selectContainerEl) return;
        const classes = Object.values(MESSAGE_TYPES)
          .map((type) => type.selectUIClass)
          .filter(Boolean);
        this.selectContainerEl.classList.remove(...classes);
        this.message?.remove();
        this.message = null;
      },

      /** Visually indicate that dropdown options are loading */
      showLoading() {
        this.selectContainerEl.classList.add(
          Semantic.CLASS_NAMES.dropdown.loading,
        );
      },

      /** Remove the loading spinner set by the showLoading */
      hideLoading() {
        this.selectContainerEl.classList.remove(
          Semantic.CLASS_NAMES.dropdown.loading,
        );
      },

      /**
       * Remove the selected values from the dropdown interface and from the
       * model.
       * @param {boolean} [silent] Set to true to prevent the dropdown and the
       * model from triggering change events
       * @param {boolean} [closeMenu] Set to true to close the dropdown menu
       * @since 2.31.0
       */
      reset(silent = false, closeMenu = true) {
        this.$selectUI.dropdown("clear", silent);
        this.model.set("selected", [], { silent });
        if (closeMenu) this.$selectUI.dropdown("hide");
      },
    },
  );

  return SearchSelectView;
});
