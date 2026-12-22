define([
  "../../../../../../../../src/js/models/maps/assets/CesiumGeohash",
  "../../../../../../../../src/js/models/maps/Map",
], function (CesiumGeohash, MapModel) {
  // Configure the Chai assertion library
  var should = chai.should();
  var expect = chai.expect;

  describe("CesiumGeohash Test Suite", function () {
    /* Set up */
    beforeEach(function () {
      this.map = new MapModel();
      this.model = new CesiumGeohash();
      this.model.set("mapModel", this.map);
    });

    /* Tear down */
    afterEach(function () {
      this.model = null;
    });

    describe("Initialization", function () {
      it("should create a CesiumGeohash instance", function () {
        new CesiumGeohash().should.be.instanceof(CesiumGeohash);
      });

      it("should configure labels", function () {
        this.model.get("type").should.equal("CzmlDataSource");
        const noLabelModel = new CesiumGeohash({ showLabels: false });
        noLabelModel.get("type").should.equal("GeoJsonDataSource");
      });

      it("saves its initialized type rather than the raw default", function () {
        expect(this.model.toConfig().type).to.equal("CzmlDataSource");
      });

      it("reloads configured default colors as AssetColor values", function () {
        const config = this.model.toConfig();
        const reloaded = new CesiumGeohash(config);

        expect(reloaded.get("outlineColor").get("color")).to.deep.equal(
          this.model.get("outlineColor").get("color"),
        );
        expect(reloaded.get("highlightColor").get("color")).to.deep.equal(
          this.model.get("highlightColor").get("color"),
        );
        expect(
          reloaded.get("colorPalette").get("colors").toJSON(),
        ).to.deep.equal(this.model.get("colorPalette").get("colors").toJSON());
      });

      it("keeps a disabled outline after saving and reloading", function () {
        const model = new CesiumGeohash({
          type: "CesiumGeohash",
          outlineColor: null,
          visible: false,
        });
        const config = model.toConfig();
        const reloaded = new CesiumGeohash(config);

        expect(config).to.have.property("outlineColor", null);
        expect(reloaded.get("outlineColor")).to.equal(null);
      });
    });

    describe("getGeohashes", function () {
      it("should return the geohashes", function () {
        const geohashes = this.model.getGeohashes();
        geohashes.type.should.equal("Geohashes");
      });

      it("should return the geohashes in the current extent", function () {
        const geohashes = this.model.getGeohashesForExtent();
        geohashes.type.should.equal("Geohashes");
      });
    });

    describe("Output Formats", function () {
      it("should return the GeoJSON", function () {
        const geojson = this.model.getGeoJSON();
        geojson.type.should.equal("FeatureCollection");
      });

      it("should return the CZML", function () {
        const czml = this.model.getCZML();
        czml.should.be.an("array");
        czml[0].should.have.property("id");
        czml[0].should.have.property("name");
        czml[0].should.have.property("version");
      });
    });

    describe("Cesium", function () {
      it("should create a Cesium model", function () {
        this.model.get("cesiumModel").should.be.an("object");
      });
    });

    describe("Geohash Layer Specific", function () {
      it("should replace the geohashes", function () {
        this.model.replaceGeohashes([
          { hashString: "9q" },
          { hashString: "9r" },
          { hashString: "9x" },
        ]);
        this.model.get("geohashes").length.should.equal(3);
      });

      it("clears the geohashes and palette maximum for empty results", function () {
        this.model.replaceGeohashes([{ hashString: "9q", count: 10 }]);
        this.model.replaceGeohashes();
        this.model.get("geohashes").length.should.equal(0);
        expect(this.model.get("colorPalette").get("maxVal")).to.be.null;
      });

      it("should get the precision", function () {
        this.model.replaceGeohashes();
        this.model.set("maxGeoHashes", 32);
        console.log(this.map.attributes);
        console.log(this.map.get("interactions"));
        this.map.get("interactions").setViewExtent({
          north: 90,
          south: -90,
          east: 180,
          west: -180,
        });
        this.model.getPrecision().should.equal(1);
      });

      it("should get the property of interest", function () {
        this.model.getPropertyOfInterest().should.equal("count");
      });

      it("should calculate the min and max vals for the color palette", function () {
        this.model.replaceGeohashes([
          { hashString: "9q", count: 10 },
          { hashString: "9r", count: 50 },
        ]);
        this.model.updateColorRangeValues();
        this.model.get("colorPalette").get("minVal").should.equal(10);
        this.model.get("colorPalette").get("maxVal").should.equal(50);
      });

      it("uses the latest counts for colours and labels after reset", async function () {
        const layer = new CesiumGeohash({
          colorPalettes: [
            this.model.toConfig().colorPalette,
            { property: "hashString", colors: [{ color: "#ffffff" }] },
          ],
        });
        const [counts, hashes] = layer.get("colorPalettes");
        sinon.stub(layer, "runVisualizers");
        this.map.get("interactions").setViewExtent({
          north: 46,
          south: 30,
          east: -110,
          west: -125,
        });
        layer.set("mapModel", this.map);
        await layer.whenReady();
        layer.replaceGeohashes([
          { hashString: "9q", properties: { count: 10 } },
          { hashString: "9r", properties: { count: 50 } },
          { hashString: "9w" },
        ]);
        await layer.whenReady();
        expect(counts.get("maxVal")).to.equal(50);

        const labels = () =>
          layer.getEntities().map((entity) => entity.label.text.getValue());
        layer.set("colorPalette", hashes);
        expect(labels()).to.deep.equal(["9q", "9r", "9w"]);

        layer.replaceGeohashes([
          { hashString: "9q", properties: { count: 100 } },
          { hashString: "9r", properties: { count: 500 } },
        ]);
        await layer.whenReady();
        expect(counts.get("minVal")).to.equal(100);
        expect(counts.get("maxVal")).to.equal(500);
        expect(hashes.get("maxVal")).to.be.null;

        layer.resetVisibility();
        expect(labels()).to.deep.equal(["100", "500"]);
        const [q, r] = layer.getEntities();
        expect(q.polygon.material.color.getValue()).not.to.deep.equal(
          r.polygon.material.color.getValue(),
        );
      });
    });
  });
});
