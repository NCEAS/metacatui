"use strict";

define([
  "jquery",
  "underscore",
  "backbone",
  "models/maps/Feature",
  "models/maps/featureIdHelpers",
  "text!templates/maps/feature-info/feature-info.html",
], ($, _, Backbone, Feature, { FEATURE_ID_KEYS }, Template) => {
  const IFRAME_RESIZE_DELAY_MS = 250;
  const TILESET_TYPE = "Cesium3DTileset";

  /**
   * @class FeatureInfoView
   * @classdesc Shows the highlighted {@link Feature}. When the feature has a
   * {@link MapAsset}, the panel uses the layer's configured template and
   * includes a button to open {@link LayerDetailsView}. If the feature has no
   * label, the title uses a feature property or the feature ID.
   * @classcategory Views/Maps
   * @name FeatureInfoView
   * @augments Backbone.View
   * @screenshot views/maps/FeatureInfoView.png
   * @since 2.18.0
   * @constructs
   */
  const FeatureInfoView = Backbone.View.extend(
    /** @lends FeatureInfoView.prototype */ {
      /**
       * The type of View this is
       * @type {string}
       */
      type: "FeatureInfoView",

      /**
       * The HTML classes to use for this view's element
       * @type {string}
       */
      className: "feature-info",

      /**
       * The feature shown in the panel.
       * @type {Feature|null|undefined}
       */
      model: undefined,

      /**
       * The primary HTML template for this view
       * @type {Underscore.template}
       */
      template: _.template(Template),

      /**
       * A ContentTemplate object specifies a single template designed to render
       * information about the Feature.
       * @typedef {object} ContentTemplate
       * @since 2.19.0
       * @property {string} [name] - An identifier for this template.
       * @property {string[]} [options] - The list of keys (option names) that are
       * allowed for the given template. Only options with these keys will be passed to
       * the underscore.js template, regardless of what is configured in the
       * {@link MapConfig#FeatureTemplate}. When no options are specified, then the
       * entire Feature model will be passed to the template as JSON.
       * @property {string} template - The path to the HTML template. This will be used
       * with require() to load the template as needed.
       */

      /**
       * The list of available templates that format information about the Feature. The
       * last template in the list is the default template. It will be used when a
       * matching template is not found or one is not specified.
       * @type {ContentTemplate[]}
       * @since 2.19.0
       */
      contentTemplates: [
        {
          name: "story",
          template: "text!templates/maps/feature-info/story.html",
          options: [
            "title",
            "subtitle",
            "description",
            "thumbnail",
            "url",
            "urlText",
          ],
        },
        {
          name: "table",
          template: "text!templates/maps/feature-info/table.html",
        },
      ],

      /** @inheritdoc */
      events() {
        const events = {};
        // Close the layer details panel when the toggle button is clicked. Get the
        // class of the toggle button from the classes property set in this view.
        events[`click .${this.classes.toggle}`] = "close";
        // Open the Layer Details panel
        events[`click .${this.classes.layerDetailsButton}`] =
          "showLayerDetails";
        events[`click .${this.classes.zoomButton}`] = "zoomToFeature";
        return events;
      },

      /**
       * Classes that are used to identify the HTML elements that comprise this view.
       * @type {object}
       * @property {string} open The class to add to the outermost HTML element for this
       * view when the layer details view is open/expanded (not hidden)
       * @property {string} toggle The element in the template that acts as a toggle to
       * close/hide the info view
       * @property {string} layerDetailsButton The layer details button is added to the
       * view when the selected feature is associated with a layer (a MapAsset like a 3D
       * tileset). When clicked, it opens the LayerDetailsView for that layer.
       * @property {string} contentContainer The iframe that holds the content rendered
       * by the {@link FeatureInfoView#ContentTemplate}
       * @property {string} title The label/title at the very top of the Feature panel,
       * next to the close button.
       */
      classes: {
        open: "feature-info--open",
        toggle: "feature-info__toggle",
        layerDetailsButton: "feature-info__layer-details-button",
        zoomButton: "feature-info__zoom-button",
        contentContainer: "feature-info__content",
        title: "feature-info__label",
      },

      /**
       * Whether or not the layer details view is open
       * @type {boolean}
       */
      isOpen: false,

      /**
       * Collapses the iframe by setting its height to 0 and opacity to 0.
       * This is used when the feature info box opens for the first time so
       * the iFrame doesn't flash empty before it's ready.
       * @since 2.40.0
       */
      collapseiFrame() {
        const iFrame = this.elements?.iFrame;
        if (iFrame) {
          iFrame.style.height = "0";
          iFrame.style.opacity = "0";
        }
      },

      /**
       * Executed when a new FeatureInfoView is created
       * @param {object} [options] - A literal object with options to pass to the view
       */
      initialize(options) {
        // Get all the options and apply them to this view
        if (typeof options === "object") {
          Object.entries(options).forEach(([key, value]) => {
            this[key] = value;
          });
        }
      },

      /**
       * Renders this view
       * @returns {FeatureInfoView} Returns the rendered view element
       */
      render() {
        const view = this;
        const { classes } = view;

        // Show the feature info box as open if the view is set to have it open
        // already
        if (view.isOpen) {
          view.el.classList.add(view.classes.open);
        }

        // Insert the principal template into the view
        view.$el.html(
          view.template({
            classes,
          }),
        );

        const iFrame = view.el.querySelector(`.${classes.contentContainer}`);

        // Select the iFrame
        const iFrameDoc = iFrame.contentWindow.document;

        // Add a script that gets all of the CSS stylesheets from the parent and
        // applies them within the iFrame. Create a div within the iFrame to hold the
        // feature info template content.
        iFrameDoc.open();
        iFrameDoc.write(`
            <div id="content"></div>
            <script type="text/javascript">
            window.onload = function() {
                if (parent) {
                    var h = document.getElementsByTagName("head")[0];
                    var ss = parent.document.getElementsByTagName("style");
                    for (var i = 0; i < ss.length; i++)
                        h.appendChild(ss[i].cloneNode(true));
                }
            }
            </script>
            <style>
              body {
                background-color: transparent;
                color: var(--portal-col-neutral-8, var(--map-col-text__deprecate));
                font-family: var(--portal-body-font, "Helvetica Nueue", "Helvetica", "Arial", "Lato", "sans serif");
                margin: 0;
                box-sizing: border-box;
              }
            </style>
          `);
        iFrameDoc.close();

        // Identify the elements from the template that will be updated when the
        // Feature model changes
        view.elements = {
          title: view.el.querySelector(`.${classes.title}`),
          iFrame,
          iFrameContentContainer: iFrameDoc.getElementById("content"),
          layerDetailsButton: view.el.querySelector(
            `.${classes.layerDetailsButton}`,
          ),
          zoomButton: view.el.querySelector(`.${classes.zoomButton}`),
        };

        // Start collapsed so the panel does not flash at the browser's default
        // iframe height before content is rendered.
        this.collapseiFrame();

        view.changeModel(view.model);

        // Ensure the view's main element has the given class name
        view.el.classList.add(view.className);

        return view;
      },

      /**
       * Show the feature's title, content and actions.
       * @param {object} [options] Display options
       * @param {boolean} [options.collapseBeforeLoad] Collapse the iframe while
       * the first feature loads
       */
      updateContent({ collapseBeforeLoad = false } = {}) {
        const feature = this.model;
        const {
          iFrame,
          iFrameContentContainer,
          layerDetailsButton,
          zoomButton,
        } = this.elements;
        const mapAsset = feature.get("mapAsset");
        const detailsLayer = this.getDetailsLayer();
        this.elements.title.innerHTML = this.getFeatureTitle();

        // Collapse only when opening from a closed state. When switching between
        // selected features, keep the current height and transition directly to the
        // new content height.
        if (collapseBeforeLoad) {
          this.collapseiFrame();
        }

        this.getContent().then((html) => {
          if (feature !== this.model || !iFrame.isConnected) return;
          iFrameContentContainer.innerHTML = html;
          iFrame.style.opacity = 1;
          clearTimeout(this.resizeTimer);
          /**
           * Give images time to load before measuring the iframe.
           * @type {number|undefined}
           * @since 0.0.0
           */
          this.resizeTimer = setTimeout(
            () => this.updateIFrameHeight(),
            IFRAME_RESIZE_DELAY_MS,
          );
        });

        layerDetailsButton.style.display = detailsLayer ? "" : "none";
        if (detailsLayer) {
          layerDetailsButton.innerText = `See ${detailsLayer.get("label")} layer details`;
        }

        // Cesium can't zoom to an individual feature in a 3D tileset.
        zoomButton.style.display =
          !mapAsset || mapAsset.get("type") === TILESET_TYPE ? "none" : "";
      },

      /**
       * Fit the iframe to the content within the available window height.
       * @since 2.27.0
       */
      updateIFrameHeight() {
        const { iFrame, iFrameContentContainer } = this.elements;
        // Reserve space for the top bars, panel title, buttons and padding.
        const maxHeight = window.innerHeight - 336;
        const height = Math.min(maxHeight, iFrameContentContainer.scrollHeight);
        iFrame.style.height = `${height / 16}rem`;
        iFrame.style.opacity = 1;
      },

      /**
       * Get the inner HTML content to insert into the iFrame. The content will vary
       * based on the feature and if there is a template set on the parent Map Asset
       * model.
       * @since 2.19.0
       * @returns {Promise} Returns a promise that resolves to the content HTML
       * when ready, otherwise null
       */
      getContent() {
        let content = null;
        let templateOptions = this.model.toJSON();
        const mapAsset = this.model.get("mapAsset");
        const featureProperties = this.model.get("properties");
        const templateConfig = mapAsset
          ? mapAsset.get("featureTemplate")
          : null;
        const propertyMap = templateConfig ? templateConfig.options : {};
        const templateName = templateConfig ? templateConfig.template : null;
        const { contentTemplates } = this;

        // Given the name of a template configured in the MapAsset model, find the
        // matching template from the contentTemplates set on this view
        let contentTemplate = contentTemplates.find(
          (template) => template.name === templateName,
        );
        if (!contentTemplate) {
          contentTemplate = contentTemplates[contentTemplates.length - 1];
        }

        // To get variables to pass to the template, there must be properties set on
        // the feature and the selected content template must accept options
        if (
          contentTemplate &&
          contentTemplate.options &&
          templateConfig &&
          templateConfig.options
        ) {
          templateOptions = {};
          contentTemplate.options.forEach((prop) => {
            const key = propertyMap[prop];
            templateOptions[prop] = featureProperties[key] || "";
          });
        }

        // Return a promise that resolves to the content HTML
        return new Promise((resolve) => {
          if (contentTemplate) {
            // eslint-disable-next-line import/no-dynamic-require
            require([contentTemplate.template], (template) => {
              content = _.template(template)(templateOptions);
              resolve(content);
            });
          } else {
            resolve(null);
          }
        });
      },

      /**
       * Create a title for the feature info box
       * @since 2.19.0
       * @returns {string} The title for the feature info box
       */
      getFeatureTitle() {
        let title = "";
        let suffix = "";

        if (this.model) {
          // Get the layer/mapAsset model
          const mapAsset = this.model.get("mapAsset");

          const featureTemplate = mapAsset
            ? mapAsset.get("featureTemplate")
            : null;
          const properties = this.model.get("properties") ?? {};
          const assetName = mapAsset ? mapAsset.get("label") : null;
          let name = featureTemplate
            ? properties[featureTemplate.label]
            : this.model.get("label");

          // Build a title if the feature has no label. Check if the feature has a name,
          // title, ID, or identifier property. Search for these properties independent
          // of case. If none of these properties exist, use the feature ID provided by
          // the model.
          if (!name) {
            title = "Feature";

            const searchKeys = FEATURE_ID_KEYS.map((key) => key.toLowerCase());
            const propKeys = Object.keys(properties);
            const propKeysLower = propKeys.map((key) => key.toLowerCase());

            // Search by search key, since search keys are in order of preference. Find
            // the first matching key.
            const nameKeyLower = searchKeys.find((searchKey) =>
              propKeysLower.includes(searchKey),
            );

            // Then figure out which of the original property keys matches (we need it
            // in the original case).
            const nameKey = propKeys[propKeysLower.indexOf(nameKeyLower)];

            name = properties[nameKey] ?? this.model.get("featureID");

            if (assetName) {
              suffix = ` from ${assetName} Layer`;
            }
          }
          if (name) {
            title = `${title} ${name}`;
          }
          if (suffix) {
            title += suffix;
          }
        }

        // Do some basic sanitization of the title
        title = title.replace(/&/g, "&amp;");
        title = title.replace(/</g, "&lt;");
        title = title.replace(/>/g, "&gt;");
        title = title.replace(/"/g, "&quot;");
        title = title.replace(/'/g, "&#039;");

        return title;
      },

      /**
       * Find the feature's layer for the details button. Skip datasets hidden
       * from the Layers list.
       * @returns {MapAsset|null|undefined} The dataset or standalone layer, if any
       * @since 0.0.0
       */
      getDetailsLayer() {
        const owner = this.model?.get("mapAsset");
        const dataset = owner?.compoundLayer;
        if (dataset?.get("hideInLayerList")) return null;
        return dataset || owner;
      },

      /** Select the feature's layer to open its Layer Details panel */
      showLayerDetails() {
        this.getDetailsLayer()?.set("selected", true);
      },

      /**
       * Trigger an event from the parent Map model that tells the Map Widget to
       * zoom to the full extent of this feature in the map. Also make sure that the Map
       * Asset layer is visible in the map.
       */
      zoomToFeature() {
        const { model } = this;
        const mapAsset = model ? model.get("mapAsset") : false;
        if (mapAsset) {
          mapAsset.zoomTo(model);
        }
      },

      /**
       * Shows the feature info box
       */
      open() {
        this.el.classList.add(this.classes.open);
        this.isOpen = true;
      },

      /**
       * Hide the feature info box from view
       */
      close() {
        clearTimeout(this.resizeTimer);
        this.el.classList.remove(this.classes.open);
        this.isOpen = false;
        // After deselection, other features may still be loading from the URL.
        if (this.model && this.mapModel) {
          this.mapModel.clearFeatureRestoreSession();
        }
        // When the feature info panel is closed, remove the Feature model from the
        // Features collection. This will trigger the map widget to remove
        // highlighting from the feature.
        if (this.model && this.model.collection) {
          this.model.collection.remove(this.model);
        }
      },

      /**
       * Close the panel without clearing the map's selection.
       * @since 0.0.0
       */
      onClose() {
        this.stopListening();
        this.undelegateEvents();
        this.model = null;
        this.close();
      },

      /**
       * Update the content that's displayed in a feature info box, based on the
       * information in the Feature model. Open the panel if there is a Feature model,
       * or close it if there is no model or the model has only default values.
       */
      update() {
        if (!this.model || this.model.isDefault()) {
          if (this.isOpen) {
            this.close();
          }
        } else {
          const wasOpen = this.isOpen;
          this.open();
          this.updateContent({ collapseBeforeLoad: !wasOpen });
        }
      },

      /**
       * Follow the selected feature and close the panel if the selection is empty.
       * @param {Feature|null|undefined} newModel The feature to show, if any
       */
      changeModel(newModel) {
        // The map removes hidden views' features from the selection.
        if (this.model) this.stopListening(this.model, "change");
        this.model = newModel;
        if (newModel) this.listenTo(newModel, "change", this.update);
        this.update();
      },
    },
  );

  return FeatureInfoView;
});
