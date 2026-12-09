define(["collections/maps/VectorFilters"], (VectorFilters) => {
  const expect = chai.expect;

  describe("VectorFilters", () => {
    it("uses the configured selection as choices when the type is omitted", () => {
      const filters = new VectorFilters([
        { property: "structureType", values: ["station", "tower"] },
      ]);
      const filter = filters.at(0);

      expect(filter.get("allValues")).to.deep.equal(["station", "tower"]);
      expect(filter.get("values")).to.deep.equal(["station", "tower"]);
      expect(filter.get("active")).to.be.false;
    });

    it("selects the configured choices if the type and selection are omitted", () => {
      const filters = new VectorFilters([
        { property: "year", allValues: [2020, 2021] },
      ]);

      expect(filters.at(0).get("values")).to.deep.equal([2020, 2021]);
    });

    it("keeps a categorical filter without choices inactive after a value change", () => {
      const filters = new VectorFilters([
        { filterType: "categorical", property: "region" },
      ]);
      const filter = filters.at(0);

      filter.set("values", ["north"]);

      expect(filter.isActive()).to.be.false;
    });

    it("returns the categorical filters with choices in their original order", () => {
      const filters = new VectorFilters([
        { property: "year", allValues: [2020, 2021], values: [2020] },
        { property: "region", allValues: [] },
        { filterType: "numeric", property: "area", min: 10, allValues: [10] },
        { property: "station", allValues: ["north", "south"] },
      ]);

      expect(filters.getEditableFilters()).to.deep.equal([
        filters.at(0),
        filters.at(3),
      ]);
    });
  });
});
