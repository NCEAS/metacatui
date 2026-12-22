define([
  "views/maps/LayerItemView",
  "views/maps/LayerListView",
  "views/maps/LayerCategoryListView",
  "collections/maps/MapAssets",
  "collections/maps/AssetCategories",
  "common/IconUtilities",
  "models/maps/Map",
  "models/maps/assets/MapAsset",
  "collections/maps/VectorFilters",
  "/test/js/specs/unit/views/maps/LayerItemViewHarness.js",
  "/test/js/specs/shared/clean-state.js",
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  LayerItemView,
  LayerListView,
  LayerCategoryListView,
  MapAssets,
  AssetCategories,
  IconUtilities,
  MapModel,
  MapAsset,
  VectorFilters,
  LayerItemViewHarness,
  cleanState,
  mapCSS,
) => {
  const expect = chai.expect;
  const { CLASS_NAMES } = LayerItemView;

  describe("LayerItemView Test Suite", () => {
    const state = cleanState(() => {
      const view = new LayerItemView({
        model: new MapAsset({ label: "Layer label" }),
      });
      view.render();
      const harness = new LayerItemViewHarness(view);

      return { view, harness };
    }, beforeEach);

    function mount(view) {
      state.mounted = view;
      document.body.append(view.render().el);
      return view;
    }

    const descriptionFor = (eye) =>
      document.getElementById(eye.getAttribute("aria-describedby")).textContent;

    afterEach(() => {
      state.view.remove();
      state.mounted?.remove();
      state.fetchIcon?.restore();
    });

    describe("Initialization", () => {
      it("creates an LayerItemView instance", () => {
        expect(state.view).to.be.instanceof(LayerItemView);
      });
    });

    describe("search", () => {
      it("returns true when the label contains the text (case insensitive)", () => {
        expect(state.view.search("layer")).to.be.true;
      });

      it("returns true when search text is empty", () => {
        expect(state.view.search("")).to.be.true;
      });

      it("returns false when the label does not contain the text", () => {
        expect(state.view.search("asdlkfjsa")).to.be.false;
      });

      it("shows the view when there is a match, hides otherwise", () => {
        state.view.search("layer");
        expect(state.view.$el.css("display")).to.equal("block");

        state.view.search("asdlkfjsa");
        expect(state.view.$el.css("display")).to.equal("none");
      });

      it("wraps matched text with span tags, case preserved", () => {
        expect(state.harness.getLabelText().find("span")).to.have.lengthOf(0);

        state.view.search("layer");

        const matchedSpan = state.harness.getLabelText().find("span");
        expect(matchedSpan).to.have.lengthOf(1);
        expect(matchedSpan.text()).to.equal("Layer");
      });

      it("clears span wrappers if search text is empty", () => {
        state.view.search("layer");

        state.view.search("");

        const matchedSpan = state.harness.getLabelText().find("span");
        expect(matchedSpan).to.have.lengthOf(0);
      });

      it("highlights repeated label text and skips HTML attributes", () => {
        state.view.model.set(
          "label",
          'CO<sub>2</sub> and CO<sub>2</sub><img alt="attribute-only">',
        );
        state.view.render();

        expect(state.view.search("CO")).to.equal(true);
        expect(
          state.view.el.querySelectorAll(`.${CLASS_NAMES.HIGHLIGHTED_TEXT}`),
        ).to.have.lengthOf(2);
        expect(state.view.el.querySelectorAll("sub")).to.have.lengthOf(2);
        expect(state.view.search("2")).to.equal(true);
        expect(
          state.view.el.querySelectorAll(
            `sub .${CLASS_NAMES.HIGHLIGHTED_TEXT}`,
          ),
        ).to.have.lengthOf(2);
        expect(state.view.search("attribute-only")).to.equal(false);
        expect(state.view.el.querySelector("img").alt).to.equal(
          "attribute-only",
        );
      });
    });

    describe("visibility toggle", () => {
      const styleId = "layerItemTestStyles";
      before(() => MetacatUI.appModel.addCSS(mapCSS, styleId));
      after(() => MetacatUI.appModel.removeCSS(styleId));

      it("keeps the row highlighted while a search refresh hides the layer", () => {
        const { view } = state;
        view.model.set("temporarilyHidden", true);
        view.render();
        expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.true;
      });

      describe("unavailable layers", () => {
        it("keeps the layer listed and explains why equal zoom limits are invalid", () => {
          const collection = new MapAssets([
            {
              label: "Trees",
              type: "GeoJsonDataSource",
              minCameraHeight: 0,
              maxCameraHeight: 0,
            },
          ]);
          const list = new LayerListView({ collection }).render();
          document.body.append(list.el);
          try {
            expect(list.el.textContent).to.contain("Trees");
            const eye = list.el.querySelector(
              `.${CLASS_NAMES.VISIBILITY_TOGGLE}`,
            );
            expect(eye.getAttribute("aria-disabled")).to.equal("true");
            const error = eye.querySelector(`.${CLASS_NAMES.UNAVAILABLE_ICON}`);
            expect(error.checkVisibility()).to.be.true;
            expect(list.el.innerText).to.include("Unavailable");
            collection.at(0).updateCameraHeight(100);
            eye.focus();
            expect(descriptionFor(eye)).to.include(
              "The minimum camera height must be less than the maximum camera height.",
            );
            eye.click();
            expect(collection.at(0).get("visible")).to.be.false;
          } finally {
            list.remove();
          }
          expect(document.querySelector(`.${CLASS_NAMES.TOOLTIP}`)).to.be.null;
        });

        it("shows the zoom hint on hover, focus and click without turning the layer off", () => {
          const { view, harness } = state;
          document.body.append(view.el);
          const eye = harness.getVisibilityToggle()[0];
          const open = eye.querySelector(`.${CLASS_NAMES.VISIBILITY_ICON}`);
          const error = eye.querySelector(`.${CLASS_NAMES.UNAVAILABLE_ICON}`);
          const tooltip = () =>
            document.querySelector(
              `.${CLASS_NAMES.TOOLTIP} .${CLASS_NAMES.TOOLTIP_INNER}`,
            );
          const hint = "Available when zoomed in";

          view.model.set("maxCameraHeight", 200);
          view.model.updateCameraHeight(200);
          expect(eye.getAttribute("aria-disabled")).to.equal("true");
          expect(eye.getAttribute("aria-label")).to.contain("Layer label");
          expect(eye.getAttribute("aria-pressed")).to.equal("true");
          expect(open.checkVisibility()).to.be.true;
          expect(error.checkVisibility()).to.be.false;
          expect(view.statusEl.innerText).to.equal(hint);
          expect(getComputedStyle(view.labelEl).cursor).to.equal("default");
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.false;
          expect(descriptionFor(eye)).to.equal(hint);

          view.$el.trigger("mouseenter");
          expect(tooltip()?.textContent).to.equal(hint);
          view.$el.trigger("mouseleave");
          expect(tooltip()).to.be.null;

          eye.focus();
          expect(tooltip()?.textContent).to.equal(hint);
          eye.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
          );
          expect(tooltip()).to.be.null;
          eye.click();
          expect(tooltip()?.textContent).to.equal(hint);
          expect(view.model.get("visible")).to.be.true;

          view.model.updateCameraHeight(199);
          expect(document.activeElement).to.equal(eye);
          expect(eye.getAttribute("aria-disabled")).to.equal("false");
          expect(eye.hasAttribute("aria-describedby")).to.be.false;
          expect(tooltip()).to.be.null;
          expect(view.statusEl.innerText).to.equal("");
          expect(getComputedStyle(view.labelEl).cursor).to.equal("pointer");
          expect(error.checkVisibility()).to.be.false;
          expect(open.checkVisibility()).to.be.true;
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.true;
        });

        it("shows the error until recovery and leaves the layer switched off", () => {
          const { view, harness } = state;
          view.el.style.setProperty("--portal-col-neutral-4", "#bdc1c6");
          view.el.style.setProperty("--portal-col-neutral-6", "#5f6368");
          document.body.append(view.el);
          const eye = harness.getVisibilityToggle()[0];
          const closed = eye.querySelector(`.${CLASS_NAMES.CLOSED_ICON}`);
          const error = eye.querySelector(`.${CLASS_NAMES.UNAVAILABLE_ICON}`);

          view.model.set({ minCameraHeight: 100, visible: false });
          view.model.updateCameraHeight(99);
          const hint = "Available when zoomed out";
          const disabledColor = getComputedStyle(eye).color;
          eye.click();
          expect(view.model.get("visible")).to.be.false;
          expect(eye.getAttribute("aria-pressed")).to.equal("false");
          expect(descriptionFor(eye)).to.equal(hint);
          expect(view.statusEl.innerText).to.equal(hint);
          expect(error.checkVisibility()).to.be.false;
          expect(closed.checkVisibility()).to.be.true;

          view.model.setError("Layer failed to load");
          expect(descriptionFor(eye)).to.contain("Layer failed to load");
          expect(view.statusEl.innerText).to.equal("Unavailable");
          expect(closed.checkVisibility()).to.be.false;
          expect(error.checkVisibility()).to.be.true;

          view.model.setReady();
          expect(descriptionFor(eye)).to.equal(hint);
          expect(view.statusEl.innerText).to.equal(hint);

          view.model.updateCameraHeight(100);
          expect(view.model.get("visible")).to.be.false;
          expect(getComputedStyle(eye).color).not.to.equal(disabledColor);
          expect(closed.checkVisibility()).to.be.true;
          eye.click();
          expect(closed.checkVisibility()).to.be.false;
          expect(eye.getAttribute("aria-pressed")).to.equal("true");
        });
      });

      it("keeps a failed layer hidden when its row or eye is clicked and allows opening Settings", () => {
        const { view, harness } = state;
        const { eye, model } = view;
        document.body.append(view.el);
        model.setError("Layer failed to load");
        expect(eye.getAttribute("aria-disabled")).to.equal("true");
        expect(view.statusEl.innerText).to.equal("Unavailable");

        for (const target of [view.el, harness.getLabelText()[0], eye]) {
          target.click();
          expect(model.get("visible")).to.be.false;
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.false;
          expect(model.get("status")).to.equal("error");
        }

        const settings = view.el.querySelector(
          `.${CLASS_NAMES.SETTINGS_TOGGLE}`,
        );
        expect(getComputedStyle(view.el).cursor).to.equal("default");
        expect(getComputedStyle(settings).cursor).to.equal("pointer");
        settings.click();
        expect(model.get("selected")).to.be.true;
        expect(model.get("visible")).to.be.false;
      });

      it("keeps focus on the eye and describes it with the error when the layer fails", () => {
        const { el, eye, model } = state.view;
        document.body.append(el);
        eye.focus();
        model.setError("Tile server unavailable");
        expect(document.activeElement).to.equal(eye);
        expect(eye.getAttribute("aria-pressed")).to.equal("true");
        expect(descriptionFor(eye)).to.contain("Tile server unavailable");

        model.setVisibility(false);
        expect(eye.getAttribute("aria-pressed")).to.equal("false");
        model.setReady();
        expect(eye.hasAttribute("aria-describedby")).to.be.false;
      });

      it("disables the eye when rendering a failed layer and enables toggling after recovery", () => {
        const { view } = state;
        const asset = view.model;
        asset.set("visible", false);
        asset.setError("Layer failed to load");
        view.render();
        const toggle = view.el.querySelector(
          `.${CLASS_NAMES.VISIBILITY_TOGGLE}`,
        );
        expect(toggle.getAttribute("aria-disabled")).to.equal("true");

        asset.setReady();

        expect(toggle.getAttribute("aria-disabled")).to.equal("false");
        toggle.click();
        expect(asset.get("visible")).to.be.true;
        expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.true;
      });

      it("starts a zero-opacity layer hidden and makes it visible when toggled on", () => {
        const asset = new MapAsset({ opacity: 0 });
        const view = new LayerItemView({ model: asset });
        try {
          view.render();
          expect(asset.get("opacity")).to.equal(0);
          expect(asset.get("visible")).to.be.false;
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.false;

          view.el.querySelector(`.${CLASS_NAMES.VISIBILITY_TOGGLE}`).click();

          expect(asset.get("opacity")).to.equal(0.5);
          expect(asset.get("visible")).to.be.true;
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.true;
        } finally {
          view.remove();
          asset.stopListening();
        }
      });

      it("shows the eye and zoom hint without a settings button on a child row", () => {
        const model = MapAssets.createCompoundLayer({
          type: "CompoundLayer",
          assets: [
            {
              label: "Coverage",
              maxCameraHeight: 100,
              icon: "<svg></svg>",
              notification: { badge: "New" },
            },
          ],
        }).assets.at(0);
        model.setReady();
        model.updateCameraHeight(99);
        const { el, labelEl, eye } = mount(new LayerItemView({ model }));
        expect(el.querySelectorAll("button")).to.have.length(1);
        expect(labelEl.innerText.trim()).to.equal("Coverage");
        expect(labelEl.querySelector("svg")).to.be.null;

        eye.click();
        expect(model.get("visible")).to.be.false;
        model.updateCameraHeight(100);
        expect(el.innerText).to.include("Available when zoomed in");
        expect(eye.getAttribute("aria-pressed")).to.equal("false");
      });

      for (const width of ["17rem", "30rem"]) {
        it(`keeps the badge beside the name and status below it at ${width}`, () => {
          const { view, harness } = state;
          view.model.set({
            notification: { badge: "Beta", style: "blue" },
            maxCameraHeight: 200,
          });
          view.render();
          view.el.style.width = width;
          view.el.style.boxSizing = "border-box";
          document.body.append(view.el);
          expect(view.eye.getAttribute("aria-label")).to.equal(
            "Toggle visibility of Layer label",
          );

          view.model.updateCameraHeight(200);
          const title = harness.getLabelText()[0].getBoundingClientRect();
          const badge = view.el
            .querySelector(`.${CLASS_NAMES.BADGE}--blue`)
            .getBoundingClientRect();
          const status = view.statusEl.getBoundingClientRect();
          expect(badge.left).to.be.at.least(title.right);
          expect(badge.top).to.be.below(title.bottom);
          expect(badge.bottom).to.be.above(title.top);
          expect(view.statusEl.innerText).to.equal("Available when zoomed in");
          expect(status.top).to.be.at.least(title.bottom);
          expect(status.left).to.equal(title.left);

          view.model.updateCameraHeight(100);
          expect(view.statusEl.offsetHeight).to.equal(0);
        });
      }

      function renderList(layers, layout = "flat") {
        const list =
          layout === "flat"
            ? new LayerListView({ collection: new MapAssets(layers) })
            : new LayerCategoryListView({
                collection: new AssetCategories([
                  { label: "Category", expanded: true, layers },
                ]),
              });
        list.el.style.width = "17rem";
        return mount(list);
      }

      it("keeps distinct default icons for a vector layer and a dataset after reloading the config", () => {
        const layers = new MapAssets([
          { label: "Coastline", type: "GeoJsonDataSource", visible: false },
          {
            type: "CompoundLayer",
            label: "Water",
            assets: [{ label: "Rivers" }],
          },
        ]);
        const list = renderList(layers.toConfig());
        const icons = list.el.querySelectorAll(`.${CLASS_NAMES.ICON} svg`);
        expect(icons).to.have.length(2);
        expect(icons[0].checkVisibility()).to.be.true;
        expect(icons[1].checkVisibility()).to.be.true;
        expect(icons[0].outerHTML).not.to.equal(icons[1].outerHTML);
      });

      const svg = '<svg viewBox="0 0 24 24"><path d="M0 0L24 24"/></svg>';
      for (const layout of ["flat", "categorized"]) {
        it(`shows one row with the dataset's settings and badge in a narrow ${layout} list`, () => {
          const dataset = MapAssets.createCompoundLayer({
            type: "CompoundLayer",
            label: "Water",
            icon: svg,
            notification: { badge: "New" },
            assets: [
              {
                label: "Rivers",
                notification: { badge: "Child" },
                hideInLayerList: true,
              },
              { label: "Lakes" },
            ],
          });
          const hidden = MapAssets.createCompoundLayer({
            type: "CompoundLayer",
            label: "Hidden",
            hideInLayerList: true,
            assets: [{ label: "Streams" }],
          });
          const list = renderList([dataset, hidden], layout);
          const rows = list.el.querySelectorAll(`.${CLASS_NAMES.BASE}`);
          expect(rows).to.have.length(1);
          const [row] = rows;
          const icon = row.querySelector(`.${CLASS_NAMES.ICON} svg`);
          const settings = row.querySelector(`.${CLASS_NAMES.SETTINGS}`);
          expect(icon.checkVisibility()).to.equal(layout === "flat");
          expect(
            row.querySelector(`.${CLASS_NAMES.BADGE}`).textContent,
          ).to.equal("New");
          expect(row.innerText).to.include("Rivers, Lakes");
          expect(row.scrollWidth).to.be.at.most(row.clientWidth);
          expect(settings.getAttribute("aria-label")).to.equal(
            "Layer details for Water",
          );
          row.style.setProperty("--portal-col-primary-2", "#ccf0fc");
          expect(getComputedStyle(settings).borderColor).to.equal(
            "rgba(0, 0, 0, 0)",
          );

          settings.click();
          expect(dataset.get("selected")).to.be.true;
          expect(hidden.assets.at(0).isVisible()).to.be.true;
          expect(list.search("Water")).to.be.true;
          expect(list.search("Streams")).to.be.false;
          expect(list.search("rivers")).to.be.true;
          expect(row.innerText).to.include("Rivers, Lakes");

          dataset.assets.each((view) => view.setError("Offline"));
          expect(row.innerText).to.include("Unavailable").and.include("New");
          for (const name of [CLASS_NAMES.LABEL, CLASS_NAMES.LABEL_TEXT]) {
            const label = row.querySelector(`.${name}`);
            expect(label.scrollWidth).to.be.at.most(label.clientWidth);
          }
        });

        it(`keeps focus on the eye when a layer icon loads in a narrow ${layout} list`, async () => {
          state.fetchIcon = sinon
            .stub(IconUtilities, "fetchIcon")
            .resolves(svg);
          const layer = new MapAsset({
            label: "Layer with a very long label that needs to fit",
            icon: "urn:uuid:icon",
            minCameraHeight: 100,
          });
          const list = renderList(
            [{ label: "Default icon" }, { label: "Inline", icon: svg }, layer],
            layout,
          );
          const rows = list.el.querySelectorAll(`.${CLASS_NAMES.BASE}`);
          const [plain, inline, delayed] = rows;
          const icon = `.${CLASS_NAMES.LABEL} .${CLASS_NAMES.ICON} svg`;
          const defaultIcon = plain.querySelector(icon);
          const customIcon = inline.querySelector(icon);
          expect(customIcon.outerHTML).not.to.equal(defaultIcon.outerHTML);
          expect(delayed.querySelector(icon).outerHTML).to.equal(
            defaultIcon.outerHTML,
          );

          layer.updateCameraHeight(100);
          const eye = delayed.querySelector(
            `.${CLASS_NAMES.VISIBILITY_TOGGLE}`,
          );
          eye.focus();
          eye.click();
          layer.updateCameraHeight(99);
          await Promise.resolve();

          expect(delayed.querySelectorAll(icon)).to.have.length(1);
          expect(delayed.querySelector(icon).outerHTML).to.equal(
            customIcon.outerHTML,
          );
          expect(document.activeElement).to.equal(eye);
          expect(eye.getAttribute("aria-pressed")).to.equal("false");
          expect(eye.getAttribute("aria-disabled")).to.equal("true");
          expect(delayed.innerText).to.include("Available when zoomed out");

          for (const row of rows) {
            expect(row.querySelector(icon).checkVisibility()).to.equal(
              layout === "flat",
            );
            expect(row.querySelector(`.${CLASS_NAMES.VISIBILITY_ICON}`)).to
              .exist;
            const name = row.querySelector(`.${CLASS_NAMES.LABEL_TEXT}`);
            const settings = row.querySelector(`.${CLASS_NAMES.SETTINGS}`);
            const label = row.querySelector(`.${CLASS_NAMES.LABEL}`);
            expect(name.clientWidth).to.be.above(0);
            expect(settings.clientWidth).to.be.above(0);
            expect(row.scrollWidth).to.be.at.most(row.clientWidth);
            expect(label.scrollWidth).to.be.at.most(label.clientWidth);
          }
        });
      }
    });

    describe("dataset zoom hints", () => {
      const dataset = cleanState(() => {
        const map = new MapModel();
        const model = map.addAsset({
          type: "CompoundLayer",
          label: "Water",
          assets: [
            { label: "Summary", minCameraHeight: 200 },
            { label: "Rivers", maxCameraHeight: 100, visible: false },
          ],
        });
        const { eye, statusEl } = mount(new LayerItemView({ model }));
        const move = (height) =>
          map.get("interactions").set("cameraPosition", { height });
        return { eye, statusEl, move, assets: model.assets };
      }, beforeEach);

      it("enables the dataset eye when only an unselected view is in range", () => {
        const { eye, statusEl, move, assets } = dataset;
        expect(statusEl.textContent).to.equal("");
        expect(eye.hasAttribute("aria-describedby")).to.be.false;

        move(50);
        expect(eye.getAttribute("aria-pressed")).to.equal("true");
        expect(eye.getAttribute("aria-disabled")).to.equal("false");
        const hint = "Summary · Available when zoomed out";
        expect(statusEl.innerText).to.equal(hint);

        eye.click();
        move(150);
        expect(eye.getAttribute("aria-pressed")).to.equal("false");
        expect(eye.getAttribute("aria-disabled")).to.equal("true");
        expect(eye.hasAttribute("data-error")).to.be.false;
        eye.focus();
        expect(descriptionFor(eye)).to.equal(hint);
        eye.click();
        move(200);
        expect(statusEl.innerText).to.equal("");
        expect(assets.pluck("visible")).to.deep.equal([true, false]);
        eye.click();
        expect(statusEl.innerText).to.equal("Summary");
      });

      it("keeps focus and the selection when the dataset moves out of range", () => {
        const { eye, statusEl, move, assets } = dataset;
        move(200);
        expect(statusEl.innerText).to.equal("Summary");
        eye.focus();
        move(150);
        expect(document.activeElement).to.equal(eye);
        expect(eye.getAttribute("aria-disabled")).to.equal("true");
        expect(eye.getAttribute("aria-pressed")).to.equal("true");

        move(200);
        assets.at(0).setVisibility(false);
        expect(eye.getAttribute("aria-pressed")).to.equal("false");
        eye.click();
        expect(assets.pluck("visible")).to.deep.equal([true, true]);
        expect(statusEl.innerText).to.equal("Summary");
      });

      it("names the failed view when it's the only one selected", () => {
        const { eye, statusEl, move, assets } = dataset;
        const [summary, rivers] = assets.models;
        move(200);
        summary.setError("Offline");
        expect(statusEl.innerText).to.equal("Summary unavailable");
        expect(eye.getAttribute("aria-pressed")).to.equal("true");
        expect(eye.getAttribute("aria-disabled")).to.equal("true");
        expect(eye.hasAttribute("data-error")).to.be.false;
        expect(descriptionFor(eye)).to.equal("Summary unavailable");

        rivers.show();
        expect(statusEl.innerText).to.equal(
          "Rivers · Available when zoomed in",
        );
      });
    });

    describe("dataset loading and errors", () => {
      const dataset = cleanState(() => {
        const model = new MapModel().addAsset({
          type: "CompoundLayer",
          label: "Water",
          notification: { badge: "New" },
          assets: [
            {
              label: "Rivers",
              colorPalettes: [
                { property: "count", label: "River count" },
                { property: "area" },
              ],
            },
            { label: "Lakes", visible: false },
          ],
        });
        const [rivers, lakes] = model.assets.models;
        const view = mount(new LayerItemView({ model }));
        return { view, rivers, lakes };
      }, beforeEach);

      it("keeps the view names and palette visible while data or tiles load", () => {
        const { view, rivers, lakes } = dataset;
        const spinner = `.${CLASS_NAMES.SPINNER_ICON}`;
        expect(view.statusEl.textContent).to.equal("Rivers · River count");
        rivers.set("colorPalette", rivers.get("colorPalettes")[1]);
        lakes.show();
        const status = "Rivers · area, Lakes";
        expect(view.statusEl.textContent).to.equal(status);

        lakes.set("status", "loading");
        expect(view.el.querySelector(spinner)).to.exist;
        expect(view.statusEl.textContent).to.equal(status);
        lakes.setReady();
        expect(view.el.querySelector(spinner)).to.be.null;

        lakes.set("tilesLoading", true);
        expect(view.el.querySelector(spinner)).to.exist;
        expect(view.statusEl.textContent).to.equal(status);
        lakes.set("tilesLoading", false);
        expect(view.el.querySelector(spinner)).to.be.null;
      });

      it("keeps the selected views when all views fail and recover", () => {
        const { view, rivers, lakes } = dataset;
        const { eye, statusEl } = view;
        rivers.set("colorPalette", rivers.get("colorPalettes")[1]);
        rivers.setError("Offline");
        expect(statusEl.innerText).to.equal("Rivers unavailable");
        expect(eye.getAttribute("aria-disabled")).to.equal("false");
        expect(lakes.isSwitchedOn()).to.be.false;

        lakes.setError("Unavailable");
        expect(eye.hasAttribute("data-error")).to.be.true;
        expect(eye.getAttribute("aria-pressed")).to.equal("true");
        expect(view.model.get("visible")).to.be.true;
        expect(view.el.innerText).to.include("New");

        lakes.setReady();
        eye.click();
        rivers.setReady();
        expect(rivers.isVisible()).to.be.false;
        expect(statusEl.innerText).to.equal("");
        eye.click();
        expect(statusEl.innerText).to.equal("Rivers · area");
        expect(lakes.isSwitchedOn()).to.be.false;
      });
    });

    describe("status rendering", () => {
      it("shows error details in the tooltip after the layer row has rendered", () => {
        const { view } = state;
        const errorMessage = "Layer source is unavailable.";
        document.body.append(view.el);

        view.model.setError(errorMessage);
        view.$el.tooltip("show");

        const tooltip = document.body.querySelector(
          `.${CLASS_NAMES.TOOLTIP} .${CLASS_NAMES.TOOLTIP_INNER}`,
        );
        expect(tooltip?.textContent).to.contain(errorMessage);
      });

      it("shows loading icon only when layer is visible", () => {
        state.view.model.set({
          status: "ready",
          visible: true,
          isLoadingLayer: true,
        });
        const iconVisible = state.view.el.querySelector(
          ".icon-spinner.loading",
        );
        expect(iconVisible).to.not.equal(null);

        state.view.model.set("visible", false);
        state.view.model.set("isLoadingLayer", false);
        const iconHidden = state.view.el.querySelector(".icon-spinner.loading");
        expect(iconHidden).to.equal(null);
      });

      it("shows loading icon when map model marks layer as loading", () => {
        state.view.model.set({
          status: "ready",
          visible: true,
          isLoadingLayer: true,
        });

        const iconVisible = state.view.el.querySelector(
          ".icon-spinner.loading",
        );
        expect(iconVisible).to.not.equal(null);

        state.view.model.set("isLoadingLayer", false);
        const iconHidden = state.view.el.querySelector(".icon-spinner.loading");
        expect(iconHidden).to.equal(null);
      });
    });

    describe("dataset filter icon", () => {
      const styleId = "datasetFilterTestStyles";
      before(() => MetacatUI.appModel.addCSS(mapCSS, styleId));
      after(() => MetacatUI.appModel.removeCSS(styleId));

      const dataset = cleanState(() => {
        const map = new MapModel();
        const model = map.addAsset({
          type: "CompoundLayer",
          label: "DARTS",
          assets: [
            { label: "Summary", minCameraHeight: 100 },
            {
              label: "Year Outlines",
              maxCameraHeight: 100,
              filters: [{ property: "year", allValues: [2020, 2021] }],
            },
            {
              label: "Coverage",
              filters: [{ property: "region", allValues: ["North", "South"] }],
            },
          ],
        });
        const move = (height) =>
          map.get("interactions").set("cameraPosition", { height });
        move(99);
        const { el, eye } = mount(new LayerItemView({ model }));
        const visibleIcons = () =>
          [...el.querySelectorAll(`.${CLASS_NAMES.FILTER_ICON}`)].filter(
            (icon) => icon.checkVisibility(),
          );
        const [, outlines, coverage] = model.assets.models;
        const year = outlines.get("filters").at(0);
        return { map, move, eye, visibleIcons, outlines, coverage, year };
      }, beforeEach);

      it("shows one funnel for two filtered views and hides it when both filters are cleared", () => {
        const { visibleIcons, outlines, coverage, year } = dataset;
        const region = coverage.get("filters").at(0);
        expect(visibleIcons()).to.have.length(0);
        outlines.setFilterValues(year, [2020]);
        expect(visibleIcons()).to.have.length(1);
        coverage.setFilterValues(region, ["North"]);
        expect(visibleIcons()).to.have.length(1);

        outlines.setFilterValues(year, [2020, 2021]);
        expect(visibleIcons()).to.have.length(1);
        coverage.setFilterValues(region, ["North", "South"]);
        expect(visibleIcons()).to.have.length(0);

        coverage.setFilterValues(region, ["South"]);
        expect(visibleIcons()).to.have.length(1);
        coverage.setFilterValues(region, []);
        expect(visibleIcons()).to.have.length(0);
      });

      it("hides the funnel when the dataset or the filtered view is off", () => {
        const { visibleIcons, outlines, year, eye } = dataset;
        outlines.setFilterValues(year, [2020]);
        eye.click();
        expect(visibleIcons()).to.have.length(0);
        eye.click();
        expect(visibleIcons()).to.have.length(1);

        outlines.setVisibility(false);
        expect(visibleIcons()).to.have.length(0);
        outlines.setVisibility(true);
        expect(visibleIcons()).to.have.length(1);
      });

      it("restores the funnel on zooming back in and hides it on reset", () => {
        const { visibleIcons, outlines, year, move, map } = dataset;
        outlines.setFilterValues(year, [2020]);
        move(100);
        expect(visibleIcons()).to.have.length(0);
        expect(year.get("values")).to.deep.equal([2020]);
        move(99);
        expect(visibleIcons()).to.have.length(1);

        map.resetLayerVisibility();
        expect(visibleIcons()).to.have.length(0);
      });
    });

    describe("filter icon", () => {
      it("omits the filter icon when Layer Details has no filter to edit", () => {
        const asset = new MapAsset({
          filters: new VectorFilters([
            { filterType: "numeric", property: "area", max: 10000 },
            { property: "region", allValues: [] },
            { property: "kind", allValues: ["tower"] },
          ]),
        });
        const view = new LayerItemView({ model: asset });
        try {
          view.render();
          expect(view.el.querySelector(`.${CLASS_NAMES.FILTER_ICON}`)).to.be
            .null;
        } finally {
          view.remove();
        }
      });

      it("shows the filter icon only when an editable filter limits a visible layer", () => {
        const asset = new MapAsset({
          visible: true,
          filters: new VectorFilters([
            { filterType: "numeric", property: "area", max: 10000 },
            {
              filterType: "categorical",
              property: "year",
              allValues: [2020, 2021],
              values: [2020, 2021],
            },
          ]),
        });
        const view = new LayerItemView({ model: asset });
        const styleId = "layerFilterTestStyles";
        MetacatUI.appModel.addCSS(mapCSS, styleId);
        try {
          view.render();
          document.body.append(view.el);
          const icon = view.el.querySelector(`.${CLASS_NAMES.FILTER_ICON}`);
          expect(icon.checkVisibility()).to.be.false;

          asset.get("filters").at(1).set("values", [2020]);
          expect(icon.checkVisibility()).to.be.true;

          asset.setVisibility(false);
          expect(icon.checkVisibility()).to.be.false;
        } finally {
          view.remove();
          MetacatUI.appModel.removeCSS(styleId);
        }
      });
    });
  });
});
