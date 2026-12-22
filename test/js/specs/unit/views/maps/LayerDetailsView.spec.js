define([
  "jquery",
  "views/maps/LayerDetailsView",
  "views/maps/LayerNavigationView",
  "views/maps/LayerOpacityView",
  "views/maps/VectorFilterView",
  "models/maps/assets/MapAsset",
  "collections/maps/VectorFilters",
], (
  $,
  LayerDetailsView,
  LayerNavigationView,
  LayerOpacityView,
  VectorFilterView,
  MapAsset,
  VectorFilters,
) => {
  const { expect } = chai;
  const CLASS_NAMES = {
    infoDescription: "layer-info__description",
    infoLinks: "layer-info__links",
  };
  const zoomButton = `.${LayerNavigationView.prototype.classes.extentButton}`;
  const opacityClasses = LayerOpacityView.prototype.classes;
  const opacitySlider = `.${opacityClasses.sliderContainer}`;
  const filterProperty = `.${VectorFilterView.prototype.classes.filterPropertyDropdownContainer}`;
  const filterValues = `.${VectorFilterView.prototype.classes.valuesDropdownContainer}`;

  describe("LayerDetailsView Test Suite", () => {
    let view;

    function openPanel(asset) {
      view = new LayerDetailsView({ model: asset });
      document.body.append(view.el);
      view.render();
      view.open();
    }

    afterEach(() => {
      view.remove();
    });

    function expectControlsVisible(visible) {
      expect(view.$(zoomButton).is(":visible"), "Zoom to extent").to.equal(
        visible,
      );
      expect(view.$(opacitySlider).is(":visible"), "opacity slider").to.equal(
        visible,
      );
    }

    it("shows the layer and restores cleared filters when zooming to its extent", () => {
      const zoomTo = sinon.stub();
      const filters = new VectorFilters([
        { property: "year", allValues: [2019, 2020], values: [2019] },
      ]);
      const asset = new MapAsset({
        visible: false,
        filters,
        mapModel: { zoomTo },
      });
      filters.at(0).set("values", []);
      openPanel(asset);
      expect(asset.isVisible()).to.be.false;
      const shown = sinon.spy();
      asset.once("change:visible", shown);

      view.el.querySelector(zoomButton).click();

      expect(asset.isVisible()).to.be.true;
      expect(filters.at(0).get("values")).to.deep.equal([2019, 2020]);
      expect(zoomTo.calledOnceWithExactly(asset)).to.be.true;
      expect(shown.calledBefore(zoomTo)).to.be.true;
    });

    for (const hasFilters of [false, true]) {
      it(`keeps metadata visible through an error and restores controls for a layer ${hasFilters ? "with" : "without"} filters`, () => {
        const description = "Monthly streamflow observations";
        const moreInfoLink = "https://example.org/dataset";
        const downloadLink = "https://example.org/streamflow.csv";
        const asset = new MapAsset({
          status: "ready",
          description,
          moreInfoLink,
          downloadLink,
          filters: hasFilters
            ? new VectorFilters([
                { property: "year", allValues: [2020, 2021], values: [2020] },
              ])
            : undefined,
        });
        openPanel(asset);

        function expectPanelState(controlsVisible) {
          expect(
            view.$(`.${CLASS_NAMES.infoDescription}:visible`).text(),
          ).to.equal(description);
          const links = view.$(`.${CLASS_NAMES.infoLinks} a:visible`).get();
          expect(links.map((link) => link.href)).to.have.members([
            moreInfoLink,
            downloadLink,
          ]);
          expectControlsVisible(controlsVisible);
          expect(view.$(filterValues).is(":visible"), "filter values").to.equal(
            hasFilters && controlsVisible,
          );
        }

        expectPanelState(true);

        asset.setError("Layer unavailable");
        expectPanelState(false);

        asset.setReady();
        expectPanelState(true);
      });
    }

    it("keeps the current layer's controls visible when the previous layer reports an error", () => {
      const rivers = new MapAsset({ label: "Rivers", status: "ready" });
      const lakes = new MapAsset({
        label: "Lakes",
        status: "ready",
        filters: new VectorFilters([
          { property: "depth", allValues: [10, 20], values: [10] },
        ]),
      });
      openPanel(rivers);
      view.updateModel(lakes);
      expectControlsVisible(true);

      rivers.setError("Layer unavailable");

      expect(
        view.el.querySelector(`.${view.classes.label}`).textContent,
      ).to.equal("Lakes");
      expectControlsVisible(true);
      expect(view.$(filterValues).is(":visible")).to.be.true;
    });

    it("stops rebuilding the previous layer's value menu after a switch", () => {
      const renderValues = sinon.spy(
        VectorFilterView.prototype,
        "renderValueSelect",
      );
      try {
        const filters = new VectorFilters([
          { property: "year", allValues: [2020, 2021], values: [] },
        ]);
        openPanel(new MapAsset({ status: "ready", filters }));
        view.updateModel(new MapAsset({ status: "ready" }));
        renderValues.resetHistory();

        filters.at(0).set("allValues", [2020, 2021, 2022]);

        expect(renderValues.called).to.be.false;
      } finally {
        renderValues.restore();
      }
    });

    it("shows the saved selection when switching filter properties", () => {
      const filters = new VectorFilters([
        {
          filterType: "categorical",
          property: "year",
          allValues: [2020, 2021],
          values: [2020],
        },
        {
          filterType: "categorical",
          property: "depth",
          allValues: [10, 20, 30],
          values: [20, 30],
        },
      ]);
      const asset = new MapAsset({ status: "ready", filters, visible: false });
      openPanel(asset);
      const filtersChanged = sinon.spy();
      asset.on("change:filters", filtersChanged);

      view
        .$(`${filterProperty} .ui.dropdown`)
        .dropdown("set selected", "depth");

      const valueSelect = view.$(`${filterValues} .ui.dropdown`).data("view");
      expect(valueSelect.model.get("selected")).to.deep.equal([20, 30]);
      expect(
        filters.map((filter) => filter.pick("property", "allValues", "values")),
      ).to.deep.equal([
        { property: "year", allValues: [2020, 2021], values: [2020] },
        { property: "depth", allValues: [10, 20, 30], values: [20, 30] },
      ]);
      expect(filtersChanged.called).to.be.false;
      expect(asset.isVisible()).to.be.false;
    });

    it("updates only the filter with a property name that contains a quote", () => {
      const asset = new MapAsset({
        filters: [
          { property: "year", allValues: [2020, 2021] },
          { property: 'depth (")', allValues: [10, 20] },
        ],
      });
      openPanel(asset);
      const select = view.$(`${filterProperty} .ui.dropdown`).data("view");
      select.$selectUI.dropdown("setting", "transition", "none");
      select.$search[0].click();
      select.menuEl.querySelectorAll('[role="option"]')[1].click();
      const values = view.$(`${filterValues} .ui.dropdown`).data("view");
      values.$search[0].click();
      values.menuEl.querySelector('[role="option"]').click();

      const [years, depths] = asset.get("filters").models;
      expect(years.get("values")).to.deep.equal([2020, 2021]);
      expect(depths.get("values")).to.deep.equal([20]);
    });

    it("starts on an editable property and keeps the numeric filter in effect", () => {
      const asset = new MapAsset({
        status: "ready",
        filters: new VectorFilters([
          { filterType: "numeric", property: "area", max: 10000 },
          { property: "region", allValues: [] },
          { property: "year", allValues: [2020, 2021], values: [2020] },
          { property: "depth", allValues: [10, 20], values: [10] },
        ]),
      });
      openPanel(asset);

      const propertySelect = view.$(`${filterProperty} .ui.dropdown`);
      expect(propertySelect.dropdown("get value")).to.equal("year");
      expect(
        propertySelect
          .find(".menu .item")
          .get()
          .map((item) => item.dataset.value),
      ).to.deep.equal(["year", "depth"]);
      expect(asset.featureIsVisible({ area: 5000, year: 2020, depth: 10 })).to
        .be.true;
      expect(asset.featureIsVisible({ area: 12000, year: 2020, depth: 10 })).to
        .be.false;
    });

    it("labels the year dropdown and still shows only towers", () => {
      const asset = new MapAsset({
        status: "ready",
        filters: [
          { property: "kind", values: ["tower"] },
          { property: "year", allValues: [2020, 2021] },
        ],
      });
      openPanel(asset);

      const label = view.el.querySelector(`${filterProperty} label`);
      expect(label.textContent).to.equal("year");
      expect(view.$(`${filterProperty} .ui.dropdown`)).to.have.lengthOf(0);
      const { search } = $.fn.dropdown.settings.selector;
      const input = view.$(filterValues).find(search)[0];
      expect(input.getAttribute("aria-labelledby")).to.equal(label.id);
      expect(asset.featureIsVisible({ year: 2020, kind: "tower" })).to.be.true;
      expect(asset.featureIsVisible({ year: 2020, kind: "station" })).to.be
        .false;
    });

    it("omits the filter section when no filter offers a choice", () => {
      const asset = new MapAsset({
        status: "ready",
        filters: new VectorFilters([
          { filterType: "numeric", property: "depth", min: 10 },
          { property: "kind", allValues: ["tower"] },
        ]),
      });
      openPanel(asset);

      expect(view.$(filterProperty).length).to.equal(0);
      expect(view.el.textContent).not.to.include("Filter by Property");
      expectControlsVisible(true);
    });

    it("hides the layer before clearing the filter values", () => {
      const filters = new VectorFilters([
        { property: "year", allValues: [2020, 2021], values: [2020] },
      ]);
      const asset = new MapAsset({ status: "ready", filters });
      openPanel(asset);
      const visibilityDuringFilterChange = [];
      asset.on("change:filters", () => {
        visibilityDuringFilterChange.push(asset.isVisible());
      });

      const valueSelect = view.$(`${filterValues} .ui.dropdown`).data("view");
      valueSelect.model.setSelected([]);

      expect(visibilityDuringFilterChange).to.deep.equal([false]);
      expect(filters.at(0).get("values")).to.deep.equal([]);
    });

    it("shows 0% opacity and keeps an initially transparent layer hidden when the panel opens", () => {
      const asset = new MapAsset({ opacity: 0, visible: true });
      expect(asset.get("visible")).to.be.false;
      openPanel(asset);

      expect(view.$(opacitySlider).slider("value")).to.equal(0);
      expect(
        view.el.querySelector(`.${opacityClasses.label}`).textContent,
      ).to.equal("0%");
      expect(asset.get("opacity")).to.equal(0);
      expect(asset.get("visible")).to.be.false;
    });

    it("updates opacity and visibility together when the slider crosses 0%", () => {
      const filters = new VectorFilters([
        { property: "year", allValues: [2018, 2019], values: [2018] },
      ]);
      const asset = new MapAsset({ opacity: 0, filters });
      filters.at(0).set("values", []);
      openPanel(asset);
      const handle = view.$(`.${opacityClasses.handle}`);
      const states = [];
      asset.on("change:opacity", (layer) => {
        states.push(layer.pick("opacity", "visible"));
      });

      const { RIGHT, LEFT } = $.ui.keyCode;
      handle.trigger({ type: "keydown", keyCode: RIGHT }).trigger("keyup");
      expect(filters.at(0).get("values")).to.deep.equal([2018, 2019]);
      handle.trigger({ type: "keydown", keyCode: LEFT }).trigger("keyup");

      expect(states).to.deep.equal([
        { opacity: 0.01, visible: true },
        { opacity: 0, visible: false },
      ]);
    });

    it("cancels a slider move after the layer errors", () => {
      const asset = new MapAsset({ opacity: 0.5, visible: true });
      openPanel(asset);
      const handle = view.$(`.${opacityClasses.handle}`);

      asset.setError("Layer unavailable");
      handle
        .trigger({ type: "keydown", keyCode: $.ui.keyCode.RIGHT })
        .trigger("keyup");

      expect(asset.get("opacity")).to.equal(0.5);
      expect(asset.get("visible")).to.be.false;
      expect(view.$(opacitySlider).slider("value")).to.equal(0.5);
    });

    it("exposes the opacity handle as a named slider that follows the opacity", () => {
      const asset = new MapAsset({ opacity: 0.25 });
      openPanel(asset);
      const handle = view.el.querySelector(`.${opacityClasses.handle}`);
      expect(handle.getAttribute("role")).to.equal("slider");
      expect(handle.getAttribute("aria-label")).to.equal("Opacity");
      expect(handle.getAttribute("aria-valuetext")).to.equal("25%");

      asset.set("opacity", 0.8);

      expect(handle.getAttribute("aria-valuenow")).to.equal("80");
      expect(handle.getAttribute("aria-valuetext")).to.equal("80%");
    });

    it("moves the open opacity slider when the opacity changes elsewhere", () => {
      const asset = new MapAsset({ opacity: 0 });
      openPanel(asset);

      asset.set("opacity", 0.804);

      expect(view.$(opacitySlider).slider("value")).to.equal(0.8);
    });
  });
});
