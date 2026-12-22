define([
  "jquery",
  "models/maps/Map",
  "views/maps/LayerDetailsView",
  "views/maps/LayerItemView",
  "views/maps/VectorFilterView",
  `text!${MetacatUI.root}/css/metacatui-common.css`,
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  $,
  MapModel,
  LayerDetailsView,
  LayerItemView,
  VectorFilterView,
  commonCSS,
  mapCSS,
) => {
  const { expect } = chai;
  const itemClasses = LayerItemView.CLASS_NAMES;
  const filterClasses = VectorFilterView.prototype.classes;
  const config = {
    type: "CompoundLayer",
    layerId: "water",
    label: "Water",
    description: "Dataset description",
    notification: { message: "Test notice" },
    downloadLink: "https://example.org/data",
    moreInfoLink: "https://example.org/about",
    assets: [
      {
        label: "Overview",
        layerId: "overview",
        minCameraHeight: 20000,
        cesiumOptions: { rectangle: [-128, 45, -127, 46] },
        colorPalettes: [{ property: "count" }, { property: "area" }],
      },
      {
        label: "Rivers",
        layerId: "rivers",
        description: "Annual surveys",
        filters: [
          { property: "year", allValues: [2020, 2021], values: [2020] },
        ],
        maxCameraHeight: 20000,
        attribution: "River team",
      },
      {
        label: "Lakes",
        layerId: "lakes",
        visible: false,
        attribution: "River team",
      },
    ],
  };

  describe("Compound layer details", () => {
    let map;
    let panel;
    let group;
    const setHeight = (height) =>
      map.get("interactions").set("cameraPosition", { height });
    const eyes = () => panel.$(`.${itemClasses.VISIBILITY_TOGGLE}`).get();
    const sliders = () => panel.$('[role="slider"]:visible').get();
    const palette = () =>
      panel.$(`.${panel.controls.classes.palette} .ui.dropdown`).data("view");
    const label = (input) =>
      input
        .getAttribute("aria-labelledby")
        .split(" ")
        .map((id) => {
          const el = document.getElementById(id);
          return el.getAttribute("aria-label") || el.textContent.trim();
        })
        .join(" ");

    function openPanel(overrides = {}) {
      map = new MapModel({ layers: [{ ...config, ...overrides }] });
      [group] = map.getAllLayers();
      setHeight(10000);
      panel = new LayerDetailsView({ model: group });
      document.body.append(panel.el);
      panel.el.style.width = "17rem";
      panel.open();
    }

    before(() =>
      MetacatUI.appModel.addCSS(
        commonCSS + mapCSS.replace(/^@import .*;/, ""),
        "compoundStyles",
      ),
    );
    after(() => MetacatUI.appModel.removeCSS("compoundStyles"));
    afterEach(() => panel.remove());

    it("aligns descriptions and controls with the view headings", () => {
      openPanel();
      expect(
        panel
          .$(`.${panel.classes.view} :is(h5, h6, [role="heading"])`)
          .get()
          .map((el) => el.textContent.trim()),
      ).to.deep.equal(["Overview", "Rivers", "Lakes"]);
      const { item, controls } = panel.views[1];
      const name = item.el.querySelector(`.${itemClasses.LABEL_TEXT}`);
      const left = name.getBoundingClientRect().left;
      expect(controls.description.el.getBoundingClientRect().left).to.equal(
        left,
      );
      const icons = controls.$(
        `.${controls.classes.label} > i[aria-hidden="true"]`,
      );
      expect(icons).to.have.length(2);
      icons.each((_, icon) => {
        expect(icon.getBoundingClientRect().left).to.equal(left);
      });
      const body = panel.el.querySelector(`.${panel.classes.body}`);
      expect(body.scrollWidth).to.be.at.most(body.clientWidth);
    });

    it("moves focus to the view's eye when zooming hides the focused control", () => {
      openPanel();
      const [overview, rivers] = eyes();
      expect(overview.getAttribute("aria-disabled")).to.equal("true");
      expect(panel.el.innerText)
        .to.include("Available when zoomed out")
        .and.include("Annual surveys");
      expect(sliders()).to.have.length(2);
      const stableSlider = sliders()[1];
      stableSlider.focus();
      setHeight(20000);
      expect(document.activeElement).to.equal(stableSlider);
      expect(panel.el.innerText)
        .to.include("Available when zoomed in")
        .and.not.include("Annual surveys");
      const select = palette();
      select.$selectUI.dropdown("setting", "transition", "none");
      select.$search[0].focus();
      select.$selectUI.dropdown("show");
      expect(select.$search.attr("aria-expanded")).to.equal("true");
      setHeight(19999);
      expect(document.activeElement).to.equal(overview);
      expect(select.$selectUI).to.be.null;
      const filter = panel
        .$(`.${filterClasses.valuesDropdownContainer} .ui.dropdown`)
        .data("view");
      filter.$search[0].focus();
      setHeight(20000);
      expect(document.activeElement).to.equal(rivers);
      expect(filter.$selectUI).to.be.null;
      expect(panel.el.scrollWidth).to.be.at.most(panel.el.clientWidth);
    });

    it("labels controls by view and shows the view when Color by changes", () => {
      openPanel();
      expect(sliders().map(label)).to.deep.equal([
        "Rivers Opacity",
        "Lakes Opacity",
      ]);
      expect(label(panel.el.querySelector('[role="combobox"]'))).to.equal(
        "Rivers year",
      );
      const [overview, rivers, lakes] = map.getRenderLayers();
      overview.setVisibility(false);
      group.setVisibility(false);
      setHeight(20000);
      expect(group.isSwitchedOn()).to.be.false;
      expect(label(palette().$search[0])).to.equal("Overview Color by");
      palette().model.set("selected", ["area"]);
      expect(overview.isVisible()).to.be.true;
      setHeight(10000);
      expect(rivers.isVisible()).to.be.true;
      expect(rivers.get("filters").at(0).get("values")).to.deep.equal([2020]);
      expect(lakes.isSwitchedOn()).to.be.false;
      map.resetLayerVisibility();
      setHeight(20000);
      expect(palette().model.get("selected")).to.deep.equal(["count"]);
    });

    it("includes the view name in the clear filter and Read more buttons", () => {
      const rivers = {
        ...config.assets[1],
        description: "Annual surveys ".repeat(30),
      };
      openPanel({
        assets: [rivers, { ...rivers, label: "Lakes", layerId: "lakes" }],
      });
      panel.views.forEach(({ controls }, index) => {
        const name = ["Rivers", "Lakes"][index];
        expect(label(controls.filter.valuesSelect.clearButton)).to.equal(
          `${name} Clear selected values`,
        );
        const { description } = controls;
        description.measurePreview();
        expect(label(description.button)).to.equal(`${name} Read more`);
        description.button.click();
        expect(label(description.button)).to.equal(`${name} Read less`);
      });
    });

    it("restores shared opacity and shows only the edited view when all views are off", () => {
      openPanel({ opacity: 0 });
      expect(sliders()).to.have.length(1);
      const [overview, rivers, lakes] = map.getRenderLayers();
      rivers.setFilterValues(rivers.get("filters").at(0), []);
      overview.setVisibility(false);
      setHeight(20000);
      palette().model.set("selected", ["area"]);
      expect(group.get("opacity")).to.equal(0.5);
      expect(overview.isVisible()).to.be.true;
      expect(rivers.isSwitchedOn()).to.be.false;
      expect(lakes.isSwitchedOn()).to.be.false;
      expect(sliders()[0].getAttribute("aria-valuetext")).to.equal("50%");
    });

    it("keeps dataset links and lists each credit once when a view fails", () => {
      openPanel({ attribution: '<b onclick="bad()">Survey</b>' });
      const [, rivers] = map.getRenderLayers();
      rivers.setError("Unavailable");
      expect(sliders()).to.have.length(1);
      expect(panel.el.innerText).to.include("Annual surveys");
      expect(
        panel.$(`.${panel.controls.classes.notification}`).text(),
      ).to.equal("Test notice");
      expect(
        panel
          .$(`.${panel.classes.actions} a`)
          .get()
          .map((a) => a.href),
      ).to.deep.equal([config.downloadLink, config.moreInfoLink]);
      const cite = panel.el.querySelector(`.${panel.classes.cite}`);
      cite.click();
      const dialog = panel.citationModal;
      expect(
        dialog.citationContainer.innerText.trim().split(/\s*\n+\s*/),
      ).to.deep.equal(["Survey", "River team"]);
      expect(dialog.$("[onclick]")).to.have.length(0);
      expect(dialog.copyFooter.hidden).to.be.false;
      dialog.$el.trigger($.Event("keyup", { which: 27 }));
      expect(document.activeElement).to.equal(cite);
      rivers.setReady();
      expect(sliders()).to.have.length(2);
      const next = new MapModel({
        layers: [{ ...config, assets: [{ label: "A" }, { label: "B" }] }],
      });
      panel.updateModel(next.getAllLayers()[0]);
      expect(panel.$(`.${panel.classes.cite}`)).to.have.length(0);
      setHeight(20000);
      expect(eyes()).to.have.length(2);
    });

    it("shows Cite for a view's credit and hides Zoom when no target is set", () => {
      openPanel();
      expect(panel.$(`.${panel.classes.cite}:visible`)).to.have.length(1);
      expect(panel.$(`.${panel.classes.zoom}:visible`)).to.have.length(0);
    });

    it("hides the action row and divider when there are no actions", () => {
      openPanel({
        downloadLink: null,
        moreInfoLink: null,
        assets: [{ label: "Rivers" }, { label: "Lakes" }],
      });
      const actions = panel.el.querySelector(`.${panel.classes.actions}`);
      expect(getComputedStyle(actions).display).to.equal("none");
    });

    it("zooms to the configured view and disables Zoom if that view fails", () => {
      openPanel({ zoomToLayerId: "overview" });
      const [overview, rivers, lakes] = map.getRenderLayers();
      overview.setVisibility(false);
      group.setVisibility(false);
      const fly = sinon.stub(map, "zoomTo");
      const zoom = panel.el.querySelector(`.${panel.classes.zoom}`);
      zoom.click();
      expect(fly.calledOnceWithExactly(overview)).to.be.true;
      expect(group.isSwitchedOn()).to.be.true;
      expect(overview.isSwitchedOn()).to.be.true;
      expect(lakes.isSwitchedOn()).to.be.false;
      expect(rivers.isVisible()).to.be.true;
      zoom.focus();
      overview.setError("Not available");
      expect(document.activeElement).to.equal(
        panel.el.querySelector(`.${panel.classes.toggle}`),
      );
      expect(zoom.hidden).to.be.false;
      expect(zoom.disabled).to.be.true;
      zoom.click();
      expect(fly.calledOnce).to.be.true;
      overview.setReady();
      expect(zoom.disabled).to.be.false;
      rivers.setVisibility(false);
      overview.setVisibility(false);
      zoom.click();
      expect(rivers.isSwitchedOn()).to.be.false;
      expect(lakes.isSwitchedOn()).to.be.false;
      expect(overview.isSwitchedOn()).to.be.true;
    });
  });
});
