define([
  "views/maps/MapView",
  "models/maps/Map",
  "common/SearchParams",
  "views/maps/VisualizationPanelView",
  "views/maps/LayerOpacityView",
], (
  MapView,
  MapModel,
  SearchParams,
  VisualizationPanelView,
  LayerOpacityView,
) => {
  const { expect } = chai;
  const opacitySlider = `.${LayerOpacityView.prototype.classes.sliderContainer}`;

  describe("MapView Test Suite", () => {
    let renderedMaps;

    function renderMap(options) {
      const view = new MapView(options);
      renderedMaps.push(view);
      // The feature info iframe needs an attached map element.
      view.el.style.display = "none";
      document.body.append(view.el);
      return view.render();
    }

    beforeEach(() => {
      renderedMaps = [];
      SearchParams.clearStateInUrl();
    });

    afterEach(() => {
      renderedMaps.forEach((view) => view.remove());
      SearchParams.clearStateInUrl();
    });

    describe("Initialization", () => {
      it("creates a MapView instance", () => {
        const view = new MapView();
        expect(view).to.be.instanceof(MapView);
      });
    });

    describe("Portal map", () => {
      it("destroys replaced map widgets and stops updating the old status bar", () => {
        const model = new MapModel({ layers: [], showToolbar: false });
        const view = renderMap({ model });
        const original = view.mapWidgetContainer;
        const widget = original.mapWidget.widget;
        const statusBar = original.statusBar;

        view.render();
        expect(widget.isDestroyed()).to.be.true;
        model.setUpInteractions();
        expect(original.statusBar).to.equal(statusBar);

        const replacement = view.mapWidgetContainer.mapWidget.widget;
        view.remove();
        expect(replacement.isDestroyed()).to.be.true;
      });

      it("has an additional portal indicator class", () => {
        const { portalIndicator } = MapView.CLASS_NAMES;
        const nonPortalMap = renderMap();
        const portalMap = renderMap({ isPortalMap: true });
        expect(nonPortalMap.el.classList.contains(portalIndicator)).to.equal(
          false,
        );
        expect(portalMap.el.classList.contains(portalIndicator)).to.equal(true);
      });
    });

    describe("Selecting a layer", () => {
      beforeEach(() => {
        sinon.stub(MapView.prototype, "renderMapWidget");
      });

      afterEach(() => {
        MapView.prototype.renderMapWidget.restore();
      });

      function expectOpenFor(panel, layer) {
        expect(panel.el.classList.contains(panel.classes.open)).to.be.true;
        expect(panel.$(`.${panel.classes.label}`).text().trim()).to.equal(
          layer.get("label"),
        );
      }

      it("keeps the selected layer open on rerender until the toolbar is hidden", () => {
        const map = new MapModel({
          showFeatureInfo: false,
          layers: [{ label: "Rivers" }, { label: "Lakes" }],
        });
        const [rivers, lakes] = map.getAllLayers();
        const view = renderMap({ model: map });
        rivers.set("selected", true);
        const oldPanel = view.layerDetails;
        const slider = oldPanel.$(opacitySlider);
        const panelSelector = `.${oldPanel.className}`;

        view.render();
        expect(oldPanel.el.isConnected).to.be.false;
        expect(slider.slider("instance")).to.be.undefined;
        expectOpenFor(view.layerDetails, rivers);
        lakes.set("selected", true);
        expectOpenFor(view.layerDetails, lakes);
        expect(view.$(panelSelector)).to.have.length(1);

        map.set("showToolbar", false);
        view.render();
        rivers.set("selected", true);
        expect(view.$(panelSelector)).to.have.length(0);
        expect(view.layerDetails).not.to.exist;
      });

      it("keeps the map's container and ignores selections after panel removal", () => {
        const map = new MapModel({
          layers: [{ label: "Rivers" }, { label: "Lakes" }],
        });
        const view = renderMap({ model: map });
        const mount = view.subElements.layerDetailsContainer;
        const [rivers, lakes] = map.getAllLayers();
        const panel = view.layerDetails;
        rivers.set("selected", true);
        expect(panel.el.parentElement).to.equal(mount);

        panel.remove();
        lakes.set("selected", true);
        expect(view.el.contains(mount)).to.be.true;
        expect(mount.childElementCount).to.equal(0);
        expect(panel.isOpen).to.be.false;
      });

      for (const method of ["onClose", "remove"]) {
        it(`removes the controls and citation dialog on ${method} and ignores later selections`, () => {
          const map = new MapModel({
            showFeatureInfo: false,
            layers: [
              {
                label: "Rivers",
                attribution: "River surveys",
                filters: [{ property: "year", values: [2020, 2021] }],
              },
              { label: "Lakes" },
            ],
          });
          const [rivers, lakes] = map.getAllLayers();
          const view = renderMap({ model: map });
          rivers.set("selected", true);
          const panel = view.layerDetails;
          const slider = panel.$(opacitySlider);
          const dropdown = panel.$(".ui.dropdown").data("view");
          const backdrops = document.querySelectorAll(".modal-backdrop").length;
          panel.el.querySelector(`button.${panel.classes.cite}`).click();
          const dialog = panel.citationModal;

          view[method]();
          expect(dialog.el.isConnected).to.be.false;
          expect(document.querySelectorAll(".modal-backdrop")).to.have.length(
            backdrops,
          );
          expect(slider.slider("instance")).to.be.undefined;
          expect(dropdown.$selectUI).to.be.null;
          rivers.set("opacity", 0.4);
          lakes.set("selected", true);
          expect(panel.$(opacitySlider)).to.have.length(0);
        });
      }

      it("closes Layer Details only when the selected dataset is removed", () => {
        const map = new MapModel({
          layers: [
            {
              label: "Water",
              layerId: "water",
              type: "CompoundLayer",
              assets: [
                { label: "Rivers", layerId: "rivers" },
                { label: "Lakes", layerId: "lakes" },
              ],
            },
            { label: "Forests" },
          ],
        });
        const [water, forests] = map.getAllLayers();
        const { layerDetails } = renderMap({ model: map });
        water.set("selected", true);
        map.removeAsset(forests);
        expectOpenFor(layerDetails, water);
        expect(layerDetails.$(opacitySlider)).to.have.length(2);
        map.removeAsset(water);
        water.assets.at(0).setError("Late failure");
        expect(layerDetails.isOpen).to.be.false;
        expect(layerDetails.$(opacitySlider)).to.have.length(0);
        map.addAsset(water);
        expect(water.get("selected")).to.be.false;
      });

      it("opens, switches, and closes layer details within one category", () => {
        const map = new MapModel({
          showFeatureInfo: false,
          layerCategories: [
            {
              label: "Water",
              layers: [{ label: "Rivers" }, { label: "Lakes" }],
            },
          ],
        });
        const [rivers, lakes] = map.getAllLayers();
        const { layerDetails } = renderMap({ model: map });

        rivers.set("selected", true);
        expectOpenFor(layerDetails, rivers);

        lakes.set("selected", true);
        expect(rivers.get("selected")).to.be.false;
        expect(lakes.get("selected")).to.be.true;
        expectOpenFor(layerDetails, lakes);

        layerDetails.el
          .querySelector(`.${layerDetails.classes.toggle}`)
          .click();
        expect(lakes.get("selected")).to.be.false;
        expect(layerDetails.el.classList.contains(layerDetails.classes.open)).to
          .be.false;
      });

      it("keeps the new layer's panel open when a layer in another category is deselected", () => {
        const map = new MapModel({
          showFeatureInfo: false,
          layerCategories: [
            { label: "Water", layers: [{ label: "Rivers" }] },
            { label: "Land", layers: [{ label: "Forests" }] },
          ],
        });
        const [rivers, forests] = map.getAllLayers();
        const { layerDetails } = renderMap({ model: map });

        rivers.set("selected", true);
        expectOpenFor(layerDetails, rivers);
        forests.set("selected", true);

        expect(rivers.get("selected")).to.be.false;
        expect(forests.get("selected")).to.be.true;
        expectOpenFor(layerDetails, forests);
      });

      it("closes the feature panel when Reset filters out the selected feature", () => {
        const map = new MapModel({
          showShareUrl: true,
          layers: [
            {
              layerId: "surveys",
              filters: [
                { property: "year", allValues: [2019, 2020], values: [2019] },
              ],
            },
          ],
        });
        const [layer] = map.getAllLayers();
        const { toolbar, featureInfo } = renderMap({ model: map });
        layer.setFilterValues(layer.get("filters").at(0), [2019, 2020]);
        map.selectFeatures([
          { mapAsset: layer, properties: { id: "survey", year: 2020 } },
        ]);
        expect(featureInfo.isOpen).to.be.true;
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.have.length(
          1,
        );

        const reset = toolbar.sectionElements.find(
          ({ linkEl }) => linkEl.textContent === "Reset",
        );
        reset.linkEl.click();

        expect(featureInfo.isOpen).to.be.false;
        expect(map.getSelectedFeatures()).to.have.length(0);
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          [],
        );
      });

      it("switches the open panel to the feature's layer when See layer details is clicked", () => {
        const map = new MapModel({
          layerCategories: [
            { label: "Water", layers: [{ label: "Rivers" }] },
            { label: "Land", layers: [{ label: "Forests" }] },
          ],
        });
        const [rivers, forests] = map.getAllLayers();
        const { layerDetails, featureInfo } = renderMap({ model: map });

        rivers.set("selected", true);
        map.selectFeatures([
          { featureID: "grove", mapAsset: forests, properties: {} },
        ]);
        expectOpenFor(layerDetails, rivers);

        featureInfo.elements.layerDetailsButton.click();

        expectOpenFor(layerDetails, forests);
        expect(rivers.get("selected")).to.be.false;
        expect(forests.get("selected")).to.be.true;
      });

      it("opens the feature's dataset and deselects it when switching categories", () => {
        const map = new MapModel({
          showShareUrl: true,
          layerCategories: [
            {
              label: "Water",
              layers: [
                {
                  label: "Lakes",
                  layerId: "lakes",
                  type: "CompoundLayer",
                  assets: [
                    {
                      label: "Outlines",
                      layerId: "outlines",
                      hideInLayerList: true,
                    },
                    { label: "Coverage", layerId: "coverage" },
                  ],
                },
              ],
            },
            { label: "Land", layers: [{ label: "Forests" }] },
          ],
        });
        const [lakes, forests] = map.getAllLayers();
        const outlines = lakes.assets.at(0);
        const { layerDetails, featureInfo } = renderMap({ model: map });
        map.selectFeatures([
          { featureID: "lake", mapAsset: outlines, properties: { id: "lake" } },
        ]);
        const button = featureInfo.elements.layerDetailsButton;
        expect(button.style.display).not.to.equal("none");
        expect(button.textContent).to.equal("See Lakes layer details");
        button.click();
        expectOpenFor(layerDetails, lakes);
        expect(outlines.get("selected")).to.be.false;
        forests.set("selected", true);
        expectOpenFor(layerDetails, forests);
        expect(lakes.get("selected")).to.be.false;
        lakes.setVisibility(false);
        expect(featureInfo.isOpen).to.be.false;
        expect(outlines.get("visible")).to.be.true;
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          [],
        );
        expectOpenFor(layerDetails, forests);
      });

      it("stops updating and resizing old feature iframes after rerender or removal", async () => {
        const map = new MapModel({
          layers: [
            {
              type: "CompoundLayer",
              layerId: "lakes",
              assets: [{ layerId: "outlines" }, { layerId: "coverage" }],
            },
          ],
        });
        const view = renderMap({ model: map });
        const [mapAsset] = map.getRenderLayers();
        const first = view.featureInfo;
        const content = sinon.stub(first, "getContent").resolves("Outline");
        map.selectFeatures([{ mapAsset, properties: { id: "lake" } }]);
        await Promise.resolve();
        expect(first.elements.iFrameContentContainer.textContent).to.equal(
          "Outline",
        );
        const resize = sinon.spy(first, "updateIFrameHeight");
        const feature = map.getSelectedFeatures().at(0);
        view.render();
        const second = view.featureInfo;
        expect(second.isOpen).to.be.true;
        view.remove();
        feature.set("label", "Changed");
        expect(content.calledOnce).to.be.true;
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(resize.called).to.be.false;
        expect(second.elements.iFrameContentContainer.textContent).to.equal("");
      });

      it("hides the layer details button for a dataset hidden from the list", () => {
        const map = new MapModel({
          layers: [
            {
              type: "CompoundLayer",
              layerId: "lakes",
              hideInLayerList: true,
              assets: [{ layerId: "outlines" }, { layerId: "coverage" }],
            },
          ],
        });
        const { featureInfo } = renderMap({ model: map });
        const [mapAsset] = map.getRenderLayers();
        map.selectFeatures([{ mapAsset, properties: { id: "lake" } }]);
        expect(featureInfo.elements.layerDetailsButton.style.display).to.equal(
          "none",
        );
      });
    });

    describe("Visualization panel restore", () => {
      it("opens the visualization panel when activeVisualizationUrl is already set", () => {
        const view = renderMap({
          model: new MapModel({
            activeVisualizationUrl: "https://example.org/app",
            showToolbar: false,
          }),
        });
        expect(
          view.el.querySelector(`.${VisualizationPanelView.CLASS_NAMES.open}`),
        ).to.not.equal(null);
      });

      it("clears feature restore encoding when the feature info panel is closed", () => {
        const map = new MapModel({
          showShareUrl: true,
          showToolbar: false,
        });
        const featureAttrs = {
          featureID: "dismiss-me",
          properties: {},
          mapAsset: null,
          featureObject: {},
          label: null,
        };

        map.featureRestoreSession = {
          requestedIds: ["dismiss-me"],
          cancelers: [],
          key: "dismiss-me",
        };
        map.set("restoreState", {
          activeFeatures: [{ featureId: "dismiss-me", layerId: null }],
        });
        map.selectFeatures([featureAttrs]);

        const view = renderMap({ model: map });
        view.featureInfo.close();

        expect(map.featureRestoreSession).to.equal(null);
        expect(map.get("restoreState")?.activeFeatures).to.deep.equal([]);
        expect(SearchParams.parseStateFromUrl().activeFeatures).to.deep.equal(
          [],
        );
      });
    });
  });
});
