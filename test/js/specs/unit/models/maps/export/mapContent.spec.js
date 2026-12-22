"use strict";

define([
  "backbone",
  "models/maps/export/legendEntries",
  "models/maps/export/citations",
], (Backbone, getLegendEntries, getCitations) => {
  const { expect } = chai;

  const makeLayer = (attributes) => ({
    get: (key) => attributes[key],
    getProviderCredit: () => attributes.providerCredit || "",
    isVisible: () =>
      attributes.temporarilyHidden !== true &&
      Boolean(attributes.visible) &&
      (attributes.opacity ?? 1) > 0,
  });

  const makeMap = (layers) => ({
    getAllLayers: () => layers,
  });

  const makeColor = (label, value, css) => {
    const color = new Backbone.Model({ label, value });
    color.getCss = () => css;
    return color;
  };

  const makePalette = (attributes, colors) => {
    const palette = new Backbone.Model({
      ...attributes,
      colors: new Backbone.Collection(colors),
    });
    return palette;
  };

  describe("mapExport content Test Suite", () => {
    describe("getCitations", () => {
      it("lists the attribution of visible layers only", () => {
        const map = makeMap([
          makeLayer({ visible: true, label: "A", attribution: "Source 1" }),
          makeLayer({ visible: false, label: "B", attribution: "Source 2" }),
        ]);
        expect(getCitations(map)).to.deep.equal([
          { layers: ["A"], text: "Source 1" },
        ]);
      });

      it("skips layers that are visible but fully transparent or temporarily hidden", () => {
        const map = makeMap([
          makeLayer({
            visible: true,
            opacity: 0,
            label: "A",
            attribution: "Source 1",
          }),
          makeLayer({
            visible: true,
            temporarilyHidden: true,
            label: "B",
            attribution: "Source 2",
          }),
        ]);
        expect(getCitations(map)).to.deep.equal([]);
      });

      it("groups layers that share an attribution", () => {
        const map = makeMap([
          makeLayer({ visible: true, label: "A", attribution: "Same" }),
          makeLayer({ visible: true, label: "B", attribution: "Same" }),
        ]);
        expect(getCitations(map)).to.deep.equal([
          { layers: ["A", "B"], text: "Same" },
        ]);
      });

      it("converts HTML to text and skips empty attributions", () => {
        const map = makeMap([
          makeLayer({
            visible: true,
            label: "<b>A</b>",
            attribution: '<a href="https://example.com">Example</a> &amp; Co',
          }),
          makeLayer({ visible: true, label: "B", attribution: "" }),
        ]);
        expect(getCitations(map)).to.deep.equal([
          { layers: ["A"], text: "Example & Co" },
        ]);
      });

      it("falls back to the imagery provider's credit", () => {
        const map = makeMap([
          makeLayer({
            visible: true,
            label: "A",
            providerCredit: "<b>Credit</b>",
          }),
        ]);
        expect(getCitations(map)[0].text).to.equal("Credit");
      });

      it("includes the attribution of the active terrain only", () => {
        const terrain = (label, attribution, visible = true) =>
          makeLayer({ visible, label, attribution });
        const first = terrain("Elevation", "Terrain source");
        const map = {
          getAllLayers: () => [],
          get: (key) =>
            key === "terrains" ? { first: () => first } : undefined,
        };
        expect(getCitations(map)).to.deep.equal([
          { layers: ["Elevation"], text: "Terrain source" },
        ]);
        first.get = (key) => ({ visible: false, opacity: 1 })[key];
        expect(getCitations(map)).to.deep.equal([]);
      });

      it("formats a citation with its layers", () => {
        expect(
          getCitations.formatCitation({ layers: ["A", "B"], text: "Text" }),
        ).to.equal("A, B: Text");
        expect(
          getCitations.formatCitation({ layers: [], text: "Text" }),
        ).to.equal("Text");
      });
    });

    describe("formatAttribution", () => {
      const { formatAttribution } = getCitations;
      const appUrl = "https://example.org/catalog";

      it("names the repository and portal, linking to the portal", () => {
        expect(
          formatAttribution({
            repositoryName: "Arctic Data Center",
            appUrl,
            portalName: "Permafrost Discovery Gateway",
            portalLabel: "pdg",
            portalTerm: "projects",
          }),
        ).to.equal(
          "This map was generated in the Arctic Data Center's Permafrost Discovery Gateway: https://example.org/catalog/projects/pdg",
        );
      });

      it("uses 'portals' in the portal URL when no term is given", () => {
        expect(
          formatAttribution({
            repositoryName: "Repo",
            appUrl,
            portalName: "Portal",
            portalLabel: "label",
          }),
        ).to.match(/\/portals\/label$/);
      });

      it("links to the app when the portal has no label", () => {
        expect(
          formatAttribution({
            repositoryName: "Repo",
            appUrl,
            portalName: "Portal",
          }),
        ).to.equal(`This map was generated in the Repo's Portal: ${appUrl}`);
      });

      it("names only the repository when there is no portal", () => {
        expect(formatAttribution({ repositoryName: "Repo", appUrl })).to.equal(
          `This map was generated in the Repo: ${appUrl}`,
        );
      });

      it("is empty without a repository name", () => {
        expect(
          formatAttribution({ appUrl, portalName: "Portal", portalLabel: "x" }),
        ).to.equal("");
        expect(formatAttribution()).to.equal("");
      });
    });

    describe("getLegendEntries", () => {
      const categorical = makePalette(
        { paletteType: "categorical", property: "type" },
        [
          makeColor("Forest", "forest", "rgb(0, 100, 0)"),
          makeColor("Water", "water", "rgb(0, 0, 100)"),
        ],
      );

      it("returns an entry for a visible layer with a palette", () => {
        const map = makeMap([
          makeLayer({
            visible: true,
            label: "Land cover",
            layerId: "lc",
            colorPalette: categorical,
          }),
        ]);
        const entries = getLegendEntries(map);
        expect(entries).to.have.lengthOf(1);
        expect(entries[0].name).to.equal("Land cover (type)");
        expect(entries[0].type).to.equal("categorical");
        expect(entries[0].categories).to.deep.equal([
          { label: "Forest", css: "rgb(0, 100, 0)" },
          { label: "Water", css: "rgb(0, 0, 100)" },
        ]);
      });

      it("skips hidden layers, layers hidden in the legend and layers without a palette", () => {
        const map = makeMap([
          makeLayer({ visible: false, label: "A", colorPalette: categorical }),
          makeLayer({
            visible: true,
            label: "B",
            hideInLegend: true,
            colorPalette: categorical,
          }),
          makeLayer({ visible: true, label: "C" }),
        ]);
        expect(getLegendEntries(map)).to.deep.equal([]);
      });

      it("leaves out categories removed by a filter", () => {
        const filter = new Backbone.Model({
          property: "type",
          filterType: "categorical",
          values: ["water"],
        });
        const map = makeMap([
          makeLayer({
            visible: true,
            label: "Land cover",
            colorPalette: categorical,
            filters: new Backbone.Collection([filter]),
          }),
        ]);
        expect(getLegendEntries(map)[0].categories).to.deep.equal([
          { label: "Water", css: "rgb(0, 0, 100)" },
        ]);
      });

      it("matches filters against the stored value, not the label", () => {
        const palette = makePalette(
          { paletteType: "categorical", property: "type" },
          [
            makeColor("water", "forest", "rgb(0, 100, 0)"),
            makeColor("Water", "water", "rgb(0, 0, 100)"),
          ],
        );
        const filter = new Backbone.Model({
          property: "type",
          filterType: "categorical",
          values: ["water"],
        });
        const map = makeMap([
          makeLayer({
            visible: true,
            label: "Land cover",
            colorPalette: palette,
            filters: new Backbone.Collection([filter]),
          }),
        ]);
        expect(getLegendEntries(map)[0].categories).to.deep.equal([
          { label: "Water", css: "rgb(0, 0, 100)" },
        ]);
      });

      it("places gradient stops by value, not evenly", () => {
        const palette = makePalette(
          {
            paletteType: "continuous",
            property: "depth",
            minVal: 0,
            maxVal: 100,
          },
          [
            makeColor("", "min", "a"),
            makeColor("", 10, "b"),
            makeColor("", "max", "c"),
          ],
        );
        const map = makeMap([
          makeLayer({ visible: true, label: "Depth", colorPalette: palette }),
        ]);
        const [entry] = getLegendEntries(map);
        expect(entry.stops.map((stop) => stop.offset)).to.deep.equal([
          0, 0.1, 1,
        ]);
      });

      it("skips layers that are visible but fully transparent", () => {
        const map = makeMap([
          makeLayer({
            visible: true,
            opacity: 0,
            label: "A",
            colorPalette: categorical,
          }),
        ]);
        expect(getLegendEntries(map)).to.deep.equal([]);
      });

      it("returns the gradient and labels of a continuous palette", () => {
        const palette = makePalette(
          { paletteType: "continuous", property: "depth" },
          [
            makeColor("", 0, "rgb(0, 0, 0)"),
            makeColor("", 100, "rgb(255, 255, 255)"),
          ],
        );
        const map = makeMap([
          makeLayer({ visible: true, label: "Depth", colorPalette: palette }),
        ]);
        const [entry] = getLegendEntries(map);
        expect(entry.type).to.equal("continuous");
        expect(entry.stops).to.deep.equal([
          { offset: 0, css: "rgb(0, 0, 0)" },
          { offset: 1, css: "rgb(255, 255, 255)" },
        ]);
        expect(entry.labels).to.have.lengthOf(3);
      });
    });
  });
});
