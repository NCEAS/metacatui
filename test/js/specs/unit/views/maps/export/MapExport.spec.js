"use strict";

define([
  "views/maps/ToolbarView",
  "views/maps/export/ExportPanelView",
  "views/maps/export/ExportOverlayView",
  "views/maps/export/MapExportController",
  "views/maps/export/canvas/MapExporter",
  "models/maps/Map",
  "/test/js/specs/unit/views/maps/export/surface/FakeExportSurface.js",
  "backbone",
], (
  ToolbarView,
  ExportPanelView,
  ExportOverlayView,
  MapExportController,
  MapExporter,
  Map,
  makeFakeExportSurface,
  Backbone,
) => {
  const { expect } = chai;

  const makeSurface = (width, height) =>
    makeFakeExportSurface({ width, height });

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
        expect(
          section.contentEl.classList.contains("toolbar__content--dock-bottom"),
        ).to.be.true;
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
        expect(linkEl.classList.contains("toolbar__link--disabled")).to.be
          .false;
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

      it("triggers save and close", () => {
        const save = sinon.spy();
        const close = sinon.spy();
        panel.on("save", save);
        panel.on("close", close);
        panel.getSaveButton().click();
        expect(save.callCount).to.equal(1);
        panel.getCloseButton().click();
        expect(close.callCount).to.equal(1);
      });

      it("has no Cancel button, and a close button labeled Close export", () => {
        const buttons = [...panel.el.querySelectorAll("button")];
        expect(buttons).to.have.lengthOf(2);
        expect(buttons.map((b) => b.textContent.trim())).to.not.include(
          "Cancel",
        );
        const close = panel.getCloseButton();
        expect(close.getAttribute("aria-label")).to.equal("Close export");
        expect(close.title).to.equal("Close export");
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

      it("shows and hides the link to download the image again", () => {
        const row = panel.getPart("download");
        expect(row.hidden).to.be.true;
        expect(row.getAttribute("aria-live")).to.equal("polite");
        panel.setDownload({ url: "blob:example", fileName: "map.png" });
        expect(row.hidden).to.be.false;
        expect(row.textContent).to.contain("get the file?");
        const link = panel.getPart("download-link");
        expect(link.textContent).to.equal("Download it again");
        expect(link.getAttribute("href")).to.equal("blob:example");
        expect(link.download).to.equal("map.png");
        panel.setDownload(null);
        expect(row.hidden).to.be.true;
        expect(panel.getPart("download-link")).to.equal(null);
      });

      it("enables and disables the Save button", () => {
        panel.setSaveEnabled(false);
        expect(panel.getSaveButton().disabled).to.be.true;
        panel.setSaveEnabled(true);
        expect(panel.getSaveButton().disabled).to.be.false;
      });
    });

    describe("MapExportController", () => {
      let surface;
      let rootEl;
      let exporter;
      let download;
      let controller;

      const makeController = (options = {}) => {
        controller = new MapExportController({
          model,
          toolbar,
          surface,
          rootEl,
          exporter,
          downloadUrl: download,
          ...options,
        });
        return controller;
      };

      beforeEach(() => {
        surface = makeSurface();
        rootEl = document.createElement("div");
        document.body.appendChild(rootEl);
        document.body.appendChild(surface.el);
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
        surface.el.remove();
      });

      it("builds the attribution from the repository and portal, and gives it to the overlay", () => {
        controller.onClose();
        const portalModel = new Backbone.Model({
          name: "Example Portal",
          label: "example",
        });
        makeController({
          portalModel,
          repository: {
            name: "Example Repository",
            url: "https://example.org/catalog",
            portalTerm: "projects",
          },
        });
        const expected =
          "This map was generated in the Example Repository's Example Portal: https://example.org/catalog/projects/example";
        expect(controller.getAttribution()).to.equal(expected);

        toolbar.pinSection("export");
        expect(controller.overlay.getContent().attribution).to.equal(expected);
      });

      it("has no attribution without a repository name", () => {
        expect(controller.getAttribution()).to.equal("");
      });

      it("is idle until the export section is pinned", () => {
        expect(controller.isActive()).to.be.false;
        expect(surface.enterTopDown.callCount).to.equal(0);
      });

      it("enters export mode when the section is pinned", () => {
        toolbar.pinSection("export");
        expect(controller.state).to.equal("active");
        expect(rootEl.classList.contains("map-view--export-mode")).to.be.true;
        expect(surface.enterTopDown.callCount).to.equal(1);
        expect(surface.el.querySelector(".map-export-overlay")).to.not.equal(
          null,
        );
        expect(controller.getFrame().width).to.be.above(0);
      });

      it("rotates the heading with a drag only while in export mode", () => {
        const drag = (button, ctrlKey = false) => {
          const init = { pointerId: 1, button, ctrlKey, bubbles: true };
          surface.inputEl.dispatchEvent(
            new PointerEvent("pointerdown", { ...init, clientX: 100 }),
          );
          surface.inputEl.dispatchEvent(
            new PointerEvent("pointermove", { ...init, clientX: 120 }),
          );
          surface.inputEl.dispatchEvent(new PointerEvent("pointerup", init));
        };
        drag(2);
        expect(surface.rotateHeadingBy.callCount).to.equal(0);

        toolbar.pinSection("export");
        drag(2);
        drag(0, true);
        drag(0);
        expect(surface.rotateHeadingBy.callCount).to.equal(2);
        // Dragging right turns the map clockwise.
        expect(surface.rotateHeadingBy.firstCall.args[0]).to.be.below(0);

        pressEscape();
        drag(2);
        expect(surface.rotateHeadingBy.callCount).to.equal(2);
      });

      it("skips the top-down lock and rotation when the map has neither", () => {
        surface.capabilities = { topDown: false, heading: false };
        toolbar.pinSection("export");
        expect(controller.state).to.equal("active");
        expect(surface.enterTopDown.callCount).to.equal(0);
        surface.inputEl.dispatchEvent(
          new PointerEvent("pointerdown", { pointerId: 1, button: 2 }),
        );
        surface.inputEl.dispatchEvent(
          new PointerEvent("pointermove", { pointerId: 1, clientX: 50 }),
        );
        expect(surface.rotateHeadingBy.callCount).to.equal(0);
        pressEscape();
        expect(surface.exitTopDown.callCount).to.equal(0);
      });

      it("refuses a surface that is missing part of the interface", () => {
        const incomplete = makeSurface();
        delete incomplete.captureFrame;
        expect(() => makeController({ surface: incomplete })).to.throw(
          "captureFrame",
        );
      });

      it("disables feature interaction only while in export mode", () => {
        const interactions = model.get("interactions");
        toolbar.pinSection("export");
        expect(interactions.get("featureInteractionDisabled")).to.be.true;
        pressEscape();
        expect(interactions.get("featureInteractionDisabled")).to.be.false;
      });

      it("disables layer details only while in export mode", () => {
        const interactions = model.get("interactions");
        toolbar.pinSection("export");
        expect(interactions.get("layerDetailsDisabled")).to.be.true;
        pressEscape();
        expect(interactions.get("layerDetailsDisabled")).to.be.false;
      });

      it("leaves export mode on Escape", () => {
        toolbar.pinSection("export");
        pressEscape();
        expect(controller.state).to.equal("idle");
        expect(rootEl.classList.contains("map-view--export-mode")).to.be.false;
        expect(surface.exitTopDown.callCount).to.equal(1);
        expect(surface.el.querySelector(".map-export-overlay")).to.equal(null);
        expect(toolbar.getSectionByKey("export").pinned).to.be.false;
      });

      it("leaves export mode when the panel's close button is clicked", () => {
        toolbar.pinSection("export");
        toolbar.getSectionByKey("export").sectionView.getCloseButton().click();
        expect(controller.state).to.equal("idle");
        expect(toolbar.getSectionByKey("export").pinned).to.be.false;
      });

      it("stops responding to Escape after it has exited", () => {
        toolbar.pinSection("export");
        pressEscape();
        toolbar.pinSection("export");
        expect(controller.state).to.equal("active");
        pressEscape();
        expect(surface.exitTopDown.callCount).to.equal(2);
      });

      describe("Escape meant for another control", () => {
        let other;

        const pressEscapeOn = (el) => {
          el.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            }),
          );
        };

        afterEach(() => {
          other?.remove();
          other = null;
        });

        it("is ignored in a text field, such as a search box", () => {
          toolbar.pinSection("export");
          other = document.createElement("input");
          rootEl.appendChild(other);
          pressEscapeOn(other);
          expect(controller.state).to.equal("active");
        });

        it("is ignored when another control has handled it", () => {
          toolbar.pinSection("export");
          other = document.createElement("button");
          other.addEventListener("keydown", (event) => event.preventDefault());
          rootEl.appendChild(other);
          pressEscapeOn(other);
          expect(controller.state).to.equal("active");
        });

        it("is ignored in a dialog outside the map", () => {
          toolbar.pinSection("export");
          other = document.createElement("div");
          other.className = "modal";
          const button = document.createElement("button");
          other.appendChild(button);
          document.body.appendChild(other);
          pressEscapeOn(button);
          expect(controller.state).to.equal("active");
        });

        it("still leaves export mode from a checkbox, which does not use Escape", () => {
          toolbar.pinSection("export");
          other = document.createElement("input");
          other.type = "checkbox";
          document.body.appendChild(other);
          pressEscapeOn(other);
          expect(controller.state).to.equal("idle");
        });

        it("still leaves export mode from a button in the map", () => {
          toolbar.pinSection("export");
          other = document.createElement("button");
          rootEl.appendChild(other);
          pressEscapeOn(other);
          expect(controller.state).to.equal("idle");
        });
      });

      it("does not save when the frame is too small", async () => {
        surface = makeSurface(300, 200);
        controller.onClose();
        makeController();
        toolbar.pinSection("export");
        const panel = toolbar.getSectionByKey("export").sectionView;
        expect(panel.getSaveButton().disabled).to.be.true;
        await controller.save();
        expect(exporter.exportMap.callCount).to.equal(0);
        expect(controller.state).to.equal("active");
      });

      it("downloads the image, offers it again and stays in export mode after a successful save", async () => {
        toolbar.pinSection("export");
        await controller.save();
        expect(exporter.exportMap.callCount).to.equal(1);
        const args = exporter.exportMap.firstCall.args[0];
        expect(args.surface).to.equal(surface);
        expect(args.model).to.equal(model);
        expect(args.frame.width).to.be.above(0);
        expect(args.entries).to.be.an("array");
        expect(args.citations).to.be.an("array");
        expect(download.callCount).to.equal(1);
        const [url, fileName] = download.firstCall.args;
        expect(url).to.match(/^blob:/);
        expect(fileName).to.match(/^map-export-.*\.png$/);
        expect(controller.state).to.equal("active");
        expect(toolbar.getSectionByKey("export").pinned).to.be.true;

        const panel = toolbar.getSectionByKey("export").sectionView;
        const status = panel.getPart("status");
        expect(status.textContent).to.equal(`Created ${fileName}.`);
        expect(status.classList.contains("export-panel__status--error")).to.be
          .false;
        const link = panel.getPart("download-link");
        expect(panel.getPart("download").hidden).to.be.false;
        expect(link.getAttribute("href")).to.equal(url);
        expect(link.download).to.equal(fileName);
      });

      it("keeps offering the image when the frame changes after a save", async () => {
        toolbar.pinSection("export");
        await controller.save();
        const url = download.firstCall.args[0];
        surface.getViewportRect = () => ({
          left: 0,
          top: 0,
          right: 900,
          bottom: 600,
          width: 900,
          height: 600,
        });
        controller.updateFrame();
        const panel = toolbar.getSectionByKey("export").sectionView;
        expect(panel.getPart("download-link").getAttribute("href")).to.equal(
          url,
        );
        expect(panel.getPart("status").textContent).to.contain("Created");
      });

      it("leaves export mode with the close button, and stops offering the image", async () => {
        toolbar.pinSection("export");
        await controller.save();
        const url = download.firstCall.args[0];
        const clock = sinon.useFakeTimers({ toFake: ["setTimeout"] });
        const revoke = sinon.spy(URL, "revokeObjectURL");
        try {
          const panel = toolbar.getSectionByKey("export").sectionView;
          panel.getCloseButton().click();
          expect(controller.state).to.equal("idle");
          expect(toolbar.getSectionByKey("export").pinned).to.be.false;
          expect(panel.getPart("download").hidden).to.be.true;
          expect(controller.imageUrl).to.equal(null);
          // Revoked later, so a download that has just started can finish.
          expect(revoke.calledWith(url)).to.be.false;
          clock.tick(10000);
          expect(revoke.calledWith(url)).to.be.true;
        } finally {
          revoke.restore();
          clock.restore();
        }
      });

      it("replaces the offered image when the user saves again", async () => {
        toolbar.pinSection("export");
        await controller.save();
        const firstUrl = download.firstCall.args[0];
        let finish;
        exporter.exportMap.returns(
          new Promise((resolve) => {
            finish = resolve;
          }),
        );
        const panel = toolbar.getSectionByKey("export").sectionView;
        const saving = controller.save();
        // While capturing, the old image is no longer offered.
        expect(panel.getPart("download").hidden).to.be.true;
        finish({ blob: new Blob(["png"]), settled: true });
        await saving;
        const secondUrl = download.secondCall.args[0];
        expect(secondUrl).to.not.equal(firstUrl);
        expect(panel.getPart("download-link").getAttribute("href")).to.equal(
          secondUrl,
        );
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
        expect(surface.setCameraInputsEnabled.calledWith(false)).to.be.true;
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.true;
        expect(
          toolbar.getSectionByKey("layers").contentEl.hasAttribute("inert"),
        ).to.be.true;
        expect(
          toolbar.getSectionByKey("export").contentEl.hasAttribute("inert"),
        ).to.be.false;
        expect(surface.el.querySelector(".map-export-overlay__mask").hidden).to
          .be.false;

        finish({ blob: new Blob(["png"]), settled: true });
        await saving;
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.false;
      });

      it("cancels only the capture when Escape is pressed during the capture", async () => {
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
        pressEscape();
        await saving;
        expect(controller.state).to.equal("active");
        expect(download.callCount).to.equal(0);
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.false;
        expect(surface.el.querySelector(".map-export-overlay__mask").hidden).to
          .be.true;
        expect(surface.setCameraInputsEnabled.calledWith(true)).to.be.true;
      });

      it("leaves export mode when the panel's close button is clicked during the capture", async () => {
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
        toolbar.getSectionByKey("export").sectionView.getCloseButton().click();
        await saving;
        expect(controller.state).to.equal("idle");
        expect(download.callCount).to.equal(0);
        expect(toolbar.getSectionByKey("export").pinned).to.be.false;
        expect(toolbar.linksContainer.hasAttribute("inert")).to.be.false;
        expect(surface.el.querySelector(".map-export-overlay")).to.equal(null);
        expect(surface.setCameraInputsEnabled.calledWith(true)).to.be.true;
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
        surface.el
          .querySelector(".map-export-overlay__mask [data-action='cancel']")
          .click();
        await saving;
        expect(controller.state).to.equal("active");
        pressEscape();
        expect(controller.state).to.equal("idle");
      });

      it("returns focus to the close button when Save stays disabled after a cancellation", async () => {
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
        expect(document.activeElement).to.equal(panel.getCloseButton());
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
        surface.getViewportRect = () => ({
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
          surface.getViewportRect = () => ({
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
            surface.el.querySelector(".map-export-overlay__mask").textContent,
          );
          onStatus("loadingDetail");
          seen.push(
            surface.el.querySelector(".map-export-overlay__mask").textContent,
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
        exporter.exportMap.resolves({
          blob: new Blob(["png"]),
          settled: false,
        });
        toolbar.pinSection("export");
        await controller.save();
        expect(download.callCount).to.equal(1);
        expect(controller.state).to.equal("active");
        const panel = toolbar.getSectionByKey("export").sectionView;
        expect(panel.getPart("download").hidden).to.be.false;
        const status = panel.getPart("status");
        expect(status.textContent).to.contain("still loading");
        expect(status.classList.contains("export-panel__status--error")).to.be
          .true;
        expect(panel.getSaveButton().disabled).to.be.false;
      });
    });

    describe("ExportOverlayView", () => {
      it("positions the frame outline and the preview", () => {
        const surface = makeSurface();
        const overlay = new ExportOverlayView({ model, surface });
        overlay.render();
        overlay.setFrame({ left: 20, top: 12, width: 500, height: 300 });
        const outline = overlay.el.querySelector(".map-export-overlay__frame");
        expect(outline.style.left).to.equal("20px");
        expect(outline.style.width).to.equal("500px");
        expect(overlay.canvas.style.height).to.equal("300px");
        overlay.onClose();
      });

      it("shows and hides the mask", () => {
        const overlay = new ExportOverlayView({
          model,
          surface: makeSurface(),
        });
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
        const surface = makeSurface();
        document.body.appendChild(surface.el);
        const opener = document.createElement("button");
        surface.el.appendChild(opener);
        const overlay = new ExportOverlayView({ model, surface });
        overlay.render();
        surface.el.appendChild(overlay.el);
        opener.focus();
        overlay.showMask("Working");
        expect(document.activeElement).to.not.equal(opener);
        overlay.hideMask();
        expect(document.activeElement).to.equal(opener);
        overlay.onClose();
        surface.el.remove();
      });

      it("returns focus to a disabled element, or else to the fallback", () => {
        const surface = makeSurface();
        document.body.appendChild(surface.el);
        const opener = document.createElement("button");
        const fallback = document.createElement("button");
        surface.el.append(opener, fallback);
        const overlay = new ExportOverlayView({ model, surface });
        overlay.render();
        surface.el.appendChild(overlay.el);
        opener.focus();
        overlay.showMask("Working", { returnFocusTo: opener });
        opener.disabled = true;
        overlay.hideMask({ restoreFocus: false });
        overlay.restoreFocus(fallback);
        expect(document.activeElement).to.equal(fallback);
        overlay.onClose();
        surface.el.remove();
      });

      it("exports the attribution it is given, without reading the app config", () => {
        const overlay = new ExportOverlayView({
          model,
          surface: makeSurface(),
          attribution:
            "This map was generated in the Repo: https://example.org",
        });
        overlay.render();
        expect(overlay.getContent().attribution).to.equal(
          "This map was generated in the Repo: https://example.org",
        );
        overlay.onClose();

        const withoutAttribution = new ExportOverlayView({
          model,
          surface: makeSurface(),
        });
        withoutAttribution.render();
        expect(withoutAttribution.getContent().attribution).to.equal("");
        withoutAttribution.onClose();
      });

      it("reports a missing scale bar", () => {
        const surface = makeSurface();
        surface.getMetersPerPixel = () => null;
        const overlay = new ExportOverlayView({ model, surface });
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
        const surface = makeSurface();
        const order = [];
        const waitForSettled = async () => {
          order.push("settled");
          return { settled: true };
        };
        const getContent = () => {
          order.push("content");
          return { entries: [], citations: ["A source"] };
        };

        const result = await MapExporter.exportMap({
          surface,
          waitForSettled,
          frame: { left: 0, top: 0, width: 500, height: 300 },
          entries: [],
          citations: [],
          logo: null,
          getContent,
        });

        expect(order).to.deep.equal([
          "settled",
          "content",
          "settled",
          "content",
        ]);
        expect(result.blob).to.be.instanceof(Blob);
        expect(result.height).to.be.above(result.width * 0.6);
      });

      it("restores the render loop settings after a failed attempt", async () => {
        const surface = makeSurface();
        const restore = sinon.spy();
        surface.guardRenderLoop = sinon.stub().returns(restore);
        const waitForSettled = async () => {
          throw new Error("render failed");
        };

        let error = null;
        try {
          await MapExporter.exportMap({
            surface,
            waitForSettled,
            frame: { left: 0, top: 0, width: 500, height: 300 },
            entries: [],
            citations: [],
            logo: null,
          });
        } catch (e) {
          error = e;
        }

        expect(error.message).to.equal("render failed");
        expect(surface.guardRenderLoop.callCount).to.equal(restore.callCount);
        expect(restore.callCount).to.be.above(0);
      });

      it("retries at the scale the surface says it can draw", async () => {
        const surface = makeSurface(500, 300);
        const drawFrame = surface.captureFrame;
        surface.captureFrame = sinon.spy((draw) => {
          if (surface.captureFrame.callCount === 1) {
            const error = new Error("drawing buffer too small");
            error.maxResolutionScale = 0.8;
            throw error;
          }
          drawFrame(draw);
        });
        const waitForSettled = async () => ({ settled: true });

        const result = await MapExporter.exportMap({
          surface,
          waitForSettled,
          frame: { left: 0, top: 0, width: 500, height: 300 },
          entries: [],
          citations: [],
          logo: null,
        });

        expect(surface.captureFrame.callCount).to.equal(2);
        const scales = surface.setResolutionScale.args.map(([s]) => s);
        // The first attempt asks for more, then retries at what fits, not at
        // the usual 75%.
        expect(scales[0]).to.be.above(0.8);
        expect(scales).to.include(0.8);
        expect(result.scale).to.equal(0.8);
        expect(result.reducedResolution).to.equal(true);
      });

      it("rejects promptly when aborted while the PNG is being encoded", async () => {
        const surface = makeSurface();
        const waitForSettled = async () => ({ settled: true });
        let encoded;
        const toBlob = sinon
          .stub(HTMLCanvasElement.prototype, "toBlob")
          .callsFake((callback) => {
            encoded = callback;
          });
        try {
          const controller = new AbortController();
          const exporting = MapExporter.exportMap({
            surface,
            waitForSettled,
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
