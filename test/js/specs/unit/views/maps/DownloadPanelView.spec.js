define([
  "views/maps/DownloadPanelView",
  "models/maps/Map",
  "models/maps/assets/CesiumImagery",
], (DownloadPanelView, MapModel, CesiumImagery) => {
  const { expect } = chai;

  describe("DownloadPanelView", () => {
    const imagery = {
      type: "WebMapTileServiceImageryProvider",
      layerId: "rivers",
      label: "Rivers",
      services: [
        { type: "wmts", endpoint: "https://example.org/wmts" },
        { type: "png", endpoint: "https://example.org/{TileMatrix}" },
      ],
    };
    let map;
    let panel;
    let sandbox;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
      sandbox.stub(CesiumImagery.prototype, "getThumbnail");
      sandbox.stub(CesiumImagery.prototype, "createCesiumModel");
      map = new MapModel({
        layers: [
          {
            type: "CompoundLayer",
            label: "Water",
            assets: [imagery, { layerId: "outlines" }],
          },
          { ...imagery, layerId: "land", label: "Land" },
        ],
      });
      panel = new DownloadPanelView({ model: map }).render();
      document.body.append(panel.el);
      panel.points.add([
        { latitude: 1, longitude: 1 },
        { latitude: 1, longitude: 2 },
        { latitude: 2, longitude: 1 },
      ]);
      panel.generatePreviewPanel();
    });

    afterEach(() => {
      panel?.remove();
      sandbox.restore();
    });

    function selectPng(row) {
      row.checkboxEl.click();
      row.resolutionDropdownEl.value = "5";
      row.resolutionDropdownEl.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
      row.fileTypeDropdownEl.value = "png";
      row.fileTypeDropdownEl.dispatchEvent(
        new Event("change", { bubbles: true }),
      );
    }

    it("keeps the product, resolution and format when another view is hidden", () => {
      const [, outlines] = map.getRenderLayers();
      selectPng(panel.layerDownloadViews[1]);
      outlines.setVisibility(false);

      const [, land] = panel.layerDownloadViews;
      expect(land.checkboxEl.checked).to.be.true;
      expect(land.resolutionDropdownEl.value).to.equal("5");
      expect(land.fileTypeDropdownEl.value).to.equal("png");
      expect(panel.buttonEls.saveButton.dataset.status).to.equal("enabled");
    });

    for (const action of ["hide", "remove"]) {
      it(`requests only Land after you ${action} the Water dataset`, () => {
        const retrieve = sandbox
          .stub(panel, "retrieveDataFromURL")
          .resolves({ files: {} });
        const [water] = map.getAllLayers();
        selectPng(panel.layerDownloadViews[0]);
        if (action === "hide") water.setVisibility(false);
        else map.removeAsset(water);

        selectPng(panel.layerDownloadViews[0]);
        panel.buttonEls.saveButton.click();
        expect(retrieve.calledOnceWith("land")).to.be.true;
      });
    }

    it("lists imagery only when both the dataset and its view are on", () => {
      const [water] = map.getAllLayers();
      const [rivers] = map.getRenderLayers();
      const products = () =>
        panel.layerDownloadViews.map((view) => view.item.layerName);
      expect(products()).to.deep.equal(["Rivers", "Land"]);
      water.setVisibility(false);
      expect(products()).to.deep.equal(["Land"]);
      water.show();
      expect(products()).to.deep.equal(["Rivers", "Land"]);
      rivers.setVisibility(false);
      expect(products()).to.deep.equal(["Land"]);
    });
  });
});
