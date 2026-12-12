"use strict";

define([
  "models/maps/Map",
  "collections/maps/MapAssets",
  "models/maps/export/exportLayers",
], (Map, MapAssets, getExportLayers) => {
  const { expect } = chai;

  describe("exportLayers Test Suite", () => {
    let map;

    beforeEach(() => {
      map = new Map();
      map.set("terrains", new MapAssets([]));
    });

    it("counts visible layers that are still loading", () => {
      map.set(
        "layers",
        new MapAssets([
          { visible: true, opacity: 1, status: "loading" },
          { visible: false, opacity: 1, status: "loading" },
          { visible: true, opacity: 1, status: "ready" },
        ]),
      );

      expect(getExportLayers.getLoadingLayers(map)).to.have.lengthOf(1);
    });

    it("reports a failed layer only while the user has it switched on, and does not count it as loading", () => {
      map.set(
        "layers",
        new MapAssets([
          { visible: true, opacity: 1, status: "loading" },
          { visible: false, opacity: 1, status: "loading" },
          { visible: true, opacity: 1, status: "ready" },
        ]),
      );
      map.getAllLayers().forEach((layer) => {
        if (layer.get("status") === "loading") layer.set("status", "error");
      });

      // The model switches a failed layer off.
      expect(getExportLayers.getFailedLayers(map)).to.have.lengthOf(0);
      expect(getExportLayers.getLoadingLayers(map)).to.have.lengthOf(0);

      const failed = map
        .getAllLayers()
        .filter((layer) => layer.get("status") === "error");
      failed.forEach((layer) => layer.set("visible", true));
      expect(getExportLayers.getFailedLayers(map)).to.have.lengthOf(2);
      failed[0].set("visible", false);
      expect(getExportLayers.getFailedLayers(map)).to.have.lengthOf(1);
    });

    it("counts a visible terrain that is still loading, and reports one that failed", () => {
      const terrain = new MapAssets([
        { visible: true, opacity: 1, status: "loading" },
        { visible: true, opacity: 1, status: "loading" },
      ]);
      map.set("layers", new MapAssets([]));
      map.set("terrains", terrain);

      expect(getExportLayers.getLoadingLayers(map)).to.have.lengthOf(1);
      terrain.first().set("status", "error");
      expect(getExportLayers.getLoadingLayers(map)).to.have.lengthOf(0);
      expect(getExportLayers.getFailedLayers(map)).to.have.lengthOf(1);
    });
  });
});
