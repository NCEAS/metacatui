define([
  "views/maps/legend/CategoricalSwatchView",
  "models/maps/AssetColor",
  "/test/js/specs/shared/clean-state.js",
  "/test/js/specs/unit/views/maps/legend/CategoricalSwatchViewHarness.js",
], (
  CategoricalSwatchView,
  AssetColor,
  cleanState,
  CategoricalSwatchViewHarness,
) => {
  const expect = chai.expect;

  describe("CategoricalSwatchView Test Suite", () => {
    const state = cleanState(() => {
      const view = new CategoricalSwatchView({
        model: new AssetColor({ color: "#17c0d366" }),
      });
      const harness = new CategoricalSwatchViewHarness(view);

      return { view, harness };
    }, beforeEach);

    describe("Initialization", () => {
      it("creates an CategoricalSwatchView instance", () => {
        expect(state.view).to.be.instanceof(CategoricalSwatchView);
      });
    });

    describe("render", () => {
      it("preserves the opacity of an eight-digit hex colour", () => {
        state.view.render();

        expect(state.harness.getSwatch().css("background-color")).to.equal(
          "rgba(23, 192, 211, 0.4)",
        );
      });
    });
  });
});
