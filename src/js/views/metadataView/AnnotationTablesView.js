"use strict";

define([
  "jquery",
  "backbone",
  "common/TrustedContentUtilities",
  "models/viewService/ViewServiceDoc",
  "views/accordion/AccordionView",
  "views/AnnotationView",
], (
  $,
  Backbone,
  trustedContent,
  ViewServiceDoc,
  AccordionView,
  AnnotationView,
) => {
  const CLASS_NAMES = {
    container: "annotation-tables",
    section: "annotation-table",
    summary: "annotation-table__summary",
    toggle: "annotation-table__toggle",
    term: "annotation-table__term",
    info: "annotation-table__info",
    definition: "annotation-popover-definition",
    search: "annotation-table__search",
    workSearch: "annotation-table__work-search",
    popupReady: "annotation-table__popup-ready",
    caretRight: "icon-caret-right",
    caretDown: "icon-caret-down",
    infoIcon: "icon-info-sign",
    searchIcon: "icon-search",
    arrowIcon: "icon-arrow-right",
    work: "annotation-table__work",
    identifier: "annotation-table__identifier",
  };
  const MESSAGES = {
    summary(entries, groups) {
      const entryLabel = entries === 1 ? "entry" : "entries";
      const typeLabel = groups === 1 ? "type" : "types";
      return `${entries} related ${entryLabel} · ${groups} relationship ${typeLabel}`;
    },
    direction:
      "Relationships are shown from this dataset to each related work.",
    definition: "View definition",
    about: "About",
    findWork: "Find datasets that refer to",
    workPrompt: (isDOI) =>
      `Find datasets with this ${isDOI ? "DOI" : "URL"} in their annotations.`,
    searchCatalog: "Search the catalog",
    findRelationship: "Find datasets using",
  };
  const IDENTIFIER_ID_PREFIX = "work-identifier-";
  const PANEL_ID_PREFIX = "relationship-";
  const PLACEMENT = "afterFileTable";
  const TOGGLE = `.${CLASS_NAMES.toggle}`;
  const OPEN_POPUP = `.${CLASS_NAMES.popupReady}[aria-expanded="true"]`;

  /**
   * @class AnnotationTablesView
   * @classdesc Groups dataset annotations by property below the file table.
   * @classcategory Views/MetadataView
   * @augments Backbone.View
   * @since 0.0.0
   * @screenshot views/metadataView/AnnotationTablesView.png
   */
  const AnnotationTablesView = Backbone.View.extend(
    /** @lends AnnotationTablesView.prototype */
    {
      /** @inheritdoc */
      className: CLASS_NAMES.container,

      /** @inheritdoc */
      events: {
        [`click .${CLASS_NAMES.search}`](event) {
          AnnotationView.searchForAnnotation(event.currentTarget.dataset);
        },
        focusout(event) {
          const trigger = this.el.querySelector(OPEN_POPUP);
          if (!trigger || trigger === event.relatedTarget) return;
          // Fomantic inserts an inline popup immediately after its trigger.
          if (!trigger.nextElementSibling.contains(event.relatedTarget)) {
            $(trigger).popup("hide");
          }
        },
        keydown(event) {
          if (event.key !== "Escape") return;
          const trigger = this.el.querySelector(OPEN_POPUP);
          if (!trigger) return;
          $(trigger).popup("hide");
          trigger.focus();
        },
      },

      /**
       * Set up the sections for this dataset.
       * @param {object} options View options
       * @param {object[]} options.tables Sections in display order
       * @param {AnnotationView[]} options.annotations Dataset annotation pills
       */
      initialize({ tables, annotations }) {
        this.tables = tables;
        this.annotations = annotations;
        this.accordions = [];
        this.pills = [];
        this.hiddenGroups = [];
      },

      /**
       * Group annotations by property in the first matching section.
       * Keep repeated identifiers in document order.
       * @returns {object[]} Nonempty sections in config order
       */
      groupAnnotations() {
        const byProperty = new Map();
        this.annotations.forEach((annotation) => {
          const { property, value } = annotation;
          // jQuery can parse a numeric data-uri as a number.
          if (!property.uri || typeof value.uri !== "string") return;
          if (
            !trustedContent.isHttpUrl(value.uri) &&
            !MetacatUI.appModel.isDOI(value.uri)
          ) {
            return;
          }
          if (!byProperty.has(property.uri)) byProperty.set(property.uri, []);
          byProperty.get(property.uri).push(annotation);
        });

        const sections = [];
        this.tables.forEach(({ placement, title, properties = [] }) => {
          if (placement !== PLACEMENT) return;
          const groups = [];
          properties.forEach((property) => {
            const rows = byProperty.get(property.propertyURI);
            if (!rows) return;
            groups.push({ ...property, rows });
            // The first section that lists a property gets all its rows.
            byProperty.delete(property.propertyURI);
          });
          if (groups.length) sections.push({ title, groups });
        });
        return sections;
      },

      /**
       * Build a section for each table with matching annotations.
       * @returns {AnnotationTablesView} This view
       */
      render() {
        this.groupAnnotations().forEach(({ title, groups }) => {
          const count = groups.reduce(
            (total, group) => total + group.rows.length,
            0,
          );
          const showDirection = groups.some(({ heading }) => !heading);
          const section = document.createElement("section");
          section.className = CLASS_NAMES.section;
          const heading = document.createElement("h2");
          heading.textContent = title;
          const summary = document.createElement("p");
          summary.className = CLASS_NAMES.summary;
          summary.textContent = MESSAGES.summary(count, groups.length);
          section.append(heading, summary);
          if (showDirection) {
            const direction = document.createElement("p");
            direction.textContent = MESSAGES.direction;
            section.append(direction);
          }

          const accordion = this.renderAccordion(groups);
          this.accordions.push(accordion);
          section.append(accordion.el);
          this.el.append(section);
        });
        return this;
      },

      /**
       * Make one independently collapsible list per relationship.
       * @param {object[]} groups Relationships in display order
       * @returns {AccordionView} Collapsible lists of related works
       */
      renderAccordion(groups) {
        const items = groups.map(({ rows }, index) => ({
          itemId: String(index),
          content: this.renderWorks(rows),
        }));
        const setExpanded = (item, expanded) => {
          const { iconEl, titleContainer } = item;
          // On touch screens, Fomantic misses keyboard clicks outside the popup.
          this.$(OPEN_POPUP).popup("hide");
          iconEl.className = expanded
            ? CLASS_NAMES.caretDown
            : CLASS_NAMES.caretRight;
          titleContainer
            .querySelector(TOGGLE)
            .setAttribute("aria-expanded", expanded);
        };
        const accordion = new AccordionView({
          modelData: {
            items,
            styled: false,
            exclusive: false,
            animateChildren: false,
            selector: { trigger: TOGGLE },
            onOpening: (_model, item) => setExpanded(item, true),
            onClosing: (_model, item) => setExpanded(item, false),
          },
        }).render();

        groups.forEach((group, index) => {
          this.renderHeading(accordion.itemViews[index], group);
        });
        return accordion;
      },

      /**
       * Keep the caret inside the toggle and the info button beside the term.
       * @param {AccordionItemView} item Rendered accordion item
       * @param {object} group Relationship and its works
       */
      renderHeading(item, group) {
        const { contentContainer, iconEl, titleSpan, titleContainer } = item;
        const { heading, propertyURI, rows } = group;
        const term = rows[0].property.label;
        const propertyName = term || propertyURI;
        const label = heading || propertyName;
        titleSpan.textContent = `${label} (${rows.length})`;
        if (term && term !== label) {
          const termEl = document.createElement("span");
          termEl.className = CLASS_NAMES.term;
          termEl.textContent = term;
          titleSpan.append(" ", termEl);
        }

        const toggle = document.createElement("button");
        toggle.type = "button";
        toggle.className = CLASS_NAMES.toggle;
        contentContainer.id = PANEL_ID_PREFIX + item.cid;
        toggle.setAttribute("aria-controls", contentContainer.id);
        toggle.setAttribute("aria-expanded", "false");
        iconEl.className = CLASS_NAMES.caretRight;
        iconEl.setAttribute("aria-hidden", "true");
        toggle.append(iconEl, titleSpan);

        const info = this.createPopupButton({
          className: CLASS_NAMES.info,
          icon: CLASS_NAMES.infoIcon,
          label: `${MESSAGES.about} ${propertyName}`,
          position: "top left",
          renderContent: () =>
            this.renderRelationshipPopup(group, propertyName),
        });
        titleContainer.append(toggle, info);
      },

      /**
       * Link each work and keep its original URI for catalog searches.
       * @param {AnnotationView[]} rows Annotations for one relationship
       * @returns {HTMLUListElement} Works in document order
       */
      renderWorks(rows) {
        const list = document.createElement("ul");
        rows.forEach(({ value, el }) => {
          const { uri, label } = value;
          const doi = MetacatUI.appModel.DOItoURL(uri);
          const identifier = doi
            ? MetacatUI.appModel.removeAllDOIPrefixes(uri)
            : uri;
          const title = label || identifier;
          const link = document.createElement("a");
          link.className = CLASS_NAMES.work;
          link.href = doi || uri;
          link.textContent = title;

          const search = this.createPopupButton({
            className: CLASS_NAMES.workSearch,
            icon: CLASS_NAMES.searchIcon,
            label: `${MESSAGES.findWork} ${title}`,
            position: "top right",
            renderContent: () =>
              this.renderWorkPopup(title, uri, identifier, Boolean(doi)),
          });

          const details = document.createElement("div");
          details.append(link);
          if (label) {
            const description = document.createElement("span");
            description.id = `${IDENTIFIER_ID_PREFIX}${this.cid}-${this.pills.length}`;
            description.className = CLASS_NAMES.identifier;
            description.textContent = identifier;
            details.append(description);
            link.setAttribute("aria-describedby", description.id);
            search.setAttribute("aria-describedby", description.id);
          }

          const row = document.createElement("li");
          row.append(details, search);
          list.append(row);
          this.pills.push(el);
        });
        return list;
      },

      /**
       * Show which DOI or URL the catalog will search for.
       * @param {string} title Work title or identifier
       * @param {string} uri Original annotation URI for the search
       * @param {string} identifier DOI or URL as displayed in the row
       * @param {boolean} isDOI Whether the identifier is a DOI
       * @returns {DocumentFragment} Work search popup contents
       */
      renderWorkPopup(title, uri, identifier, isDOI) {
        const content = document.createDocumentFragment();
        const details = document.createElement("div");
        details.className = CLASS_NAMES.definition;
        details.textContent = identifier;
        const search = this.createSearchButton(title, uri);
        search.innerHTML = `${MESSAGES.searchCatalog} <i class="${CLASS_NAMES.arrowIcon}" aria-hidden="true"></i>`;
        content.append(MESSAGES.workPrompt(isDOI), details, search);
        return content;
      },

      /**
       * Show the relationship definition and offer a search by property.
       * @param {object} group One configured relationship and its rows
       * @param {string} term Relationship name or property URI
       * @returns {DocumentFragment} Relationship definition and search
       */
      renderRelationshipPopup(group, term) {
        const { propertyURI, definition } = group;
        const content = document.createDocumentFragment();
        const label = document.createElement("strong");
        label.textContent = term;
        content.append(label);

        const details = document.createElement("div");
        details.className = CLASS_NAMES.definition;
        if (definition) details.textContent = definition;
        if (trustedContent.isHttpUrl(propertyURI)) {
          const link = document.createElement("a");
          link.href = propertyURI;
          link.textContent = MESSAGES.definition;
          details.append(" ", link);
        }
        if (details.hasChildNodes()) content.append(details);

        const search = this.createSearchButton(term, propertyURI);
        search.innerHTML = `<i class="${CLASS_NAMES.searchIcon}" aria-hidden="true"></i>`;
        search.append(` ${MESSAGES.findRelationship} `, label.cloneNode(true));
        content.append(search);
        return content;
      },

      /**
       * Create a button that builds its popup on the first click.
       * Listen for clicks so keyboards also work on touch screens.
       * @param {object} options Popup button options
       * @param {string} options.className Button class
       * @param {string} options.icon Icon class
       * @param {string} options.label Accessible button name
       * @param {string} options.position Preferred Fomantic popup position
       * @param {Function} options.renderContent Builds the popup contents
       * @returns {HTMLButtonElement} Popup trigger
       */
      createPopupButton({ className, icon, label, position, renderContent }) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.setAttribute("aria-label", label);
        button.setAttribute("aria-expanded", "false");
        button.innerHTML = `<i class="${icon}" aria-hidden="true"></i>`;

        const initializePopup = () => {
          const markClosed = () =>
            button.setAttribute("aria-expanded", "false");
          $(button).popup({
            ...AnnotationView.POPUP_OPTIONS,
            on: "manual",
            position,
            html: renderContent(),
            onShow: () => button.setAttribute("aria-expanded", "true"),
            onHide: markClosed,
            onUnplaceable: markClosed,
          });
          button.classList.add(CLASS_NAMES.popupReady);
        };
        button.addEventListener("click", initializePopup, { once: true });
        button.addEventListener("click", () => $(button).popup("toggle"));
        return button;
      },

      /**
       * Create a catalog search button with the original annotation URI.
       * @param {string} label Work title or relationship name
       * @param {string} uri Original annotation URI to match in the catalog
       * @returns {HTMLButtonElement} Search control for the work or relationship
       */
      createSearchButton(label, uri) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = CLASS_NAMES.search;
        button.dataset.label = label;
        button.dataset.uri = uri;
        return button;
      },

      /**
       * Hide the original pills only after their replacements are in the page.
       * @param {HTMLElement} anchor File table container
       */
      mountAfter(anchor) {
        this.render();
        if (!this.pills.length) return;
        anchor.after(this.el);
        const { annotation, controlGroup } = ViewServiceDoc.CLASS_NAMES;
        const groups = new Set();
        this.pills.forEach((pill) => {
          pill.style.setProperty("display", "none");
          const group = pill.closest(`.${controlGroup}`);
          if (group) groups.add(group);
        });
        // Keep the original heading if any pills are still visible.
        groups.forEach((group) => {
          const pills = group.querySelectorAll(`.${annotation}`);
          if ([...pills].every((pill) => pill.style.display === "none")) {
            group.style.setProperty("display", "none");
            this.hiddenGroups.push(group);
          }
        });
      },

      /** Remove the tables and restore their pills */
      onClose() {
        // Removing a focused button can fire focusout after popup destruction.
        this.undelegateEvents();
        [...this.pills, ...this.hiddenGroups].forEach((el) =>
          el.style.removeProperty("display"),
        );
        // Calling "destroy" on an unused trigger would initialize a popup.
        this.$(`.${CLASS_NAMES.popupReady}`).popup("destroy");
        this.accordions.forEach((accordion) => {
          accordion.$el.accordion("destroy");
          // Let jQuery release handlers before the items detach their DOM nodes.
          accordion.remove();
          accordion.clearAllItems();
        });
        this.remove();
      },
    },
    { CLASS_NAMES },
  );

  return AnnotationTablesView;
});
