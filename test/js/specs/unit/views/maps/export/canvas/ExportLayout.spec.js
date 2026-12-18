"use strict";

define([
  "views/maps/export/canvas/layout/ExportLayout",
  "views/maps/export/canvas/layout/FrameLayout",
  "views/maps/export/canvas/layout/LegendLayout",
  "views/maps/export/canvas/layout/PlacementLayout",
], (ExportLayout, FrameLayout, LegendLayout, PlacementLayout) => {
  const { expect } = chai;

  // Every character is half as wide as the font size is tall.
  const measure = (text, fontPx = 10) => text.length * fontPx * 0.5;

  const makeEntry = (i, categories = 3) => ({
    name: `Layer number ${i}`,
    type: "categorical",
    categories: Array.from({ length: categories }, (_, c) => ({
      label: `Category ${c}`,
      css: "rgb(10, 20, 30)",
    })),
  });

  describe("ExportLayout Test Suite", () => {
    describe("computeFrameRect", () => {
      it("starts to the right of the sidebar", () => {
        const frame = FrameLayout.computeFrameRect(
          { left: 50, right: 450 },
          { left: 50, top: 0, width: 1000, height: 600 },
          10,
        );
        expect(frame).to.deep.equal({
          left: 410,
          top: 10,
          width: 580,
          height: 580,
        });
      });

      it("uses the whole container when there is no sidebar", () => {
        const frame = FrameLayout.computeFrameRect(
          null,
          { left: 0, top: 0, width: 800, height: 400 },
          10,
        );
        expect(frame).to.deep.equal({
          left: 10,
          top: 10,
          width: 780,
          height: 380,
        });
      });

      it("never returns a negative size", () => {
        const frame = FrameLayout.computeFrameRect(
          { left: 0, right: 900 },
          { left: 0, top: 0, width: 800, height: 5 },
          10,
        );
        expect(frame.width).to.equal(0);
        expect(frame.height).to.equal(0);
      });
    });

    describe("computeResolutionScale", () => {
      const base = {
        desired: 2,
        baseRatio: 1,
        container: { width: 1000, height: 500 },
        frame: { width: 600, height: 400 },
      };

      it("uses the desired factor when nothing limits it", () => {
        const result = FrameLayout.computeResolutionScale(base);
        expect(result.scale).to.equal(2);
        expect(result.reduced).to.equal(false);
        expect(result.outputWidth).to.equal(1200);
        expect(result.outputHeight).to.equal(800);
      });

      it("includes the bands below the frame in the output height", () => {
        const result = FrameLayout.computeResolutionScale({
          ...base,
          extraHeight: 100,
        });
        expect(result.outputHeight).to.equal(1000);
      });

      it("is limited by the GPU's maximum viewport", () => {
        const result = FrameLayout.computeResolutionScale({
          ...base,
          limits: { maxViewportWidth: 1500, maxViewportHeight: 1500 },
        });
        expect(result.scale).to.equal(1.5);
        expect(result.reduced).to.equal(true);
      });

      it("is limited by the maximum number of pixels", () => {
        const result = FrameLayout.computeResolutionScale({
          ...base,
          maxPixels: 1e6,
        });
        expect(result.scale).to.be.below(2);
        expect(result.outputWidth * result.outputHeight).to.be.at.most(1e6);
        expect(result.reduced).to.equal(true);
      });
    });

    describe("computeCrop", () => {
      it("maps the frame to the enlarged canvas", () => {
        const crop = FrameLayout.computeCrop({
          frame: { left: 100, top: 10, width: 500, height: 300 },
          container: { width: 800, height: 400 },
          canvas: { width: 1600, height: 800 },
        });
        expect(crop).to.deep.equal({ sx: 200, sy: 20, sw: 1000, sh: 600 });
      });

      it("stays inside the canvas", () => {
        const crop = FrameLayout.computeCrop({
          frame: { left: 100, top: 10, width: 800, height: 500 },
          container: { width: 800, height: 400 },
          canvas: { width: 800, height: 400 },
        });
        expect(crop.sx + crop.sw).to.be.at.most(800);
        expect(crop.sy + crop.sh).to.be.at.most(400);
      });
    });

    describe("compute", () => {
      const frame = { width: 800, height: 500 };

      it("puts the legend in the lower left of the frame", () => {
        const layout = ExportLayout.compute({
          frame,
          entries: [makeEntry(1)],
          citations: [],
          measure,
          attribution: "Attribution",
        });
        expect(layout.legend).to.not.equal(null);
        expect(layout.legend.x).to.be.at.least(0);
        expect(layout.legend.y + layout.legend.layout.height).to.be.below(
          frame.height,
        );
        expect(layout.overflowCount).to.equal(0);
        expect(layout.overflowBand).to.equal(null);
        expect(layout.citationsBand).to.not.equal(null);
        expect(layout.citationsBand.layout.title).to.equal(null);
        expect(layout.extraHeight).to.equal(layout.citationsBand.height);
      });

      it("has no legend when there are no entries", () => {
        const layout = ExportLayout.compute({
          frame,
          entries: [],
          citations: [],
          measure,
        });
        expect(layout.legend).to.equal(null);
      });

      it("moves layers that do not fit to a band below the frame", () => {
        const entries = Array.from({ length: 30 }, (_, i) => makeEntry(i, 6));
        const layout = ExportLayout.compute({
          frame: { width: 600, height: 250 },
          entries,
          citations: [],
          measure,
          attribution: "Attribution",
        });
        expect(layout.overflowCount).to.be.above(0);
        expect(layout.overflowBand).to.not.equal(null);
        expect(layout.extraHeight).to.equal(
          layout.overflowBand.height + layout.citationsBand.height,
        );
        expect(layout.legend.layout.height).to.be.at.most(250);
      });

      it("adds the citations below everything else", () => {
        const layout = ExportLayout.compute({
          frame,
          entries: [makeEntry(1)],
          citations: ["Layer A: Source A", "Layer B: Source B"],
          measure,
          attribution: "This map was generated in Test Repository",
        });
        expect(layout.citationsBand).to.not.equal(null);
        expect(layout.citationsBand.y).to.equal(frame.height);
        expect(layout.citationsBand.layout.title).to.equal("DATA CITATIONS");
        const { layout: c } = layout.citationsBand;
        expect(c.attributionLines.length).to.be.above(0);
        expect(c.attributionY).to.be.at.least(
          c.linesY + c.lines.length * c.lineHeight,
        );
        expect(layout.extraHeight).to.equal(layout.citationsBand.height);
      });

      it("reserves room for the logo at the bottom right", () => {
        const logo = { naturalWidth: 200, naturalHeight: 100 };
        const layout = ExportLayout.compute({
          frame,
          entries: [],
          citations: [],
          measure,
          logo,
        });
        const { layout: c } = layout.citationsBand;
        expect(c.logo.image).to.equal(logo);
        expect(c.logo.width).to.equal(c.logo.height * 2);
        expect(layout.citationsBand.height).to.be.at.least(
          c.logo.height + 2 * c.padding,
        );
      });

      it("scales a wide logo down to leave room for the citations", () => {
        const narrow = { width: 320, height: 320 };
        const logo = { naturalWidth: 800, naturalHeight: 100 };
        const layout = ExportLayout.compute({
          frame: narrow,
          entries: [],
          citations: ["Layer A: Source A", "Layer B: Source B"],
          measure,
          logo,
          attribution: "This map was generated in Test Repository",
        });
        const { layout: c } = layout.citationsBand;
        const innerWidth = narrow.width - 2 * c.padding;
        expect(c.logo.width).to.be.at.most((innerWidth - c.padding) / 2);
        expect(c.logo.width / c.logo.height).to.be.closeTo(8, 1e-9);
        // The painter draws the logo at the right, so it must not reach past
        // the left padding or into the text column.
        const logoLeft = narrow.width - c.padding - c.logo.width;
        expect(logoLeft).to.be.at.least(c.padding);
        c.lines.concat(c.attributionLines).forEach((line) => {
          expect(c.padding + measure(line, c.fontPx)).to.be.at.most(
            logoLeft - c.padding,
          );
        });
      });

      it("lets a logo on its own use the band's full width", () => {
        const narrow = { width: 320, height: 320 };
        const logo = { naturalWidth: 1000, naturalHeight: 100 };
        const layout = ExportLayout.compute({
          frame: narrow,
          entries: [],
          citations: [],
          measure,
          logo,
        });
        const { layout: c } = layout.citationsBand;
        expect(c.logo.width).to.equal(narrow.width - 2 * c.padding);
        expect(c.logo.height).to.be.closeTo(c.logo.width / 10, 1e-9);
      });
    });

    describe("layoutLegend", () => {
      it("shortens continuous labels so they stay inside the legend", () => {
        const entry = {
          name: "Depth",
          type: "continuous",
          stops: [
            { offset: 0, css: "rgb(0, 0, 0)" },
            { offset: 1, css: "rgb(255, 255, 255)" },
          ],
          labels: ["1234567890123456789012345678901234567890", "5", "0"],
        };
        const layout = LegendLayout.layoutLegend({
          entries: [entry],
          maxWidth: 160,
          measure,
        });
        expect(layout.overflow).to.have.lengthOf(0);
        const { block } = layout.columns[0].items[0];
        const inner = layout.width - 2 * layout.padding;
        block.gradient.labels.forEach((label) => {
          expect(
            block.gradient.labelX + measure(label, layout.fontPx),
          ).to.be.at.most(inner);
        });
        expect(block.gradient.labels[0]).to.match(/\u2026$/);
      });
    });

    describe("placeControls", () => {
      const frame = { width: 800, height: 500 };
      const choice = { meters: 1000, widthPx: 100, label: "1 km" };
      const bottom = frame.height - 16;

      it("lays the bar, units and north arrow out in a row", () => {
        const { scaleBar, northArrow } = PlacementLayout.placeControls({
          frame,
          choice,
          measure,
        });
        expect(scaleBar.arrangement).to.equal("row");
        expect(scaleBar.label).to.equal("1 km");
        expect(scaleBar.labelX).to.be.above(scaleBar.barRight);
        expect(northArrow.cx - northArrow.diameter / 2).to.be.above(
          scaleBar.labelX,
        );
        expect(scaleBar.bottom).to.equal(bottom);
        expect(northArrow.cy + northArrow.diameter / 2).to.equal(bottom);
        expect(northArrow.cx + northArrow.diameter / 2).to.equal(
          frame.width - 16,
        );
      });

      it("moves the units above the bar when the row does not fit", () => {
        // The row needs 188px and the group with the units above, 156px.
        const { scaleBar, northArrow } = PlacementLayout.placeControls({
          frame,
          choice,
          measure,
          legendRight: frame.width - 16 - 16 - 170,
        });
        expect(scaleBar.arrangement).to.equal("labelAbove");
        expect(scaleBar.labelAbove).to.equal(true);
        expect(northArrow.cx - northArrow.diameter / 2).to.be.above(
          scaleBar.barRight,
        );
        expect(northArrow.cy + northArrow.diameter / 2).to.equal(bottom);
      });

      it("moves the north arrow above the scale bar when still too tight", () => {
        const { scaleBar, northArrow } = PlacementLayout.placeControls({
          frame,
          choice,
          measure,
          legendRight: frame.width - 16 - 16 - 120,
        });
        expect(scaleBar.arrangement).to.equal("stacked");
        expect(northArrow.cy + northArrow.diameter / 2).to.be.below(scaleBar.y);
        expect(northArrow.cx + northArrow.diameter / 2).to.equal(
          frame.width - 16,
        );
      });

      it("returns no scale bar when the scale is unknown", () => {
        const { scaleBar } = PlacementLayout.placeControls({
          frame,
          choice: null,
          measure,
        });
        expect(scaleBar).to.be.null;
      });

      it("places the north arrow even without a scale bar", () => {
        const { northArrow } = PlacementLayout.placeControls({
          frame,
          choice: null,
          measure,
        });
        expect(northArrow).to.be.an("object");
      });
    });

    describe("placeForView", () => {
      const frame = { width: 800, height: 500, left: 10, top: 10 };
      const layout = { legend: null };

      it("chooses a scale bar from the view", () => {
        const { scaleBar } = PlacementLayout.placeForView({
          frame,
          layout,
          metersPerPixel: 10,
          measure,
        });
        expect(scaleBar.label).to.be.a("string");
      });

      it("leaves the scale bar out when the scale is unknown", () => {
        const { scaleBar, northArrow } = PlacementLayout.placeForView({
          frame,
          layout,
          metersPerPixel: null,
          measure,
        });
        expect(scaleBar).to.be.null;
        expect(northArrow).to.be.an("object");
      });

      it("keeps clear of the legend", () => {
        const legendLayout = { width: frame.width - 16 - 16 - 120 };
        const { scaleBar } = PlacementLayout.placeForView({
          frame,
          layout: { legend: { x: 0, layout: legendLayout } },
          metersPerPixel: 10,
          measure,
        });
        expect(scaleBar.x).to.be.at.least(legendLayout.width + 16);
      });
    });
  });
});
