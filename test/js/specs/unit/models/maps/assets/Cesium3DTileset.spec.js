"use strict";

define(["models/maps/assets/Cesium3DTileset"], (Cesium3DTileset) => {
  const { expect } = chai;

  describe("Cesium3DTileset Test Suite", () => {
    describe("updateAppearance", () => {
      let tileset;
      let cesiumModel;

      beforeEach(() => {
        // Hidden, so no Cesium tileset is created; a stand-in is used instead.
        tileset = new Cesium3DTileset({
          type: "Cesium3DTileset",
          visible: false,
          opacity: 1,
        });
        cesiumModel = { show: true, style: null };
        tileset.set("cesiumModel", cesiumModel, { silent: true });
      });

      it("stops showing a hidden tileset, so it does not request tiles", () => {
        tileset.updateAppearance();
        expect(cesiumModel.show).to.equal(false);
      });

      it("hides a tileset whose opacity is zero", () => {
        tileset.set({ visible: true, opacity: 0 }, { silent: true });
        tileset.updateAppearance();
        expect(cesiumModel.show).to.equal(false);
      });

      it("hides a temporarily hidden tileset", () => {
        tileset.set(
          { visible: true, temporarilyHidden: true },
          { silent: true },
        );
        tileset.updateAppearance();
        expect(cesiumModel.show).to.equal(false);
      });

      it("shows the tileset again when it becomes visible", () => {
        tileset.updateAppearance();
        tileset.set("visible", true, { silent: true });
        tileset.updateAppearance();
        expect(cesiumModel.show).to.equal(true);
      });
    });
  });
});
