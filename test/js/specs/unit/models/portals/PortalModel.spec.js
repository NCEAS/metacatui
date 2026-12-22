define(["jquery", "models/portals/PortalModel", "models/portals/PortalImage"], (
  $,
  PortalModel,
  PortalImage,
) => {
  const expect = chai.expect;

  const parsePortal = (optionsXML) => {
    const xml = new DOMParser().parseFromString(
      `<por:portal xmlns:por="https://purl.dataone.org/portals-1.1.0">
        <label>Test portal</label>
        <definition><filter><field>formatType</field><value>METADATA</value></filter></definition>
        ${optionsXML}
      </por:portal>`,
      "application/xml",
    );
    const portal = new PortalModel({});
    portal.set(portal.parse(xml));
    delete window.filterXML;
    return portal;
  };

  const getRootOptions = (xml) => {
    const root = new DOMParser().parseFromString(
      xml,
      "application/xml",
    ).documentElement;
    return Array.from(root.children).filter(
      (child) => child.localName === "option",
    );
  };

  describe("PortalModel custom URLs", () => {
    it("reports a blocked URL as taken regardless of case", () => {
      const portal = new PortalModel({
        checkedNodeLabels: true,
        labelBlockList: ["KNB"],
      });
      const labelTaken = sinon.spy();
      const labelAvailable = sinon.spy();
      portal.on("labelTaken", labelTaken);
      portal.on("labelAvailable", labelAvailable);

      portal.checkLabelAvailability("knb");

      expect(labelTaken.calledOnce).to.equal(true);
      expect(labelAvailable.called).to.equal(false);
    });

    it("rechecks a taken URL and cancels each save attempt", () => {
      const sandbox = sinon.createSandbox();
      const portal = new PortalModel({ isNew: true, label: "taken-url" });
      sandbox.stub(portal, "isValid").returns(true);
      const checkAvailability = sandbox
        .stub(portal, "checkLabelAvailability")
        .callsFake(() => portal.labelTaken("taken-url"));
      const cancelSave = sandbox.spy();
      portal.on("cancelSave", cancelSave);
      try {
        portal.save();
        portal.save();

        expect(checkAvailability.callCount).to.equal(2);
        expect(cancelSave.callCount).to.equal(2);
      } finally {
        portal.stopListening();
        portal.off();
        sandbox.restore();
      }
    });
  });

  describe("PortalModel fetch", () => {
    let sandbox;
    let portal;
    let ajax;
    let xml;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
      portal = new PortalModel({ id: "test-load-error", label: "Original" });
      ajax = sandbox.stub($, "ajax");
      // Valid XML containing invalid map JSON.
      xml = new DOMParser().parseFromString(
        `<por:portal xmlns:por="https://purl.dataone.org/portals-1.1.0">
          <label>Loaded portal</label>
          <definition><filter><field>formatType</field><value>METADATA</value></filter></definition>
          <section>
            <label>Map</label>
            <content><markdown>Visualization</markdown></content>
            <option><optionName>sectionType</optionName><optionValue>visualization</optionValue></option>
            <option><optionName>visualizationType</optionName><optionValue>cesium</optionValue></option>
            <option><optionName>mapConfig</optionName><optionValue><![CDATA[{invalid}]]></optionValue><optionValue>keep this value</optionValue></option>
          </section>
        </por:portal>`,
        "application/xml",
      );
    });

    afterEach(() => {
      portal.stopListening();
      portal.off();
      delete MetacatUI.portals["test-load-error"];
      delete window.filterXML;
      sandbox.restore();
    });

    it("loads the portal with only the malformed map disabled", () => {
      const error = sandbox.spy();
      const sync = sandbox.spy();
      portal.on("error", error);
      portal.on("sync", sync);
      portal.fetch({ objectOnly: true });

      // Simulate a successful XML response containing invalid map JSON.
      expect(() => ajax.firstCall.args[0].success(xml)).not.to.throw();
      delete window.filterXML;

      expect(error.called).to.equal(false);
      expect(sync.calledOnce).to.equal(true);
      expect(portal.get("label")).to.equal("Loaded portal");
      const section = portal.get("sections")[0];
      expect(section.get("mapConfigError")).to.match(
        /map configuration.*invalid JSON/i,
      );
      expect(section.get("mapModel")).to.equal(null);
      expect(() => section.reportSectionChange(true)).not.to.throw();
    });

    it("preserves the invalid map option when saving other portal edits", () => {
      portal.fetch({ objectOnly: true });
      ajax.firstCall.args[0].success(xml);
      delete window.filterXML;
      portal.set("name", "Updated portal title");

      const serialized = portal.serialize();
      expect(serialized, portal.get("errorMessage")).to.be.a("string");
      const saved = new DOMParser().parseFromString(
        serialized,
        "application/xml",
      );
      expect(saved.getElementsByTagName("name")[0].textContent).to.equal(
        "Updated portal title",
      );
      const savedOption = saved
        .getElementsByTagName("section")[0]
        .getElementsByTagName("option")[2];
      expect(
        savedOption.isEqualNode(xml.getElementsByTagName("option")[2]),
      ).to.equal(true);
    });

    it("keeps the map editable and preserves an invalid dataset when saving the portal", () => {
      const dataset = {
        type: "CompoundLayer",
        layerId: "cities",
        label: "Cities",
        assets: [{ layerId: "districts" }, null],
      };
      xml.getElementsByTagName("optionValue")[2].textContent = JSON.stringify({
        layers: [dataset, { layerId: "roads", label: "Roads" }],
      });
      portal.fetch({ objectOnly: true });
      ajax.firstCall.args[0].success(xml);
      delete window.filterXML;
      const section = portal.get("sections")[0];
      expect(section.get("mapConfigError")).to.be.null;
      const [cities, roads] = section.get("mapModel").getAllLayers();
      expect(cities.get("status")).to.equal("error");
      roads.set("label", "Highways");

      const saved = new DOMParser().parseFromString(
        portal.serialize(),
        "application/xml",
      );
      const { layers } = JSON.parse(
        saved.getElementsByTagName("optionValue")[2].textContent,
      );
      expect(layers[0]).to.deep.equal(dataset);
      expect(layers[1].label).to.equal("Highways");
    });

    it("loads a valid map config and fires sync event", () => {
      xml.getElementsByTagName("optionValue")[2].textContent =
        '{"showToolbar":false}';
      const sync = sandbox.spy();
      const error = sandbox.spy();
      portal.on("sync", sync);
      portal.on("error", error);
      portal.fetch({ objectOnly: true });

      ajax.firstCall.args[0].success(xml);
      delete window.filterXML;

      expect(error.called).to.equal(false);
      expect(sync.calledOnce).to.equal(true);
      expect(portal.get("label")).to.equal("Loaded portal");
      expect(
        portal.get("sections")[0].get("mapModel").get("showToolbar"),
      ).to.equal(false);
    });

    it("clears the map error when a corrected configuration is loaded", () => {
      portal.fetch({ objectOnly: true });
      ajax.firstCall.args[0].success(xml);
      delete window.filterXML;
      expect(portal.get("sections")[0].get("mapConfigError")).to.be.a("string");

      xml.getElementsByTagName("optionValue")[2].textContent =
        '{"showToolbar":false}';
      const section = portal.get("sections")[0];
      section.set(section.parse(xml.getElementsByTagName("section")[0]));

      expect(section.get("mapConfigError")).to.equal(null);
      expect(section.get("mapModel").get("showToolbar")).to.equal(false);
    });

    it("reports missing portal responses", () => {
      const error = sandbox.spy();
      const notFound = sandbox.spy();
      const response = { status: 404 };
      portal.on("error", error);
      portal.on("notFound", notFound);
      portal.fetch({ objectOnly: true });

      ajax.firstCall.args[0].error(response);

      expect(error.calledWith(portal, response)).to.equal(true);
      expect(notFound.calledOnce).to.equal(true);
    });
  });

  describe("PortalModel root options", () => {
    it("projects the first value, booleans, and page order from direct root options", () => {
      const portal = parsePortal(`
        <option><optionName>hideData</optionName><optionValue>true</optionValue><optionValue>trailing</optionValue></option>
        <option><optionName>hideMetrics</optionName><optionValue>false</optionValue></option>
        <option><optionName>pageOrder</optionName><optionValue>Data,Map</optionValue></option>
        <option><optionName>customOption</optionName><optionValue>custom</optionValue></option>
      `);

      expect(portal.get("hideData")).to.equal(true);
      expect(portal.get("hideMetrics")).to.equal(false);
      expect(portal.get("pageOrder")).to.deep.equal(["Data", "Map"]);
      expect(portal.get("customOption")).to.equal("custom");
    });

    it("rejects an invalid trailing root option value during parse", () => {
      expect(() =>
        parsePortal(
          "<option><optionName>hideData</optionName><optionValue>true</optionValue><optionValue> </optionValue></option>",
        ),
      ).to.throw(/optionValue/);
      delete window.filterXML;
    });

    it("updates only the exact known option and preserves unknown and trailing values", () => {
      const portal = parsePortal(`
        <option><optionName>primaryColorExtra</optionName><optionValue>leave me</optionValue></option>
        <option><optionName>primaryColor</optionName><optionValue>#123456</optionValue><optionValue>second</optionValue></option>
        <option><optionName>customOption</optionName><optionValue>custom</optionValue></option>
      `);
      portal.set("primaryColor", "#abcdef");

      const serialized = portal.serialize();
      const options = getRootOptions(serialized);
      const valuesFor = (name) =>
        options
          .filter((option) => option.firstElementChild.textContent === name)
          .map((option) =>
            Array.from(option.children)
              .slice(1)
              .map((value) => value.textContent),
          );

      expect(valuesFor("primaryColorExtra")).to.deep.equal([["leave me"]]);
      expect(valuesFor("primaryColor")).to.deep.equal([["#abcdef", "second"]]);
      expect(valuesFor("customOption")).to.deep.equal([["custom"]]);
    });

    it("removes a default-valued known option and writes a new known option", () => {
      const portal = parsePortal(
        "<option><optionName>primaryColor</optionName><optionValue>#123456</optionValue></option>",
      );
      portal.set("primaryColor", portal.defaults().primaryColor);
      portal.set("theme", "dark");

      const options = getRootOptions(portal.serialize());
      const names = options.map(
        (option) => option.firstElementChild.textContent,
      );

      expect(names).not.to.include("primaryColor");
      expect(names).to.include("theme");
      expect(
        options.find(
          (option) => option.firstElementChild.textContent === "theme",
        ).children[1].textContent,
      ).to.equal("dark");
    });

    it("reports invalid known option values through the outer serialization error", () => {
      const portal = parsePortal("");
      portal.set("theme", "  ");
      let saveError;
      portal.on("errorSaving", (message) => {
        saveError = message;
      });

      expect(portal.serialize()).to.equal(undefined);
      expect(saveError).to.equal(
        MetacatUI.appModel.get("portalEditSaveErrorMsg"),
      );
      expect(portal.get("errorMessage")).to.match(/optionValue/);
    });
  });

  describe("PortalModel getRandomSectionImage", () => {
    let sandbox;

    beforeEach(() => {
      sandbox = sinon.createSandbox();
    });

    afterEach(() => {
      sandbox.restore();
    });

    it("skips a 404 image and returns the next available image", () => {
      const portal = new PortalModel({
        defaultSectionImageIds: ["missing.png", "available.png"],
      });
      const imageExists = sandbox
        .stub(PortalImage.prototype, "imageExists")
        .callsFake(function checkImage() {
          return this.get("identifier") === "available.png";
        });

      const image = portal.getRandomSectionImage();

      expect(image).to.be.instanceOf(PortalImage);
      expect(image.get("identifier")).to.equal("available.png");
      expect(imageExists.firstCall.thisValue.get("identifier")).to.equal(
        "missing.png",
      );
      expect(portal.getRandomSectionImage().get("identifier")).to.equal(
        "available.png",
      );
      expect(imageExists.callCount).to.equal(3);
    });

    it("returns an empty string when every image responds with 404", () => {
      const portal = new PortalModel({
        defaultSectionImageIds: ["missing-1.png", "missing-2.png"],
      });
      const imageExists = sandbox
        .stub(PortalImage.prototype, "imageExists")
        .returns(false);

      expect(portal.getRandomSectionImage()).to.equal("");
      expect(imageExists.firstCall.thisValue.get("identifier")).to.equal(
        "missing-1.png",
      );
      expect(imageExists.secondCall.thisValue.get("identifier")).to.equal(
        "missing-2.png",
      );
      expect(portal.getRandomSectionImage()).to.equal("");
      expect(imageExists.callCount).to.equal(2);
    });
  });
});
