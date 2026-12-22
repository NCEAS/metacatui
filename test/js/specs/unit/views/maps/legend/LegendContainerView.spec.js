define([
  "views/maps/legend/LegendContainerView",
  "models/maps/Map",
  "models/maps/assets/MapAsset",
  "collections/maps/MapAssets",
  "/test/js/specs/shared/clean-state.js",
  "/test/js/specs/unit/views/maps/legend/LegendContainerViewHarness.js",
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  LegendContainerView,
  Map,
  MapAsset,
  MapAssets,
  cleanState,
  LegendContainerViewHarness,
  mapCSS,
) => {
  const expect = chai.expect;
  const COLORS_CONFIG = [{ color: "#1be3ee", value: 0 }];
  const SELECTORS = {
    header: ".legend-container__header",
    label: ".categorical-swatch__value",
    swatch: ".categorical-swatch__swatch",
    continuousSwatch: ".continuous-swatch__swatch",
    filterIcon: ".list-item__filter-icon",
  };

  describe("LegendContainerView Test Suite", () => {
    const styleId = "legendContainerTestStyles";
    before(() => MetacatUI.appModel.addCSS(mapCSS, styleId));
    after(() => MetacatUI.appModel.removeCSS(styleId));

    const state = cleanState(() => {
      const view = new LegendContainerView({
        el: document.createElement("div"),
        model: new Map(),
      });
      const harness = new LegendContainerViewHarness(view);

      return { view, harness };
    }, beforeEach);

    afterEach(() => state.view.remove());

    describe("Initialization", () => {
      it("creates an LegendContainerView instance", () => {
        expect(state.view).to.be.instanceof(LegendContainerView);
      });
    });

    describe("render", () => {
      it("shows the legend for the visible layers", () => {
        const layers = new MapAssets([
          {
            label: "layer 1",
            visible: false,
            originalVisibility: false,
            colorPalette: { colors: COLORS_CONFIG },
          },
          {
            label: "layer 2",
            visible: true,
            originalVisibility: true,
            colorPalette: { colors: COLORS_CONFIG },
          },
        ]);
        state.view.model.set("layers", layers);
        state.view.render();

        expect(state.harness.getContent().children()).to.have.lengthOf(1);
      });

      it("updates legend content when layers' visibility changes", () => {
        const layers = new MapAssets([
          {
            label: "layer 1",
            visible: false,
            originalVisibility: false,
            colorPalette: { colors: COLORS_CONFIG },
          },
          {
            label: "layer 2",
            visible: true,
            originalVisibility: true,
            colorPalette: { colors: COLORS_CONFIG },
          },
        ]);
        state.view.model.set("layers", layers);
        state.view.render();
        layers.at(0).set("visible", true);

        expect(state.harness.getContent().children()).to.have.lengthOf(2);
      });

      it("switches the legend between the count scale and the year filter", () => {
        const layer = new MapAsset({
          label: "Sites",
          colorPalettes: [
            {
              property: "count",
              label: "Count",
              paletteType: "continuous",
              colors: [
                { value: 0, color: "#ffffff" },
                { value: 25, color: "#bbbbff" },
                { value: 100, color: "#0000ff" },
              ],
            },
            {
              property: "year",
              colors: [
                { value: 2019, color: "#ff0000" },
                { value: 2020, color: "#00ff00" },
              ],
            },
          ],
          filters: [{ property: "year", values: [2019] }],
        });
        const [count, year] = layer.get("colorPalettes");
        const filter = layer.get("filters").at(0);
        expect(filter.get("allValues")).to.deep.equal([2019, 2020]);
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();
        const content = state.harness.getContent();
        expect(content.text()).to.include("Sites (Count)").and.include("100");
        const swatch = content.find(SELECTORS.continuousSwatch)[0];
        expect(swatch.style.backgroundImage).to.include("25%");
        expect(content.find("button")).to.have.length(0);

        layer.set("colorPalette", year);
        expect(content.text())
          .to.include("Sites (year)")
          .and.not.include("Count");
        const buttons = content.find("button");
        expect(buttons).to.have.length(2);
        expect(buttons[1].getAttribute("aria-pressed")).to.equal("false");
        buttons[1].click();
        expect(filter.get("values")).to.deep.equal([2019, 2020]);

        layer.set("colorPalette", count);
        expect(content.find("button")).to.have.length(0);
        // The removed year buttons should no longer respond to filter changes.
        filter.set("values", [2019]);
        expect(buttons[1].getAttribute("aria-pressed")).to.equal("true");

        layer.set("colorPalette", year);
        expect(content.find("button")[1].getAttribute("aria-pressed")).to.equal(
          "false",
        );
      });

      it("keeps the layer in the legend after being temporarily hidden", () => {
        // e.g. like a search refresh
        const layer = state.view.model.addAsset({
          label: "Dataset counts",
          colorPalette: { colors: COLORS_CONFIG },
        });
        layer.set("temporarilyHidden", true);
        state.view.render();
        layer.set("temporarilyHidden", false);
        expect(state.harness.getContent().children()).to.have.lengthOf(1);
      });

      it("shows the layer in the legend only when it's on and in range", () => {
        const layer = state.view.model.addAsset({
          label: "Streets",
          maxCameraHeight: 500,
          colorPalette: { colors: COLORS_CONFIG },
        });
        state.view.render();
        const content = state.harness.getContent();
        layer.updateCameraHeight(500);
        expect(content.children()).to.have.lengthOf(0);
        layer.updateCameraHeight(200);
        expect(content.children()).to.have.lengthOf(1);
        layer.updateCameraHeight(500);
        expect(content.children()).to.have.lengthOf(0);
        layer.setVisibility(false);
        layer.updateCameraHeight(200);
        expect(content.children()).to.have.lengthOf(0);
      });

      it("updates legend content when hideInLegend changes", () => {
        state.view.render();
        const layer = state.view.model.addAsset({
          label: "layer 1",
          visible: true,
          hideInLegend: true,
          colorPalette: { colors: COLORS_CONFIG },
        });

        // state.harness.getContent().children() is the list of legend items
        // currently rendered
        expect(state.harness.getContent().children()).to.have.lengthOf(0);

        layer.set("hideInLegend", false);
        expect(state.harness.getContent().children()).to.have.lengthOf(1);

        layer.set("hideInLegend", true);
        expect(state.harness.getContent().children()).to.have.lengthOf(0);
      });

      it("ignores layers without a colorPalette", () => {
        const layers = new MapAssets([{ label: "layer 1", visible: false }]);
        state.view.model.set("layers", layers);
        state.view.render();

        expect(state.harness.getContent().children()).to.have.lengthOf(0);
      });

      it("keeps focus on the category until the layer hides, then focuses the header", () => {
        const layers = new MapAssets([
          {
            type: "CustomDataSource",
            label: "Research structures",
            colorPalette: {
              property: "kind",
              colors: [
                { color: "#1be3ee", value: "station", label: "Field station" },
                { color: "#1b22ee", value: "tower", label: "Radio tower" },
              ],
            },
            filters: [{ property: "kind" }],
          },
        ]);
        const layer = layers.at(0);
        state.view.model.set("layers", layers);
        document.body.append(state.view.el);
        state.view.render();
        const header = state.view.el.querySelector(SELECTORS.header);
        header.click();

        const [station, tower] = state.harness
          .getContent()
          .find("button")
          .get();
        expect(station).to.exist;
        expect(station.textContent.trim()).to.equal("Field station");
        expect(station.getAttribute("aria-pressed")).to.equal("true");
        station.focus();
        station.click();
        expect(document.activeElement).to.equal(station);
        expect(station.getAttribute("aria-pressed")).to.equal("false");
        expect(layer.get("filters").at(0).get("values")).to.deep.equal([
          "tower",
        ]);
        const chip = station.querySelector(SELECTORS.swatch);
        const label = station.querySelector(SELECTORS.label);
        expect(Number(getComputedStyle(label).opacity))
          .to.be.greaterThan(Number(getComputedStyle(chip).opacity))
          .and.lessThan(1);

        tower.focus();
        tower.click();
        expect(layer.isVisible()).to.be.false;
        expect(document.activeElement).to.equal(header);

        layer.show();
        expect(
          state.harness.getContent().find('button[aria-pressed="true"]'),
        ).to.have.lengthOf(2);
      });

      it("shows allowed categories in their map colours and hides excluded ones", () => {
        const layer = new MapAsset({
          colorPalette: {
            property: "kind",
            colors: [
              { color: "#1be3ee", value: "station" },
              { color: "#1b22ee", value: "misc" },
              { color: "#111111", value: null, label: "Other" },
            ],
          },
          filters: [
            {
              property: "kind",
              allValues: ["tower", "station"],
              values: ["tower"],
            },
          ],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        const content = state.harness.getContent();
        const buttons = content.find("button").get();
        expect(
          buttons.map((button) => button.textContent.trim()),
        ).to.deep.equal(["station", "tower"]);
        expect(content.find(SELECTORS.filterIcon)).to.have.lengthOf(1);
        const [station, tower] = buttons;
        expect(
          tower.querySelector(SELECTORS.swatch).style.backgroundColor,
        ).to.equal("rgb(17, 17, 17)");
        expect(tower.getAttribute("aria-pressed")).to.equal("true");
        expect(station.getAttribute("aria-pressed")).to.equal("false");
        station.click();
        expect(station.getAttribute("aria-pressed")).to.equal("true");
        const filters = layer.get("filters");
        expect(filters.at(0).get("values")).to.deep.equal(["tower", "station"]);
        expect(filters.featureIsVisible({ kind: "misc" })).to.be.false;
        expect(filters.featureIsVisible({})).to.be.false;
        tower.click();
        expect(filters.at(0).get("values")).to.deep.equal(["station"]);
        expect(tower.getAttribute("aria-pressed")).to.equal("false");
      });

      it("shows the only allowed category without a button or filter icon", () => {
        const layer = new MapAsset({
          colorPalette: {
            property: "kind",
            colors: [
              { color: "#1be3ee", value: "station" },
              { color: "#1b22ee", value: "tower" },
            ],
          },
          filters: [{ property: "kind", allValues: ["tower"] }],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        const content = state.harness.getContent();
        expect(content.find(SELECTORS.label).text()).to.equal("tower");
        expect(content.find("button")).to.have.lengthOf(0);
        expect(content.find(SELECTORS.filterIcon)).to.have.lengthOf(0);
        content.find(SELECTORS.label)[0].click();
        expect(layer.isVisible()).to.be.true;
      });

      it("matches an empty property name and toggles the numeric value zero", () => {
        const layer = new MapAsset({
          label: "Observations",
          colorPalette: { property: "", colors: COLORS_CONFIG },
          filters: [{ property: "", allValues: [0, 1] }],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        state.harness.getContent().find(SELECTORS.label)[0].click();
        expect(layer.get("filters").at(0).get("values")).to.deep.equal([1]);
      });

      it("shows a single permitted value in the fallback colour without a button", () => {
        const layer = new MapAsset({
          label: "Observations",
          colorPalette: { property: "count", colors: COLORS_CONFIG },
          filters: [{ property: "count", allValues: [1] }],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        const content = state.harness.getContent();
        expect(content.find(SELECTORS.label).text()).to.equal("1");
        expect(
          content.find(SELECTORS.swatch)[0].style.backgroundColor,
        ).to.equal("rgb(27, 227, 238)");
        expect(content.find("button")).to.have.lengthOf(0);
      });

      it("uses the last palette colour for selected values missing from the palette", () => {
        const layer = new MapAsset({
          colorPalette: {
            property: "cover",
            colors: [
              { color: "#114477", value: "water", label: "H<sub>2</sub>O" },
              { color: "#337788", value: "trees", label: "Forest" },
            ],
          },
          filters: [{ property: "cover", values: [0, "Ice & <snow>"] }],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        const content = state.harness.getContent();
        expect(content.find("sub").text()).to.equal("2");
        const selected = content.find('button[aria-pressed="true"]').get();
        expect(
          selected.map((button) => button.textContent.trim()),
        ).to.deep.equal(["0", "Ice & <snow>"]);
        const { red, green, blue } = layer.getColor({ cover: 0 });
        const fallback = `rgb(${red * 255}, ${green * 255}, ${blue * 255})`;
        for (const button of selected) {
          const chip = button.querySelector(SELECTORS.swatch);
          expect(chip.style.backgroundColor).to.equal(fallback);
        }
        selected[0].click();
        expect(layer.get("filters").at(0).get("values")).to.deep.equal([
          "Ice & <snow>",
        ]);
        expect(layer.get("colorPalette").get("colors").length).to.equal(2);
      });

      it("ignores swatch clicks for a matching numeric filter", () => {
        const layer = new MapAsset({
          colorPalette: { property: "area", colors: COLORS_CONFIG },
          filters: [{ filterType: "numeric", property: "area", min: 10 }],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        state.harness.getContent().find(SELECTORS.label)[0].click();
        expect(layer.get("filters").at(0).get("values")).to.deep.equal([]);
      });

      it("ignores clicks on the default colour when there are no categories", () => {
        const layer = new MapAsset({
          colorPalette: {
            property: "kind",
            colors: [{ color: "#1be3ee", label: "Other" }],
          },
          filters: [{ property: "kind" }],
        });
        state.view.model.set("layers", new MapAssets([layer]));
        state.view.render();

        state.harness.getContent().find(SELECTORS.label)[0].click();
        expect(layer.get("filters").at(0).get("values")).to.deep.equal([]);
        expect(
          state.harness.getContent().find(SELECTORS.filterIcon),
        ).to.have.lengthOf(0);
      });

      it("ignores layers without colors config in the palette", () => {
        const layers = new MapAssets([
          { label: "layer 1", visible: false, palette: {} },
        ]);
        state.view.model.set("layers", layers);
        state.view.render();

        expect(state.harness.getContent().children()).to.have.lengthOf(0);
      });
    });

    describe("toggleExpanded", () => {
      it("toggles expanded status when triggered", () => {
        state.view.render();
        const button = state.view.el.querySelector(SELECTORS.header);
        expect(button.tagName).to.equal("BUTTON");
        expect(button.getAttribute("aria-expanded")).to.equal("false");
        expect(state.harness.isExpanded()).to.be.false;

        button.click();
        expect(button.getAttribute("aria-expanded")).to.equal("true");
        expect(state.harness.isExpanded()).to.be.true;

        button.click();
        expect(button.getAttribute("aria-expanded")).to.equal("false");
        expect(state.harness.isExpanded()).to.be.false;
      });
    });
  });
});
