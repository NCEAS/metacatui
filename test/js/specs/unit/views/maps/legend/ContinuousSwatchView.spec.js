define([
  "views/maps/legend/ContinuousSwatchView",
  "models/maps/AssetColorPalette",
  "/test/js/specs/shared/clean-state.js",
  "/test/js/specs/unit/views/maps/legend/ContinuousSwatchViewHarness.js",
], (
  ContinuousSwatchView,
  AssetColorPalette,
  cleanState,
  ContinuousSwatchViewHarness,
) => {
  const expect = chai.expect;

  describe("ContinuousSwatchView Test Suite", () => {
    const state = cleanState(() => {
      const view = new ContinuousSwatchView({
        model: new AssetColorPalette({
          paletteType: "continuous",
          colors: [
            { value: 0, color: "#ff000033" },
            { value: 25, color: { blue: 1, alpha: 0.6 } },
            { value: 100, color: "#ffffff" },
          ],
        }),
      });
      const harness = new ContinuousSwatchViewHarness(view);

      return { view, harness };
    }, beforeEach);

    afterEach(() => state.view.remove());

    describe("Initialization", () => {
      it("creates an ContinuousSwatchView instance", () => {
        expect(state.view).to.be.instanceof(ContinuousSwatchView);
      });
    });

    describe("render", () => {
      it("places colour and opacity stops at the same percentages", () => {
        state.view.render();

        const swatch = state.harness.getSwatch()[0];
        expect(swatch.style.backgroundImage)
          .to.include("rgb(255, 0, 0)")
          .and.include("rgb(0, 0, 255) 25%")
          .and.include("rgb(255, 255, 255)");
        expect(swatch.style.maskImage)
          .to.include("0.2)")
          .and.include("0.6) 25%");
      });

      it("uses the final colour in the legend gradient when the last two stops resolve to the same value", () => {
        const palette = state.view.model;
        palette.get("colors").reset([
          { value: 0, color: "#ffffff00" },
          { value: 1, color: "#00ff004c" },
          { value: "max", color: "#0000ff" },
        ]);

        palette.set("maxVal", 1);
        const { backgroundImage, maskImage } =
          state.harness.getSwatch()[0].style;
        for (const gradient of [backgroundImage, maskImage]) {
          expect(gradient)
            .to.include("rgb(0, 0, 255)")
            .and.not.include("(0, 255, 0");
        }

        palette.set("maxVal", 2);
        expect(state.harness.getSwatch()[0].style.backgroundImage).to.include(
          "rgb(0, 255, 0) 50%",
        );
      });

      it("hides the scale for empty search results and shows the new range when results return", () => {
        const { view } = state;
        const palette = view.model;
        palette.get("colors").last().set("value", "max");
        document.body.append(view.el);

        palette.set("maxVal", 100);
        expect(view.$el.is(":visible")).to.be.true;
        expect(view.$el.text()).to.include("100");

        // The geohash layer clears the maximum when a search has no results.
        palette.set("maxVal", null);
        expect(view.$el.is(":visible")).to.be.false;

        palette.set("maxVal", 500);
        expect(view.$el.is(":visible")).to.be.true;
        expect(view.$el.text()).to.include("500");
      });

      it("rerenders when minVal/maxVal of the palette changes", () => {
        // Because of how backbone event handlers are triggered, we have to bind spy before the object creation.
        // https://stackoverflow.com/questions/8441612/why-is-this-sinon-spy-not-being-called-when-i-run-this-test
        const spy = sinon.spy(ContinuousSwatchView.prototype, "render");
        const view = new ContinuousSwatchView({
          model: new AssetColorPalette({
            colors: [{}, {}],
          }),
        });

        view.model.set("minVal", -10);
        view.model.set("maxVal", 10);

        expect(spy.callCount).to.equal(2);
      });
    });
  });
});
