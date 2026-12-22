define(["models/maps/AssetColor"], function (AssetColor) {
  const expect = chai.expect;

  describe("AssetColor Test Suite", function () {
    describe("getCss", function () {
      it("should use the alpha as a fraction", function () {
        const color = new AssetColor({
          color: { red: 1, green: 0.5, blue: 0, alpha: 0.5 },
        });
        expect(color.getCss()).to.equal("rgba(255, 127.5, 0, 0.5)");
      });

      it("should be opaque by default", function () {
        const color = new AssetColor({ color: { red: 0, green: 0, blue: 1 } });
        expect(color.getCss()).to.equal("rgba(0, 0, 255, 1)");
      });
    });
  });
});
