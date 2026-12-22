define([
  "jquery",
  "views/maps/LayerDetailsView",
  "views/maps/LayerControlsView",
  "views/maps/LayerOpacityView",
  "views/maps/VectorFilterView",
  "models/maps/assets/MapAsset",
  "collections/maps/VectorFilters",
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  $,
  LayerDetailsView,
  LayerControlsView,
  LayerOpacityView,
  VectorFilterView,
  MapAsset,
  VectorFilters,
  mapCSS,
) => {
  const { expect } = chai;
  const panelClasses = LayerDetailsView.prototype.classes;
  const controlClasses = LayerControlsView.prototype.classes;
  const colorBy = `.${controlClasses.palette} .ui.dropdown`;
  const preview = `.${controlClasses.preview}`;
  const zoomButton = `button.${panelClasses.zoom}`;
  const citeButton = `button.${panelClasses.cite}`;
  const actionLinks = `.${panelClasses.actions} a`;
  const opacityClasses = LayerOpacityView.prototype.classes;
  const opacitySlider = `.${opacityClasses.sliderContainer}`;
  const filterProperty = `.${VectorFilterView.prototype.classes.filterPropertyDropdownContainer}`;
  const filterValues = `.${VectorFilterView.prototype.classes.valuesDropdownContainer}`;

  describe("LayerDetailsView Test Suite", () => {
    let view;

    before(() => {
      // Firefox waits for the remote font import before applying the panel CSS.
      const css = mapCSS.replace(/^@import .*;/, "");
      MetacatUI.appModel.addCSS(css, "layerDetailsTestStyles");
    });
    after(() => MetacatUI.appModel.removeCSS("layerDetailsTestStyles"));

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

    it("removes controls on close and shows the latest values on reopen", () => {
      const asset = new MapAsset({
        filters: [
          { property: "year", allValues: [2020, 2021] },
          { property: "depth", allValues: [10, 20] },
        ],
      });
      view = new LayerDetailsView({ model: asset }).render();
      document.body.append(view.el);
      expect(view.$(opacitySlider)).to.have.length(0);
      view.open();
      const slider = view.$(opacitySlider);
      const property = view.$(`${filterProperty} .ui.dropdown`).data("view");
      const values = view.$(`${filterValues} .ui.dropdown`).data("view");

      view.el.querySelector(`.${view.classes.toggle}`).click();
      expect(asset.get("selected")).to.be.false;
      expect(slider.slider("instance")).to.be.undefined;
      expect(property.$selectUI).to.be.null;
      expect(values.$selectUI).to.be.null;

      asset.set("opacity", 0.4);
      asset.get("filters").at(0).set("values", [2021]);
      view.open();
      expect(asset.get("selected")).to.be.true;
      expect(view.$(opacitySlider).slider("value")).to.equal(0.4);
      expect(view.$(filterValues).text()).to.include("1 of 2 selected");
    });

    it("omits Color by for a single choice, a legacy palette or no palette", () => {
      const palette = { property: "year", colors: [{ color: "#ffffff" }] };
      openPanel(new MapAsset({ colorPalettes: [palette] }));
      expect(view.$(colorBy)).to.have.length(0);
      view.updateModel(new MapAsset({ colorPalette: palette }));
      expect(view.$(colorBy)).to.have.length(0);
      view.updateModel(new MapAsset());
      expect(view.$(colorBy)).to.have.length(0);
    });

    it("selects a quoted property name and clears its empty palette preview", () => {
      const asset = new MapAsset({
        colorPalettes: [
          { property: "year", colors: [{ value: 2020, color: "#ffffff" }] },
          { property: 'depth (")', colors: [] },
        ],
      });
      openPanel(asset);
      const select = view.controls.paletteSelect;
      const options = select.menuEl.querySelectorAll('[role="option"]');
      expect(select.placeholderEl.querySelector(preview)).to.exist;
      expect(options[1].querySelector(preview)).to.be.null;

      select.$selectUI.dropdown("setting", "transition", "none");
      select.$search[0].click();
      options[1].click();
      expect(select.model.get("selected")).to.deep.equal(['depth (")']);
      expect(asset.getColorFields()).to.deep.equal(['depth (")']);
      expect(select.placeholderEl.querySelector(preview)).to.be.null;
    });

    it("updates both Color by previews when the palette range changes", () => {
      const asset = new MapAsset({
        colorPalettes: [
          {
            property: "count",
            paletteType: "continuous",
            colors: [
              { value: 0, color: "#ffffff00" },
              { value: 1, color: "#00ff00" },
              { value: "max", color: "#0000ff" },
            ],
          },
          { property: "hashString", colors: [{ color: "#ffffff" }] },
        ],
      });
      openPanel(asset);
      const select = view.controls.paletteSelect;
      const [counts, hashes] = asset.get("colorPalettes");
      const option = select.menuEl.querySelector(preview);
      const selectedMask = () =>
        select.placeholderEl.querySelector(preview).style.maskImage;

      counts.set("maxVal", 50);
      expect(option.style.backgroundImage).to.include(" 2%");
      expect(selectedMask()).to.include(" 2%");

      asset.set("colorPalette", hashes);
      counts.set("maxVal", 500);
      expect(option.style.backgroundImage).to.include(" 0.2%");
      expect(selectedMask()).to.equal("");
      asset.resetVisibility();
      expect(selectedMask()).to.include(" 0.2%");
    });

    it("shows the layer only after the viewer picks a Color by property", async () => {
      const asset = new MapAsset({
        visible: false,
        configuredVisibility: false,
        opacity: 0.4,
        colorPalettes: [
          {
            property: "percent_cover",
            label: "Percent coverage (%)",
            paletteType: "continuous",
            colors: [
              { value: 0, color: "#ffffff66" },
              { value: 10, color: "#00ff00" },
            ],
          },
          {
            property: "kind",
            colors: [
              { value: "a", label: "Tower", color: "#ff0000" },
              { value: "b", label: "Station", color: "#0000ff" },
            ],
          },
        ],
        filters: [{ property: "kind", values: ["a"] }],
      });
      openPanel(asset);
      const select = view.controls.paletteSelect;
      const input = select.$search[0];
      const values = view.controls.filter.valuesSelect;
      expect(input.labels[0].textContent.trim()).to.equal("Color by");
      expect(input.getAttribute("role")).to.equal("combobox");
      const options = select.menuEl.querySelectorAll('[role="option"]');
      expect(Array.from(options, (option) => option.textContent)).to.deep.equal(
        ["Percent coverage (%)", "kind"],
      );
      expect(select.placeholderEl.textContent).to.equal("Percent coverage (%)");
      const [cover, kind] = select.menuEl.querySelectorAll(preview);
      expect(cover.style.backgroundImage).to.include("rgb(0, 255, 0)");
      expect(cover.style.maskImage).to.include("to right").and.include("0.4)");
      expect(kind.style.backgroundImage).to.include("rgb(255, 0, 0)");
      expect(
        select.placeholderEl.querySelector(preview).style.backgroundImage,
      ).to.equal(cover.style.backgroundImage);
      expect(
        select.placeholderEl.querySelector(preview).style.maskImage,
      ).to.equal(cover.style.maskImage);
      expect(cover.getAttribute("aria-hidden")).to.equal("true");
      expect(values.menuEl.textContent).to.include("Station");

      select.$selectUI.dropdown("setting", {
        transition: "none",
        delay: { search: 0 },
      });
      input.focus();
      input.value = "kin";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(input.getAttribute("aria-expanded")).to.equal("true");
      expect($(options).filter(":visible").text()).to.equal("kind");
      expect(asset.isVisible()).to.be.false;
      $(input).trigger($.Event("keydown", { key: "Enter", which: 13 }));
      expect(input.getAttribute("aria-expanded")).to.equal("false");
      expect(document.activeElement).to.equal(input);
      expect(select.placeholderEl.textContent).to.equal("kind");
      expect(asset.getColorFields()).to.deep.equal(["kind"]);
      expect(asset.isVisible()).to.be.true;
      expect(asset.get("opacity")).to.equal(0.4);
      const selected = select.placeholderEl.querySelector(preview);
      expect(selected.style.backgroundImage).to.equal(
        kind.style.backgroundImage,
      );
      expect(selected.style.maskImage).to.equal("");
      expect(selected.getAttribute("aria-hidden")).to.equal("true");
      expect(view.controls.filter.valuesSelect).to.equal(values);
      expect(values.model.get("selected")).to.deep.equal(["a"]);

      asset.setError("Layer unavailable");
      expect(view.$(colorBy).is(":visible")).to.be.false;
      expect(document.activeElement).to.equal(
        view.el.querySelector(`button.${panelClasses.toggle}`),
      );
      asset.setReady();
      expect(select.placeholderEl.textContent).to.equal("kind");
    });

    it("restores cleared filters and raises zero opacity to 50% when Color by changes", () => {
      const asset = new MapAsset({
        configuredVisibility: false,
        visible: false,
        opacity: 0,
        colorPalettes: [{ property: "year" }, { property: "area" }],
        filters: [{ property: "year", allValues: [2019, 2020] }],
      });
      const filter = asset.get("filters").at(0);
      filter.set("values", []);
      openPanel(asset);
      const select = view.controls.paletteSelect;
      expect(asset.isVisible()).to.be.false;
      select.model.set("selected", ["area"]);
      expect(asset.isVisible()).to.be.true;
      expect(asset.get("opacity")).to.equal(0.5);
      expect(filter.get("values")).to.deep.equal([2019, 2020]);

      asset.resetVisibility();
      expect(select.model.get("selected")).to.deep.equal(["year"]);
      expect(asset.get("visible")).to.be.false;
      expect(asset.get("opacity")).to.equal(0);
    });

    it("shows formatted labels and plain property names in Color by and Filter by", () => {
      const depthProperty = "depth <i>m</i>";
      const asset = new MapAsset({
        colorPalettes: [
          {
            property: "area",
            label: 'Area (km<sup title="unit">2</sup>)',
            colors: [{ color: "#0000ff" }],
          },
          { property: depthProperty },
        ],
        filters: [
          { property: "area", allValues: [1, 2] },
          { property: depthProperty, allValues: [3, 4] },
        ],
      });
      openPanel(asset);

      function expectAreaLabel(label) {
        // Keep the superscript in km² and strip the title attribute.
        expect(label.textContent).to.equal("Area (km2)");
        expect(label.querySelector("sup")?.textContent).to.equal("2");
        expect(label.querySelector("[title]")).to.be.null;
      }

      const colorBySelect = view.controls.paletteSelect;
      const filterBySelect = view.controls.filter.propertySelect;
      for (const select of [colorBySelect, filterBySelect]) {
        const [areaOption, depthOption] =
          select.menuEl.querySelectorAll('[role="option"]');
        expectAreaLabel(areaOption);
        expectAreaLabel(select.placeholderEl);
        expect(select.model.get("selected")).to.deep.equal(["area"]);

        // Depth has no label, so the <i> tags should appear as plain text.
        expect(depthOption.textContent).to.equal(depthProperty);
      }
      expect(colorBySelect.placeholderEl.querySelector(preview)).to.exist;
    });

    it("shows the formatted CO₂ label in place of the Filter by dropdown when there's only one filter", () => {
      const asset = new MapAsset({
        colorPalette: { property: "co2", label: "CO<sub>2</sub>" },
        filters: [{ property: "co2", allValues: [400, 410] }],
      });
      openPanel(asset);

      const label = view.el.querySelector(`${filterProperty} label`);
      const valuesInput = view.controls.filter.valuesSelect.$search;
      expect(label.textContent).to.equal("CO2");
      expect(label.querySelector("sub")?.textContent).to.equal("2");

      // After the panel moves the label, aria-labelledby lets screen readers
      // use CO₂ as the name of the values input.
      expect(valuesInput.attr("aria-labelledby")).to.equal(label.id);
    });

    it("uses matching palette labels for filters without changing their property names", () => {
      const colorPalettes = [
        { property: "sector", label: "Sector" },
        {
          property: "year",
          label: "Survey year",
          paletteType: "continuous",
          colors: [
            { value: 2010, color: "#000000" },
            { value: 2030, color: "#ffffff" },
          ],
        },
      ];
      const year = { property: "year", allValues: [2020, 2021] };
      const filters = [year, { property: "sector", allValues: ["A", "B"] }];
      openPanel(new MapAsset({ colorPalettes, filters }));
      const { propertySelect, valuesSelect } = view.controls.filter;
      expect(view.$('[role="combobox"]').get()).to.deep.equal([
        propertySelect.$search[0],
        valuesSelect.$search[0],
        view.controls.paletteSelect.$search[0],
      ]);
      for (const select of [propertySelect, valuesSelect]) {
        expect(select.$search.attr("aria-labelledby")).to.equal(
          select.labelEl.id,
        );
        expect(select.labelEl.offsetHeight).to.equal(1);
      }
      expect(propertySelect.placeholderEl.textContent).to.equal("Survey year");
      expect(propertySelect.menuEl.textContent).to.include("Sector");
      expect(propertySelect.model.get("selected")).to.deep.equal(["year"]);
      expect(valuesSelect.labelEl.textContent).to.equal("Values");
      expect(valuesSelect.model.get("selected")).to.deep.equal([2020, 2021]);

      view.updateModel(new MapAsset({ colorPalettes, filters: [year] }));
      const label = view.el.querySelector(`${filterProperty} label`);
      expect(label.textContent).to.equal("Survey year");
      expect(label.offsetHeight).to.be.greaterThan(1);
    });

    it("keeps only the open Color by menu in sync on reset and layer switches", () => {
      const asset = new MapAsset({
        colorPalettes: [{ property: "year" }, { property: "sector" }],
      });
      openPanel(asset);
      const select = view.controls.paletteSelect;
      const sector = asset.get("colorPalettes")[1];
      asset.set("colorPalette", sector);
      expect(select.placeholderEl.textContent).to.equal("sector");
      view.close();
      expect(select.$selectUI).to.be.null;
      view.open();
      const reopened = view.controls.paletteSelect;
      expect(reopened.placeholderEl.textContent).to.equal("sector");

      asset.resetVisibility();
      expect(reopened.placeholderEl.textContent).to.equal("year");
      expect(select.placeholderEl.textContent).to.equal("sector");

      view.updateModel(new MapAsset());
      asset.set("colorPalette", sector);
      expect(reopened.$selectUI).to.be.null;
      expect(reopened.placeholderEl.textContent).to.equal("year");
      expect(view.$(colorBy)).to.have.length(0);
    });

    it("restores 50% opacity when zooming to a transparent layer", () => {
      const zoomTo = sinon.stub();
      const asset = new MapAsset({ opacity: 0, mapModel: { zoomTo } });
      openPanel(asset);

      view.el.querySelector(zoomButton).click();

      expect(asset.isVisible()).to.be.true;
      expect(view.$(opacitySlider).slider("value")).to.equal(0.5);
      expect(zoomTo.calledOnceWithExactly(asset)).to.be.true;
    });

    it("shows the description and hides the controls for an invalid zoom range", () => {
      const description = "Tree cover observations";
      openPanel(
        new MapAsset({
          description,
          minCameraHeight: 50000,
          maxCameraHeight: 20000,
        }),
      );
      expect(view.$(`.${controlClasses.description}:visible`).text()).to.equal(
        description,
      );
      expectControlsVisible(false);
    });

    it("disables Zoom outside the layer's range when its extent is unknown", () => {
      const zoomTo = sinon.stub();
      const asset = new MapAsset({
        visible: false,
        maxCameraHeight: 100,
        mapModel: { zoomTo },
      });
      asset.updateCameraHeight(100);
      openPanel(asset);
      const button = view.el.querySelector(zoomButton);
      expect(button.disabled).to.be.true;
      button.click();
      asset.updateCameraHeight(50);
      expect(button.disabled).to.be.false;
      expect(asset.get("visible")).to.be.false;
      expect(zoomTo.called).to.be.false;
    });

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
      expect(view.$(filterValues).text()).to.include("2 of 2 selected");
      expect(zoomTo.calledOnceWithExactly(asset)).to.be.true;
      expect(shown.calledBefore(zoomTo)).to.be.true;
    });

    it("keeps the notice in the panel and the credit in the dialog", () => {
      openPanel(
        new MapAsset({
          attribution:
            'Made with <a href="https://www.naturalearthdata.com/" target="_blank" onclick="void(0)">Natural Earth</a>.',
          notification: {
            badge: "<b>QA</b>",
            message: "<i>Sample</i>\nUpdated daily",
            style: "blue",
          },
        }),
      );
      expect(view.el.textContent).not.to.include("Natural Earth");
      expect(view.$(`.${panelClasses.badge}--blue`).text()).to.equal(
        "<b>QA</b>",
      );
      expect(
        view.$(`.${controlClasses.notification}--blue`)[0].innerText,
      ).to.equal("<i>Sample</i>\nUpdated daily");

      view.el.querySelector(citeButton).click();
      expect($(view.citationModal.copyFooter).is(":visible")).to.be.true;
      const { citationContainer } = view.citationModal;
      expect(citationContainer.textContent).to.equal(
        "Made with Natural Earth.",
      );
      const credit = citationContainer.querySelector("a");
      expect(credit.href).to.equal("https://www.naturalearthdata.com/");
      expect(credit.rel).to.equal("noopener noreferrer");
      expect(credit.hasAttribute("onclick")).to.be.false;
    });

    it("omits Cite when the layer has no attribution to display", () => {
      openPanel(new MapAsset());
      expect(view.$(citeButton)).to.have.length(0);
      view.updateModel(new MapAsset({ attribution: "<p> &nbsp; </p>" }));
      expect(view.$(citeButton)).to.have.length(0);
    });

    it("hides the copy footer when the credit is just a linked logo", () => {
      const attribution =
        '<a href="https://example.org/"><img src="/src/js/themes/default/img/favicons/favicon-32x32.png" alt="Survey team"></a>';
      openPanel(new MapAsset({ attribution }));

      expect(view.$(citeButton)).to.have.length(1);
      view.el.querySelector(citeButton).click();
      expect(view.citationModal.$("a img").attr("alt")).to.equal("Survey team");
      expect($(view.citationModal.copyFooter).is(":visible")).to.be.false;
    });

    it("lists Cite last and shows both manuscript and dataset citations", () => {
      openPanel(
        new MapAsset({
          downloadLink: "https://example.org/download",
          moreInfoLink: "https://example.org/info",
          attribution:
            '<p><strong>Manuscript:</strong> <a href="https://doi.org/10.1038/s41597-025-05810-2">Scientific Data</a></p>' +
            '<p><strong>Dataset:</strong> <a href="https://doi.org/10.18739/A22B8VD7C">DARTS v1.2</a></p>',
        }),
      );
      const actions = view.$(`.${panelClasses.actions} > *`).get();
      expect(actions.map((el) => el.textContent.trim())).to.deep.equal([
        "Download",
        "More info",
        "Zoom to extent",
        "Cite",
      ]);

      const cite = view.el.querySelector(citeButton);
      expect(cite.getAttribute("aria-haspopup")).to.equal("dialog");
      cite.click();
      const dialog = view.citationModal;
      expect(document.body.contains(dialog.el)).to.be.true;
      expect(view.el.contains(dialog.el)).to.be.false;
      expect(dialog.$(".modal-header").text()).to.include(
        "Cite this Data Layer",
      );
      const labels = dialog.$("p strong").get();
      expect(labels.map((label) => label.textContent)).to.deep.equal([
        "Manuscript:",
        "Dataset:",
      ]);
      const links = dialog.$("p a").get();
      expect(links.map((link) => link.href)).to.deep.equal([
        "https://doi.org/10.1038/s41597-025-05810-2",
        "https://doi.org/10.18739/A22B8VD7C",
      ]);
    });

    it("returns focus to Cite after Escape or Close", () => {
      openPanel(new MapAsset({ attribution: "Survey team" }));
      const cite = view.el.querySelector(citeButton);
      cite.focus();
      cite.click();
      const dialog = view.citationModal;
      expect(dialog.el.contains(document.activeElement)).to.be.true;
      dialog.$el.trigger($.Event("keyup", { which: 27 }));
      expect(dialog.el.isConnected).to.be.false;
      expect(document.activeElement).to.equal(cite);

      cite.click();
      expect(dialog.citationContainer.textContent).to.equal("Survey team");
      dialog.el.querySelector('button[data-dismiss="modal"]').click();
      expect(dialog.el.isConnected).to.be.false;
      expect(document.activeElement).to.equal(cite);
    });

    it("closes the dialog when the layer changes or the panel closes", () => {
      const backdrops = $(".modal-backdrop").length;
      openPanel(new MapAsset({ attribution: "River surveys" }));
      view.el.querySelector(citeButton).click();
      const rivers = view.citationModal;
      view.updateModel(new MapAsset({ attribution: "Lake surveys" }));
      expect(rivers.el.isConnected).to.be.false;
      expect($(".modal-backdrop")).to.have.length(backdrops);

      view.el.querySelector(citeButton).click();
      const lakes = view.citationModal;
      expect(lakes.citationContainer.textContent).to.equal("Lake surveys");
      view.close();
      expect(lakes.el.isConnected).to.be.false;
      expect($(".modal-backdrop")).to.have.length(backdrops);
    });

    it("keeps unclosed tags from wrapping the close button and slider", () => {
      openPanel(
        new MapAsset({
          label: "Surveys of <i>Salmo salar",
          description: '<a href="https://example.org/">Read the survey',
          attribution: "Survey team",
        }),
      );
      expect(view.$(`.${view.classes.label} i`).text().trim()).to.equal(
        "Salmo salar",
      );
      expect(view.$(`.${view.classes.toggle}`).closest("i")).to.have.length(0);
      expectControlsVisible(true);
      expect(view.$(`.${controlClasses.base} a`).text()).to.equal(
        "Read the survey",
      );
      expect(view.$(opacitySlider).closest("a")).to.have.length(0);
    });

    it("ignores control classes on heading, description and credit links", () => {
      const zoomTo = sinon.spy();
      const asset = new MapAsset({
        label: `<a class="${panelClasses.toggle}" href="https://example.org/">Sites</a>`,
        description: `<a class="${panelClasses.zoom}" href="https://example.org/">Map</a>`,
        attribution: `<a class="${controlClasses.settings}" href="https://example.org/">Credit</a>`,
        mapModel: { zoomTo },
      });
      openPanel(asset);
      const link = view.$(`.${controlClasses.description} a`);
      link.on("click", (event) => event.preventDefault());
      link.trigger("click");
      expect(zoomTo.called).to.be.false;

      view.el.querySelector(zoomButton).focus();
      asset.setError("Layer unavailable");
      expect(document.activeElement).to.equal(
        view.el.querySelector(`button.${panelClasses.toggle}`),
      );

      expect(view.$(`.${controlClasses.base} a:visible`)).to.have.length(1);
      expectControlsVisible(false);
      expect(view.$(citeButton).is(":visible")).to.be.true;
      view.el.querySelector(citeButton).click();
      expect(view.citationModal.$("a:visible").text()).to.equal("Credit");
    });

    it("keeps focus on a description link when a layer error hides the settings", () => {
      const asset = new MapAsset({
        description: '<a href="https://example.org/">Survey details</a>',
      });
      openPanel(asset);
      const link = view.el.querySelector(`.${controlClasses.description} a`);
      link.focus();
      asset.setError("Layer unavailable");
      expect(document.activeElement).to.equal(link);
    });

    it("sets HTTP(S) links to open in a new tab and keeps quotes in the URL", () => {
      const downloadLink =
        'https://example.org/data?name=" onmouseover="void(0)';
      const moreInfoLink = "http://example.org/info";
      openPanel(new MapAsset({ downloadLink, moreInfoLink }));
      const links = view.$(actionLinks).get();
      expect(links.map((link) => link.textContent.trim())).to.deep.equal([
        "Download",
        "More info",
      ]);
      expect(links.map((link) => link.getAttribute("href"))).to.deep.equal([
        downloadLink,
        moreInfoLink,
      ]);
      expect(links.every((link) => link.target === "_blank")).to.be.true;
      expect(links.every((link) => link.rel === "noopener noreferrer")).to.be
        .true;
      expect(view.$("[onmouseover]")).to.have.length(0);
    });

    it("aligns four actions in two columns only when the panel is narrow", () => {
      const asset = new MapAsset({
        downloadLink: "https://example.org/data",
        moreInfoLink: "https://example.org/info",
        attribution: "Survey team",
      });
      openPanel(asset);
      const actions = view.el.querySelector(`.${panelClasses.actions}`);
      const [download, info, zoom, cite] = actions.children;
      view.el.style.width = "21rem";
      expect(download.offsetLeft).to.equal(zoom.offsetLeft);
      expect(info.offsetLeft).to.equal(cite.offsetLeft);
      expect(info.offsetLeft).to.be.greaterThan(download.offsetLeft);
      expect(zoom.offsetTop).to.be.greaterThan(download.offsetTop);
      expect(actions.scrollWidth).to.equal(actions.clientWidth);

      view.el.style.width = "30rem";
      expect(download.offsetTop).to.equal(cite.offsetTop);
      view.el.style.width = "21rem";
      asset.setError("Layer unavailable");
      expect(zoom.hidden).to.be.true;
      expect(download.offsetTop).to.equal(cite.offsetTop);
    });

    it("skips invalid dataset links and keeps valid ones", () => {
      const moreInfoLink = "https://example.org/info";
      openPanel(
        new MapAsset({ downloadLink: "javascript:void(0)", moreInfoLink }),
      );
      expect(view.$(actionLinks)).to.have.length(1);
      expect(view.$(actionLinks).attr("href")).to.equal(moreInfoLink);

      view.updateModel(
        new MapAsset({ downloadLink: "https://", moreInfoLink: "/relative" }),
      );
      expect(view.$(actionLinks)).to.have.length(0);
      expectControlsVisible(true);
    });

    for (const hasFilters of [false, true]) {
      it(`keeps metadata visible through an error and restores controls for a layer ${hasFilters ? "with" : "without"} filters`, () => {
        const description = "Monthly streamflow observations";
        const moreInfoLink = "https://example.org/dataset";
        const downloadLink = "https://example.org/streamflow.csv";
        const asset = new MapAsset({
          status: "ready",
          description,
          notification: { message: "Provisional data" },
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
            view.$(`.${controlClasses.description}:visible`).text(),
          ).to.equal(description);
          expect(
            view.$(`.${controlClasses.notification}:visible`).text(),
          ).to.equal("Provisional data");
          const links = view.$(`${actionLinks}:visible`).get();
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
        view.close();
        view.open();
        expectPanelState(false);

        asset.setReady();
        expectPanelState(true);
      });
    }

    it("tracks only the current layer's status, filters and opacity after a switch", () => {
      const rivers = new MapAsset({
        label: "Rivers",
        status: "ready",
        filters: [{ property: "year", allValues: [2020, 2021] }],
      });
      const lakes = new MapAsset({
        label: "Lakes",
        status: "ready",
        opacity: 0.6,
        filters: new VectorFilters([
          { property: "depth", allValues: [10, 20], values: [10] },
        ]),
      });
      openPanel(rivers);
      const oldSlider = view.$(opacitySlider);
      const oldZoom = view.el.querySelector(zoomButton);
      view.updateModel(lakes);
      expect(oldSlider.slider("instance")).to.be.undefined;
      const values = view.$(`${filterValues} .ui.dropdown`).data("view");

      rivers.setError("Layer unavailable");
      rivers.get("filters").at(0).set("values", [2021]);
      rivers.set("opacity", 0.1);

      expect(oldZoom.hidden).to.be.false;
      expect(view.$(`.${view.classes.label}`).text().trim()).to.equal("Lakes");
      expectControlsVisible(true);
      expect(view.$(filterValues).is(":visible")).to.be.true;
      expect(values.model.get("selected")).to.deep.equal([10]);
      expect(view.$(opacitySlider).slider("value")).to.equal(0.6);

      lakes.get("filters").at(0).set("values", [20]);
      lakes.set("opacity", 0.8);
      expect(values.model.get("selected")).to.deep.equal([20]);
      expect(view.$(opacitySlider).slider("value")).to.equal(0.8);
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

    it("keeps the filter menu usable below a long title without scrolling the panel", async () => {
      const label = "Arctic surface water observations ".repeat(7);
      const filters = [
        { property: "year", allValues: [2018, 2019, 2020, 2021, 2022, 2023] },
      ];
      openPanel(new MapAsset({ label, status: "ready", filters }));
      const body = view.el.querySelector(`.${panelClasses.body}`);
      const { $selectUI, selectContainerEl, menuEl } =
        view.controls.filter.valuesSelect;
      $selectUI.dropdown("setting", "transition", "none");

      // Leave room to scroll the same field to either edge of a short panel.
      view.el.style.height = "var(--max-map-toolbar-link-height)";
      view.controls.el.style.paddingBlock = "150px";
      for (const edge of ["bottom", "top"]) {
        body.scrollTop +=
          selectContainerEl.getBoundingClientRect()[edge] -
          body.getBoundingClientRect()[edge];
        const scrollTop = body.scrollTop;
        $selectUI.dropdown("show");
        await new Promise(requestAnimationFrame);

        expect(body.scrollTop).to.equal(scrollTop);
        const menu = menuEl.getBoundingClientRect();
        const panel = body.getBoundingClientRect();
        const option = menuEl.querySelector('[role="option"]');
        expect(menu.height).to.be.greaterThan(0);
        expect(menu.height).to.be.at.least(option.offsetHeight);
        expect(menu.top).to.be.at.least(panel.top - 1);
        expect(menu.bottom).to.be.at.most(panel.bottom + 1);
        $selectUI.dropdown("hide");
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

    it("omits the filter row when no filter offers a choice", () => {
      const asset = new MapAsset({
        status: "ready",
        filters: new VectorFilters([
          { filterType: "numeric", property: "depth", min: 10 },
          { property: "kind", allValues: ["tower"] },
        ]),
      });
      openPanel(asset);

      expect(view.$(filterProperty).length).to.equal(0);
      expect(view.$(`.${controlClasses.filter}`)).to.have.length(0);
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
