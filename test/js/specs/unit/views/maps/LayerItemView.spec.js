define([
  "views/maps/LayerItemView",
  "views/maps/LayerListView",
  "collections/maps/MapAssets",
  "models/maps/assets/MapAsset",
  "collections/maps/VectorFilters",
  "/test/js/specs/unit/views/maps/LayerItemViewHarness.js",
  "/test/js/specs/shared/clean-state.js",
  `text!${MetacatUI.root}/css/map-view.css`,
], (
  LayerItemView,
  LayerListView,
  MapAssets,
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

    afterEach(() => state.view.remove());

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
      it("keeps the row highlighted while a search refresh hides the layer", () => {
        const { view } = state;
        view.model.set("temporarilyHidden", true);
        view.render();
        expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.true;
      });

      describe("unavailable layers", () => {
        const styleId = "layerItemTestStyles";
        before(() => MetacatUI.appModel.addCSS(mapCSS, styleId));
        after(() => MetacatUI.appModel.removeCSS(styleId));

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
            expect(
              getComputedStyle(
                eye.querySelector(`.${CLASS_NAMES.UNAVAILABLE_ICON}`),
              ).display,
            ).not.to.equal("none");
            expect(list.el.querySelector(`.${CLASS_NAMES.WARNING_ICON}`)).to
              .exist;
            collection.at(0).updateCameraHeight(100);
            eye.focus();
            const message = document.getElementById(
              eye.getAttribute("aria-describedby"),
            ).textContent;
            expect(message).to.include(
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
          view.isCategorized = true;
          view.render();
          document.body.append(view.el);
          const eye = harness.getVisibilityToggle()[0];
          const open = eye.querySelector(`.${CLASS_NAMES.VISIBILITY_ICON}`);
          const closed = eye.querySelector(`.${CLASS_NAMES.UNAVAILABLE_ICON}`);
          const tooltip = () =>
            document.querySelector(
              `.${CLASS_NAMES.TOOLTIP} .${CLASS_NAMES.TOOLTIP_INNER}`,
            );
          const hint = "Zoom in to see this layer";

          view.model.set("maxCameraHeight", 200);
          view.model.updateCameraHeight(200);
          expect(eye.getAttribute("aria-disabled")).to.equal("true");
          expect(eye.getAttribute("aria-label")).to.contain("Layer label");
          expect(eye.getAttribute("aria-pressed")).to.equal("true");
          expect(getComputedStyle(open).display).to.equal("none");
          expect(getComputedStyle(closed).display).not.to.equal("none");
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.false;
          expect(
            document.getElementById(eye.getAttribute("aria-describedby"))
              .textContent,
          ).to.equal(hint);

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
          expect(getComputedStyle(closed).display).to.equal("none");
          expect(getComputedStyle(open).display).not.to.equal("none");
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.true;
        });

        it("shows the error until recovery and leaves the layer switched off", () => {
          const { view, harness } = state;
          document.body.append(view.el);
          const eye = harness.getVisibilityToggle()[0];
          const closed = eye.querySelector(`.${CLASS_NAMES.UNAVAILABLE_ICON}`);
          const icon = harness.getLayerIconVisibilityToggle();
          const explanation = () =>
            document.getElementById(eye.getAttribute("aria-describedby"))
              .textContent;

          view.model.set({ minCameraHeight: 100, visible: false });
          view.model.updateCameraHeight(99);
          eye.click();
          expect(view.model.get("visible")).to.be.false;
          expect(eye.getAttribute("aria-pressed")).to.equal("false");
          expect(explanation()).to.equal("Zoom out to see this layer");
          expect(getComputedStyle(icon).display).to.equal("none");
          expect(getComputedStyle(closed).display).not.to.equal("none");

          view.model.setError("Layer failed to load");
          expect(explanation()).to.contain("Layer failed to load");
          expect(getComputedStyle(closed).display).not.to.equal("none");
          view.model.setReady();
          expect(explanation()).to.equal("Zoom out to see this layer");

          view.model.updateCameraHeight(100);
          expect(view.model.get("visible")).to.be.false;
          expect(getComputedStyle(icon).display).not.to.equal("none");
          expect(getComputedStyle(closed).display).to.equal("none");
        });
      });

      it("keeps a failed layer hidden when its row or eye is clicked and allows opening Settings", () => {
        const { view } = state;
        const asset = view.model;
        const toggle = view.el.querySelector(
          `.${CLASS_NAMES.VISIBILITY_TOGGLE}`,
        );
        asset.setError("Layer failed to load");

        for (const target of [
          view.el,
          state.harness.getLabelText()[0],
          toggle,
        ]) {
          target.click();

          expect(asset.get("visible")).to.be.false;
          expect(view.el.classList.contains(CLASS_NAMES.SHOWN)).to.be.false;
          expect(asset.get("status")).to.equal("error");
          expect(
            view.el.querySelector(`.${CLASS_NAMES.WARNING_ICON}`),
          ).to.not.equal(null);
        }
        expect(toggle.getAttribute("aria-disabled")).to.equal("true");

        view.el.querySelector(`.${CLASS_NAMES.SETTINGS_TOGGLE}`).click();

        expect(asset.get("selected")).to.be.true;
        expect(asset.get("visible")).to.be.false;
      });

      it("keeps focus on the eye and describes it with the error when the layer fails", () => {
        const { view } = state;
        const asset = view.model;
        document.body.append(view.el);
        const toggle = view.el.querySelector(
          `.${CLASS_NAMES.VISIBILITY_TOGGLE}`,
        );
        try {
          toggle.focus();

          asset.setError("Tile server unavailable");

          expect(document.activeElement).to.equal(toggle);
          const description = document.getElementById(
            toggle.getAttribute("aria-describedby"),
          );
          expect(description.textContent).to.contain("Tile server unavailable");

          asset.setReady();

          expect(toggle.hasAttribute("aria-describedby")).to.be.false;
        } finally {
          view.el.remove();
        }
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

      it("uses eye icon if layer is categorized", () => {
        state.view.isCategorized = true;
        state.view.render();

        expect(
          state.harness.getVisibilityToggle().children(".icon-eye-open"),
        ).to.have.lengthOf(1);
      });

      describe("when layer is not categorized", () => {
        it("uses layer's icon", () => {
          const icon = "<svg></svg>";
          state.view.model.set("icon", icon);
          state.view.render();

          expect(
            state.harness.getLayerIconVisibilityToggle().innerHTML,
          ).to.equal(icon);
        });

        it("uses the default icon if layer icon does not exist", () => {
          expect(
            state.harness.getLayerIconVisibilityToggle().innerHTML,
          ).to.equal(state.view.model.defaults().icon);
        });

        it("updates the icon when it's fetched", () => {
          state.view.model.set("iconStatus", "fetching");
          state.view.render();

          expect(
            state.harness.getLayerIconVisibilityToggle().innerHTML,
          ).to.equal(state.view.model.defaults().icon);

          const icon = "<svg></svg>";
          state.view.model.set("icon", icon);
          state.view.model.set("iconStatus", "success");

          expect(
            state.harness.getLayerIconVisibilityToggle().innerHTML,
          ).to.equal(icon);
        });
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

      it("highlights the filter icon when an editable filter limits a visible layer", () => {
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
        try {
          view.render();
          const icon = view.el.querySelector(`.${CLASS_NAMES.FILTER_ICON}`);
          const isHighlighted = () =>
            icon.classList.contains(CLASS_NAMES.FILTER_ICON_ACTIVE);
          expect(isHighlighted()).to.be.false;

          asset.get("filters").at(1).set("values", [2020]);
          expect(isHighlighted()).to.be.true;

          asset.setVisibility(false);
          expect(isHighlighted()).to.be.false;
        } finally {
          view.remove();
        }
      });
    });
  });
});
