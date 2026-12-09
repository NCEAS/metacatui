"use strict";

define([
  "views/maps/ToolbarView",
  "views/maps/export/ExportPanelView",
  "views/maps/export/ExportOverlayView",
  "views/maps/export/MapExportController",
  "views/maps/export/canvas/MapExporter",
  "models/maps/Map",
], (
  ToolbarView,
  ExportPanelView,
  ExportOverlayView,
  MapExportController,
  MapExporter,
  Map,
) => {
  const { expect } = chai;

  const makeWidget = (width = 1000, height = 600) => {
    const el = document.createElement("div");
    const canvas = {
      clientWidth: width,
      clientHeight: height,
      getBoundingClientRect: () => ({
        left: 0,
        top: 0,
        right: width,
        bottom: height,
        width,
        height,
      }),
    };
    return {
      el,
      scene: {
        canvas,
        postRender: { addEventListener: () => () => {} },
        renderError: { addEventListener: () => () => {} },
        requestRender: sinon.spy(),
      },
      enterTopDownMode: sinon.spy(),
      exitTopDownMode: sinon.spy(),
      setCameraInputsEnabled: sinon.spy(),
      guardRenderLoop: () => () => {},
      getPixelRatio: () => 1,
      getRenderLimits: () => ({}),
      getExportViewInfo: () => ({ metersPerPixel: 10, northRotation: 0 }),
    };
  };

  const pressEscape = () => {
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
  };

  const tick = () =>
    new Promise((resolve) => {
      setTimeout(resolve, 0);
    });

  describe("Map export Test Suite", () => {
    let host;
    let toolbar;
    let model;

    beforeEach(() => {
      host = document.createElement("div");
      document.body.appendChild(host);
      model = new Map({ showExportMap: true, showDownloadPanel: true });
      toolbar = new ToolbarView({ model, el: host });
      toolbar.render();
    });

    afterEach(() => {
      toolbar.remove();
      host.remove();
    });

    describe("Map model", () => {
      it("does not show the export tool by default", () => {
        expect(new Map().get("showExportMap")).to.equal(false);
      });

      it("removes a hidden layer's selected features while feature interaction is disabled", () => {
        const layer = {};
        const kept = { get: () => ({}) };
        const hidden = { get: () => layer };
        const interactions = model.get("interactions");
        interactions.disableFeatureInteraction();
        sinon.stub(model, "getSelectedFeatures").returns({
          models: [hidden, kept],
        });
        const setFeatures = sinon.stub(interactions, "setFeatures");

        expect(model.clearSelectedFeaturesForLayer(layer)).to.be.true;

        expect(setFeatures.firstCall.args[0]).to.deep.equal([kept]);
        expect(setFeatures.firstCall.args[1]).to.equal("selectedFeatures");
      });
    });

    describe("ToolbarView", () => {
      it("has an export section, docked at the bottom", () => {
        const section = toolbar.getSectionByKey("export");
        expect(section).to.not.equal(undefined);
        expect(section.sectionView).to.be.instanceof(ExportPanelView);
        expect(section.contentEl.classList.contains("toolbar__content--dock-bottom"))
          .to.be.true;
      });

      it("has no export section when the tool is turned off", () => {
        const other = document.createElement("div");
        const off = new ToolbarView({ model: new Map(), el: other });
        off.render();
        expect(off.getSectionByKey("export")).to.equal(undefined);
        off.remove();
      });

      it("renders each link as a labelled button so it can be used with the keyboard", () => {
        toolbar.sectionElements.forEach(({ linkEl, key }) => {
          expect(linkEl.tagName, key).to.equal("BUTTON");
          expect(linkEl.getAttribute("aria-label"), key).to.not.equal("");
        });
      });

      it("shows the layers panel and the export panel when the link is clicked", () => {
        toolbar.getSectionByKey("export").linkEl.click();
        expect(toolbar.getSectionByKey("layers").isActive).to.be.true;
        expect(toolbar.getSectionByKey("export").isActive).to.be.true;
        expect(toolbar.getSectionByKey("export").pinned).to.be.true;
        expect(toolbar.isOpen).to.be.true;
      });

      it("triggers events when the export section is pinned and released", () => {
        const pinned = sinon.spy();
        const released = sinon.spy();
        toolbar.on("toolbar:sectionPinned", pinned);
        toolbar.on("toolbar:sectionReleased", released);
        toolbar.getSectionByKey("export").linkEl.click();
        expect(pinned.callCount).to.equal(1);
        expect(pinned.firstCall.args[0]).to.equal("export");
        toolbar.releaseSection("export");
        expect(released.callCount).to.equal(1);
        expect(released.firstCall.args[0]).to.equal("export");
        expect(toolbar.getSectionByKey("export").isActive).to.be.false;
      });

      it("closes the toolbar when the released section was the only one showing", () => {
        toolbar.getSectionByKey("export").linkEl.click();
        toolbar.handleLinkClick(toolbar.getSectionByKey("layers"));
        toolbar.releaseSection("export");
        expect(toolbar.isOpen).to.be.false;
      });

      it("keeps the toolbar open when releasing leaves another section showing", () => {
        toolbar.getSectionByKey("export").linkEl.click();
        toolbar.releaseSection("export");
        expect(toolbar.getSectionByKey("layers").isActive).to.be.true;
        expect(toolbar.isOpen).to.be.true;
      });

      it("disables the download link while a section is pinned", () => {
        const { linkEl } = toolbar.getSectionByKey("download");
        toolbar.pinSection("export");
        expect(linkEl.classList.contains("toolbar__link--disabled")).to.be.true;
        toolbar.releaseSection("export");
        expect(linkEl.classList.contains("toolbar__link--disabled")).to.be.false;
      });

      it("ignores clicks on the pinned and disabled links", () => {
        toolbar.getSectionByKey("export").linkEl.click();
        toolbar.getSectionByKey("download").linkEl.click();
        toolbar.getSectionByKey("export").linkEl.click();
        expect(toolbar.getSectionByKey("download").isActive).to.be.false;
        expect(toolbar.getSectionByKey("export").isActive).to.be.true;
      });

      it("cannot be closed while a section is pinned", () => {
        toolbar.open();
        toolbar.pinSection("export");
        toolbar.close();
        expect(toolbar.isOpen).to.be.true;
        expect(toolbar.getSectionByKey("export").isActive).to.be.true;
      });

      it("hides the layers panel when its link is clicked during export", () => {
        toolbar.getSectionByKey("export").linkEl.click();
        toolbar.getSectionByKey("layers").linkEl.click();
        expect(toolbar.getSectionByKey("layers").isActive).to.be.false;
        expect(toolbar.getSectionByKey("export").isActive).to.be.true;
      });
    });

    describe("ExportPanelView", () => {
      let panel;

      beforeEach(() => {
        panel = new ExportPanelView();
        panel.render();
      });

      it("triggers save and cancel", () => {
        const save = sinon.spy();
        const cancel = sinon.spy();
        panel.on("save", save);
        panel.on("cancel", cancel);
        panel.el.querySelector("[data-action='save']").click();
        expect(save.callCount).to.equal(1);
        panel.el.querySelectorAll("[data-action='cancel']").forEach((button) => {
          button.click();
        });
        expect(cancel.callCount).to.equal(2);
      });

      it("shows the image size", () => {
        panel.setOutputSize({ width: 2000, height: 1000 });
        expect(panel.getPart("details").textContent).to.contain("2,000");
        panel.setOutputSize(null);
        expect(panel.getPart("details").textContent).to.equal("");
      });

      it("shows and hides notices", () => {
        panel.setNotices(["One", "Two"]);
        const list = panel.getPart("notices");
        expect(list.hidden).to.be.false;
        expect(list.children).to.have.lengthOf(2);
        panel.setNotices([]);
        expect(list.hidden).to.be.true;
      });

      it("shows errors as text, not HTML", () => {
        panel.setStatus("<b>Failed</b>", { isError: true });
        const status = panel.getPart("status");
        expect(status.textContent).to.equal("<b>Failed</b>");
        expect(status.querySelector("b")).to.equal(null);
        expect(status.classList.contains("export-panel__status--error")).to.be
          .true;
      });

      it("enables and disables the Save button", () => {
        panel.setSaveEnabled(false);
        expect(panel.getSaveButton().disabled).to.be.true;
        panel.setSaveEnabled(true);
        expect(panel.getSaveButton().disabled).to.be.false;
      });
    });

    describe("MapExportController", () => {
      let widget;
      let rootEl;
      let exporter;
      let download;
      let controller;

      const makeController = (options = {}) => {
        controller = new MapExportController({
          model,
          toolbar,
          widget,
          rootEl,
          exporter,
          downloadBlob: download,
          ...options,
        });
        return controller;
      };

      beforeEach(() => {
        widget = makeWidget();
        rootEl = document.createElement("div");
        document.body.appendChild(rootEl);
        document.body.appendChild(widget.el);
        exporter = {
          exportMap: sinon
            .stub()
            .resolves({ blob: new Blob(["png"]), settled: true }),
        };
        download = sinon.spy();
        // The test page has no toolbar CSS, so the sidebar would otherwise span
        // most of the page and leave a frame below the minimum export size.
        toolbar.contentContainer.style.width = "200px";
        makeController();
      });

      afterEach(() => {
        controller.onClose();
        rootEl.remove();
        widget.el.remove();
      });

      it("is idle until the export section is pinned", () => {
        expect(controller.isActive()).to.be.false;
        expect(widget.enterTopDownMode.callCount).to.equal(0);
      });

      it("enters export mode when the section is pinned", () => {
        toolbar.pinSection("export");
        expect(controller.state).to.equal("active");
        expect(rootEl.classList.contains("map-view--export-mode")).to.be.true;
        expect(widget.enterTopDownMode.callCount).to.equal(1);
        expect(widget.el.querySelector(".map-export-overlay")).to.not.equal(
          null,
        );
        expect(controller.getFrame().width).to.be.above(0);
      });

      it("disables feature interaction only while in export mode", () => {
        const interactions = model.get("interactions");
        toolbar.pinSection("export");
        expect(interactions.get("featureInteractionDisabled")).to.be.true;
        pressEscape();
        expect(interactions.get("featureInteractionDisabled")).to.be.false;
      });

      it("leaves export mode on Escape", () => {
        toolbar.pinSection("export");
        pressEscape();
        expect(controller.state).to.equal("idle");
        expect(rootEl.classList.contains("map-view--export-mode")).to.be.false;
        expect(widget.exitTopDownMode.callCount).to.equal(1);
        expect(widget.el.querySelector(".map-export-overlay")).to.equal(null);
        expect(toolbar.getSectionByKey("export").pinned).to.be.false;
      });

      it("leaves export mode when the panel's Cancel button is clicked", () => {
        toolbar.pinSection("export");
        toolbar
          .getSectionByKey("export")
          .sectionView.el.querySelector("[data-action='cancel']")
          .click();
        expect(controller.state).to.equal("idle");
        expect(toolbar.getSectionByKey("export").pinned).to.be.false;
      });

      it("stops responding to Escape after it has exited", () => {
        toolbar.pinSection("export");
        pressEscape();
        toolbar.pinSection("export");
        expect(controller.state).to.equal("active");
        pressEscape();
        expect(widget.exitTopDownMode.callCount).to.equal(2);
      });

      it("does not save when the frame is too small", async () => {
        widget = makeWidget(300, 200);
        controller.onClose();
        makeController();
        toolbar.pinSection("export");
        const panel = toolbar.getSectionByKey("export").sectionView;
        expect(panel.getSaveButton().disabled).to.be.true;
        await controller.save();
        expect(exporter.exportMap.callCount).to.equal(0);
        expect(controller.state).to.equal("active");
      });

      it("downloads the image and leaves export mode after a successful save", async () => {
        toolbar.pinSection("export");
        await controller.save();
        expect(exporter.exportMap.callCount).to.equal(1);
        const args = exporter.exportMap.firstCall.args[0];
        expect(args.widget).to.equal(widget);
        expect(args.frame.width).to.be.above(0);
        expect(args.entries).to.be.an("array");
        expect(args.citations).to.be.an("array");
        expect(download.callCount).to.equal(1);
        expect(download.firstCall.args[0]).to.be.instanceof(Blob);
        expect(download.firstCall.args[1]).to.match(/^map-export-.*\.png$/);
        expect(controller.state).to.equal("idle");
        expect(toolbar.getSectionByKey("export").pinned).to.be.false;
      });

      it("locks the map and the toolbar while the image is created", async () => {
        let finish;
        exporter.exportMap.returns(
          new Promise((resolve) => {
            finish = resolve;
          }),
        );
        toolbar.pinSection("export");
        const saving = controller.save();
        expect(controller.state).to.equal("capturing");
        expect(widget.setCameraInputsEnabled.calledWith(false)).to.be.true;
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.true;
        expect(
          toolbar.getSectionByKey("layers").contentEl.hasAttribute("inert"),
        ).to.be.true;
        expect(
          toolbar.getSectionByKey("export").contentEl.hasAttribute("inert"),
        ).to.be.false;
        expect(
          widget.el.querySelector(".map-export-overlay__mask").hidden,
        ).to.be.false;

        finish({ blob: new Blob(["png"]), settled: true });
        await saving;
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.false;
      });

      it("cancels only the capture when Cancel is clicked during the capture", async () => {
        exporter.exportMap.callsFake(
          ({ signal }) =>
            new Promise((resolve, reject) => {
              signal.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
            }),
        );
        toolbar.pinSection("export");
        const saving = controller.save();
        toolbar
          .getSectionByKey("export")
          .sectionView.el.querySelector("[data-action='cancel']")
          .click();
        await saving;
        expect(controller.state).to.equal("active");
        expect(download.callCount).to.equal(0);
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.false;
        expect(
          widget.el.querySelector(".map-export-overlay__mask").hidden,
        ).to.be.true;
        expect(widget.setCameraInputsEnabled.calledWith(true)).to.be.true;
      });

      it("cancels the capture with the mask's Cancel button, then Escape leaves export mode", async () => {
        exporter.exportMap.callsFake(
          ({ signal }) =>
            new Promise((resolve, reject) => {
              signal.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
            }),
        );
        toolbar.pinSection("export");
        const saving = controller.save();
        widget.el
          .querySelector(".map-export-overlay__mask [data-action='cancel']")
          .click();
        await saving;
        expect(controller.state).to.equal("active");
        pressEscape();
        expect(controller.state).to.equal("idle");
      });

      it("returns focus to Cancel when Save stays disabled after a cancellation", async () => {
        exporter.exportMap.callsFake(
          ({ signal }) =>
            new Promise((resolve, reject) => {
              signal.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
            }),
        );
        toolbar.pinSection("export");
        const panel = toolbar.getSectionByKey("export").sectionView;
        document.body.appendChild(panel.el);
        panel.getSaveButton().focus();
        const saving = controller.save();
        sinon.stub(controller, "updatePanel").callsFake(() => {
          panel.setSaveEnabled(false);
        });
        controller.cancel();
        await saving;
        expect(document.activeElement).to.equal(panel.getCancelButton());
      });

      it("shows a canceled message when the export resolves after being canceled", async () => {
        let finish;
        exporter.exportMap.returns(
          new Promise((resolve) => {
            finish = resolve;
          }),
        );
        toolbar.pinSection("export");
        const saving = controller.save();
        controller.cancel();
        finish({ blob: new Blob(["png"]), settled: true });
        await saving;
        const status = toolbar
          .getSectionByKey("export")
          .sectionView.getPart("status");
        expect(status.textContent).to.equal("Export canceled.");
        expect(download.callCount).to.equal(0);
      });

      it("cancels the capture when the frame changes during it", async () => {
        exporter.exportMap.callsFake(
          ({ signal }) =>
            new Promise((resolve, reject) => {
              signal.addEventListener("abort", () => {
                reject(new DOMException("Aborted", "AbortError"));
              });
            }),
        );
        toolbar.pinSection("export");
        const saving = controller.save();
        widget.scene.canvas.getBoundingClientRect = () => ({
          left: 0,
          top: 0,
          right: 800,
          bottom: 500,
          width: 800,
          height: 500,
        });
        controller.updateFrame();
        await saving;
        expect(controller.state).to.equal("active");
        expect(download.callCount).to.equal(0);
        const status = toolbar
          .getSectionByKey("export")
          .sectionView.getPart("status");
        expect(status.textContent).to.contain("resized");
        expect(controller.frame.width).to.be.below(800);
      });

      it("does not download when the map is resized just before the export finishes", async () => {
        toolbar.pinSection("export");
        // Resize without calling updateFrame, as if the debounced handler had not run yet.
        exporter.exportMap.callsFake(async () => {
          widget.scene.canvas.getBoundingClientRect = () => ({
            left: 0,
            top: 0,
            right: 800,
            bottom: 500,
            width: 800,
            height: 500,
          });
          return { blob: new Blob(["png"]), settled: true };
        });
        await controller.save();
        expect(download.callCount).to.equal(0);
        expect(controller.state).to.equal("active");
        const status = toolbar
          .getSectionByKey("export")
          .sectionView.getPart("status");
        expect(status.textContent).to.contain("resized");
      });

      it("stays in export mode and shows a message when the export fails", async () => {
        const consoleError = sinon.stub(console, "error");
        try {
          exporter.exportMap.rejects(new Error("boom"));
          toolbar.pinSection("export");
          await controller.save();
          await tick();
          expect(controller.state).to.equal("active");
          expect(download.callCount).to.equal(0);
          const status = toolbar
            .getSectionByKey("export")
            .sectionView.getPart("status");
          expect(status.textContent).to.not.equal("");
          expect(status.classList.contains("export-panel__status--error")).to.be
            .true;
        } finally {
          consoleError.restore();
        }
      });

      it("describes whether it is waiting for the preview or loading the higher resolution data", async () => {
        const seen = [];
        let finish;
        exporter.exportMap.callsFake(({ onStatus }) => {
          onStatus("loadingPreview");
          seen.push(
            widget.el.querySelector(".map-export-overlay__mask").textContent,
          );
          onStatus("loadingDetail");
          seen.push(
            widget.el.querySelector(".map-export-overlay__mask").textContent,
          );
          return new Promise((resolve) => {
            finish = resolve;
          });
        });
        toolbar.pinSection("export");
        const saving = controller.save();
        finish({ blob: new Blob(["png"]), settled: true });
        await saving;
        expect(seen[0]).to.contain("Waiting for preview tiles");
        expect(seen[1]).to.contain("Loading higher resolution data");
      });

      it("warns that layers are missing, and stays in export mode, when a layer failed to load", async () => {
        exporter.exportMap.resolves({
          blob: new Blob(["png"]),
          settled: false,
          failedLayers: 1,
        });
        toolbar.pinSection("export");
        await controller.save();
        expect(controller.state).to.equal("active");
        const status = toolbar
          .getSectionByKey("export")
          .sectionView.getPart("status");
        expect(status.textContent).to.contain("could not be loaded");
        expect(status.classList.contains("export-panel__status--error")).to.be
          .true;
      });

      it("downloads the image but warns and stays in export mode when the map had not finished loading", async () => {
        exporter.exportMap.resolves({ blob: new Blob(["png"]), settled: false });
        toolbar.pinSection("export");
        await controller.save();
        expect(download.callCount).to.equal(1);
        expect(controller.state).to.equal("active");
        const panel = toolbar.getSectionByKey("export").sectionView;
        const status = panel.getPart("status");
        expect(status.textContent).to.contain("still loading");
        expect(status.classList.contains("export-panel__status--error")).to.be
          .true;
        expect(panel.getSaveButton().disabled).to.be.false;
      });
    });

    describe("ExportOverlayView", () => {
      it("positions the frame outline and the preview", () => {
        const widget = makeWidget();
        const overlay = new ExportOverlayView({ model, widget });
        overlay.render();
        overlay.setFrame({ left: 20, top: 12, width: 500, height: 300 });
        const outline = overlay.el.querySelector(".map-export-overlay__frame");
        expect(outline.style.left).to.equal("20px");
        expect(outline.style.width).to.equal("500px");
        expect(overlay.canvas.style.height).to.equal("300px");
        overlay.onClose();
      });

      it("shows and hides the mask", () => {
        const overlay = new ExportOverlayView({ model, widget: makeWidget() });
        overlay.render();
        expect(overlay.maskEl.hidden).to.be.true;
        overlay.showMask("Working");
        expect(overlay.maskEl.hidden).to.be.false;
        expect(overlay.maskEl.textContent).to.contain("Working");
        overlay.hideMask();
        expect(overlay.maskEl.hidden).to.be.true;
        overlay.onClose();
      });

      it("returns focus to where it was before the mask", () => {
        const widget = makeWidget();
        document.body.appendChild(widget.el);
        const opener = document.createElement("button");
        widget.el.appendChild(opener);
        const overlay = new ExportOverlayView({ model, widget });
        overlay.render();
        widget.el.appendChild(overlay.el);
        opener.focus();
        overlay.showMask("Working");
        expect(document.activeElement).to.not.equal(opener);
        overlay.hideMask();
        expect(document.activeElement).to.equal(opener);
        overlay.onClose();
        widget.el.remove();
      });

      it("returns focus to a disabled element, or else to the fallback", () => {
        const widget = makeWidget();
        document.body.appendChild(widget.el);
        const opener = document.createElement("button");
        const fallback = document.createElement("button");
        widget.el.append(opener, fallback);
        const overlay = new ExportOverlayView({ model, widget });
        overlay.render();
        widget.el.appendChild(overlay.el);
        opener.focus();
        overlay.showMask("Working", { returnFocusTo: opener });
        opener.disabled = true;
        overlay.hideMask({ restoreFocus: false });
        overlay.restoreFocus(fallback);
        expect(document.activeElement).to.equal(fallback);
        overlay.onClose();
        widget.el.remove();
      });

      it("reports a missing scale bar", () => {
        const widget = makeWidget();
        widget.getExportViewInfo = () => ({
          metersPerPixel: null,
          northRotation: 0,
        });
        const overlay = new ExportOverlayView({ model, widget });
        overlay.render();
        const summary = sinon.spy();
        overlay.on("summary", summary);
        overlay.setFrame({ left: 0, top: 0, width: 500, height: 300 });
        expect(overlay.summary.scaleBarShown).to.be.false;
        expect(summary.callCount).to.be.above(0);
        overlay.onClose();
      });
    });

    describe("MapExporter", () => {
      it("reads the legend and citations again after the map has loaded", async () => {
        const widget = makeWidget();
        const order = [];
        widget.whenSceneSettled = async () => {
          order.push("settled");
          return { settled: true };
        };
        widget.setResolutionScale = sinon.spy();
        widget.renderTo = (draw) => {
          const source = document.createElement("canvas");
          source.width = 2000;
          source.height = 1200;
          draw(source);
        };
        const getContent = () => {
          order.push("content");
          return { entries: [], citations: ["A source"] };
        };

        const result = await MapExporter.exportMap({
          widget,
          frame: { left: 0, top: 0, width: 500, height: 300 },
          entries: [],
          citations: [],
          logo: null,
          getContent,
        });

        expect(order).to.deep.equal(["settled", "content", "settled", "content"]);
        expect(result.blob).to.be.instanceof(Blob);
        expect(result.height).to.be.above(result.width * 0.6);
      });

      it("restores the render loop settings after a failed attempt", async () => {
        const widget = makeWidget();
        const restore = sinon.spy();
        widget.guardRenderLoop = sinon.stub().returns(restore);
        widget.whenSceneSettled = async () => {
          throw new Error("render failed");
        };
        widget.setResolutionScale = sinon.spy();

        let error = null;
        try {
          await MapExporter.exportMap({
            widget,
            frame: { left: 0, top: 0, width: 500, height: 300 },
            entries: [],
            citations: [],
            logo: null,
          });
        } catch (e) {
          error = e;
        }

        expect(error.message).to.equal("render failed");
        expect(widget.guardRenderLoop.callCount).to.equal(restore.callCount);
        expect(restore.callCount).to.be.above(0);
      });

      it("rejects promptly when aborted while the PNG is being encoded", async () => {
        const widget = makeWidget();
        widget.whenSceneSettled = async () => ({ settled: true });
        widget.setResolutionScale = sinon.spy();
        widget.renderTo = (draw) => {
          const source = document.createElement("canvas");
          source.width = 2000;
          source.height = 1200;
          draw(source);
        };
        let encoded;
        const toBlob = sinon
          .stub(HTMLCanvasElement.prototype, "toBlob")
          .callsFake((callback) => {
            encoded = callback;
          });
        try {
          const controller = new AbortController();
          const exporting = MapExporter.exportMap({
            widget,
            frame: { left: 0, top: 0, width: 500, height: 300 },
            entries: [],
            citations: [],
            logo: null,
            signal: controller.signal,
          });
          while (!encoded) {
            // eslint-disable-next-line no-await-in-loop
            await tick();
          }
          controller.abort();
          let error = null;
          try {
            await exporting;
          } catch (e) {
            error = e;
          }
          expect(error?.name).to.equal("AbortError");
          encoded(new Blob(["png"]));
        } finally {
          toBlob.restore();
        }
      });
    });
  });
});
