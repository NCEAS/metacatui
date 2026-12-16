define([
  "jquery",
  "backbone",
  "models/maps/assets/MapAsset",
  "views/maps/LayerItemView",
  "views/maps/VectorFilterView",
  "views/maps/legend/LegendContainerView",
  "views/searchSelect/SearchSelectView",
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  $,
  Backbone,
  MapAsset,
  LayerItemView,
  VectorFilterView,
  LegendContainerView,
  SearchSelectView,
  mapCSS,
) => {
  const { expect } = chai;
  const { selector, className } = $.fn.dropdown.settings;
  const styleId = "vectorFilterTestStyles";

  describe("VectorFilterView value selection", () => {
    let view;
    let asset;
    let years;
    let regions;
    let legend;

    before(() => MetacatUI.appModel.addCSS(mapCSS, styleId));
    after(() => MetacatUI.appModel.removeCSS(styleId));

    beforeEach(() => {
      asset = new MapAsset({
        filters: [
          { property: "year", values: [2018, 2019] },
          {
            filterType: "categorical",
            property: "region",
            allValues: ["north", "south"],
            values: ["north"],
          },
          { property: "DN", allValues: [0, 1], values: [0] },
        ],
        colorPalette: {
          property: "year",
          colors: [2018, 2019, 2020].map((value) => ({
            value,
            label: `Season ${value}`,
          })),
        },
      });
      [years, regions] = asset.get("filters").models;
      view = new VectorFilterView({ model: asset });
      document.body.append(view.el);
      view.render();
    });

    afterEach(() => {
      legend?.remove();
      legend = null;
      view.remove();
    });

    function option(select, label) {
      const items = select.menuEl.querySelectorAll(selector.item);
      return Array.from(items).find(
        (item) => item.textContent.trim() === label,
      );
    }

    function expectSelection(labels, total) {
      const select = view.valuesSelect;
      expect(select.placeholderEl.textContent).to.equal(
        `${labels.length} of ${total} selected`,
      );
      const active = Array.from(
        select.menuEl.querySelectorAll(`${selector.item}.${className.active}`),
        (item) => item.textContent.trim(),
      );
      expect(active).to.have.members(labels);
      expect(select.getLabels()).to.be.empty;
    }

    function open(select) {
      select.$selectUI.dropdown("setting", "transition", "none");
      const search = select.el.querySelector(selector.search);
      search.focus();
      search.click();
      expect(select.$selectUI.dropdown("is visible")).to.be.true;
      return search;
    }

    it("shares one highlight between mouse movement and arrow keys", async () => {
      const select = view.valuesSelect;
      const input = open(select);
      const second = option(select, "Season 2019");
      const third = option(select, "Season 2020");
      async function expectHighlight(item) {
        // Wait for the menu observer to update aria-activedescendant.
        await Promise.resolve();
        expect(
          select.$(`${selector.item}.${className.selected}`).get(),
        ).to.deep.equal([item]);
        expect(input.getAttribute("aria-activedescendant")).to.equal(item.id);
      }

      $(second).trigger("mousemove");
      await expectHighlight(second);
      $(input).trigger($.Event("keydown", { key: "ArrowDown", which: 40 }));
      await expectHighlight(third);
      $(second).trigger("mousemove");
      await expectHighlight(second);
      expectSelection(["Season 2018", "Season 2019"], 3);

      $(input).trigger($.Event("keydown", { key: "Enter", which: 13 }));
      expectSelection(["Season 2018"], 3);
      expect(document.activeElement).to.equal(input);
    });

    it("keeps the menu open and the search field focused when toggling the last value", () => {
      const select = view.valuesSelect;
      const input = open(select);
      const firstYear = option(select, "Season 2018");
      option(select, "Season 2019").click();
      expectSelection(["Season 2018"], 3);
      firstYear.click();
      expectSelection([], 3);
      expect(asset.isVisible()).to.be.false;
      firstYear.click();
      expectSelection(["Season 2018"], 3);
      expect(years.get("values")).to.deep.equal([2018]);
      expect(asset.isVisible()).to.be.true;
      expect(option(view.valuesSelect, "Season 2018")).to.equal(firstYear);
      expect(document.activeElement).to.equal(input);
      expect(select.$selectUI.dropdown("is visible")).to.be.true;
    });

    it("shows the full option count while searching and selecting matches with Enter", async () => {
      const select = view.valuesSelect;
      const input = open(select);
      select.$selectUI.dropdown("setting", "delay", { search: 0 });
      async function searchYear() {
        input.value = "2020";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      await searchYear();
      expect(select.$(`${selector.item}:visible`).length).to.equal(1);
      expectSelection(["Season 2018", "Season 2019"], 3);
      expect($(select.placeholderEl).is(":visible")).to.be.true;
      expect(getComputedStyle(select.placeholderEl).visibility).to.equal(
        "visible",
      );
      $(input).trigger($.Event("keydown", { key: "Enter", which: 13 }));
      expectSelection(["Season 2018", "Season 2019", "Season 2020"], 3);
      await searchYear();
      $(input).trigger($.Event("keydown", { key: "Enter", which: 13 }));
      expectSelection(["Season 2018", "Season 2019"], 3);
      expect(years.get("values")).to.deep.equal([2018, 2019]);
      expect(document.activeElement).to.equal(input);
      expect(select.$selectUI.dropdown("is visible")).to.be.true;
    });

    it("keeps the legend and dropdown in sync with one filter update per click", () => {
      legend = new LegendContainerView({
        model: new Backbone.Model({
          allLayers: new Backbone.Collection([asset]),
        }),
      });
      document.body.append(legend.el);
      legend.render();
      const select = view.valuesSelect;
      const firstYear = option(select, "Season 2018");
      const writes = sinon.spy(years, "set").withArgs("values");
      function swatch(year) {
        return Array.from(
          legend.el.querySelectorAll(".categorical-swatch__value"),
        )
          .find((label) => label.textContent === `Season ${year}`)
          .closest("button");
      }

      swatch(2019).click();
      expectSelection(["Season 2018"], 3);
      swatch(2020).click();
      expectSelection(["Season 2018", "Season 2020"], 3);
      expect(writes.callCount).to.equal(2);
      expect(option(view.valuesSelect, "Season 2018")).to.equal(firstYear);

      open(select);
      option(select, "Season 2019").click();
      expect(swatch(2019).getAttribute("aria-pressed")).to.equal("true");
      option(select, "Season 2019").click();
      expect(swatch(2019).getAttribute("aria-pressed")).to.equal("false");

      select.inactivate();
      swatch(2018).click();
      expectSelection(["Season 2020"], 3);
      const previousWrites = writes.callCount;
      let visibleWhenCleared;
      years.once("change:values", () => {
        visibleWhenCleared = asset.isVisible();
      });
      swatch(2020).click();
      expectSelection([], 3);
      expect(years.get("values")).to.deep.equal([]);
      expect(visibleWhenCleared).to.be.false;
      expect(asset.isVisible()).to.be.false;
      expect(writes.callCount).to.equal(previousWrites + 1);
      expect(select.enabled).to.be.false;

      const layerItem = new LayerItemView({ model: asset }).render();
      layerItem.el.querySelector(".list-item__visibility-toggle").click();
      layerItem.remove();
      expect(asset.isVisible()).to.be.true;
      expectSelection(["Season 2018", "Season 2019", "Season 2020"], 3);
      expect(years.get("values")).to.deep.equal([2018, 2019, 2020]);
      expect(swatch(2020).getAttribute("aria-pressed")).to.equal("true");

      asset.resetVisibility();
      expectSelection(["Season 2018", "Season 2019"], 3);
      expect(swatch(2020).getAttribute("aria-pressed")).to.equal("false");
    });

    it("keeps each property's selection and updates the count when options change", () => {
      const property = view.propertySelect;
      open(property);
      option(property, "region").click();
      expect(property.placeholderEl.textContent).to.equal("region");
      expectSelection(["north"], 2);

      open(view.valuesSelect);
      option(view.valuesSelect, "south").click();
      expect(regions.get("values")).to.deep.equal(["north", "south"]);
      expect(years.get("values")).to.deep.equal([2018, 2019]);
      regions.set("allValues", ["north", "south", "west"]);
      expectSelection(["north", "south"], 3);
      expect(option(view.valuesSelect, "west")).to.exist;

      open(property);
      option(property, "year").click();
      expectSelection(["Season 2018", "Season 2019"], 3);
      expect(option(view.valuesSelect, "north")).not.to.exist;
    });

    it("keeps zero as a number after clearing and reselecting it", () => {
      open(view.propertySelect);
      option(view.propertySelect, "DN").click();
      expectSelection(["0"], 2);
      open(view.valuesSelect);
      const zero = option(view.valuesSelect, "0");
      expect(zero.textContent.trim()).to.equal("0");
      zero.click();
      expectSelection([], 2);
      expect(asset.isVisible()).to.be.false;
      zero.click();
      expectSelection(["0"], 2);
      expect(view.filterModel.get("values")).to.deep.equal([0]);
      expect(asset.isVisible()).to.be.true;
    });

    it("shows selected values as chips by default", () => {
      const select = new SearchSelectView({
        allowMulti: true,
        options: ["north", "south"].map((value) => ({ value, label: value })),
        selected: ["north", "south"],
      });
      view.el.append(select.el);
      select.render();
      expect(
        select.getLabels().map((label) => label.textContent.trim()),
      ).to.deep.equal(["north", "south"]);
      select.$selectUI.dropdown("destroy");
      select.remove();
    });
  });
});
