"use strict";

define(["common/ScaleBarUtilities"], (ScaleBarUtilities) => {
  const { expect } = chai;

  describe("ScaleBarUtilities Test Suite", () => {
    it("chooses the longest distance that fits", () => {
      const choice = ScaleBarUtilities.chooseScaleBar(10, 150);
      // 10 m per pixel: 1 km is 100 px, 2 km is 200 px.
      expect(choice.meters).to.equal(1000);
      expect(choice.widthPx).to.equal(100);
      expect(choice.label).to.equal("1 km");
    });

    it("returns null when the scale is unknown", () => {
      expect(ScaleBarUtilities.chooseScaleBar(null, 150)).to.equal(null);
      expect(ScaleBarUtilities.chooseScaleBar(0, 150)).to.equal(null);
      expect(ScaleBarUtilities.chooseScaleBar(NaN, 150)).to.equal(null);
    });

    it("formats distances", () => {
      expect(ScaleBarUtilities.formatDistance(50000)).to.equal("50 km");
      expect(ScaleBarUtilities.formatDistance(200)).to.equal("200 m");
      expect(ScaleBarUtilities.formatDistance(0.5)).to.equal("50 cm");
    });
  });
});
