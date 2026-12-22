"use strict";

define([
  "views/maps/export/surface/ExportSurface",
  "views/maps/export/surface/CesiumExportSurface",
  "views/maps/CesiumWidgetView",
  "models/maps/Map",
  "/test/js/specs/unit/views/maps/export/surface/FakeExportSurface.js",
], (
  ExportSurface,
  CesiumExportSurface,
  CesiumWidgetView,
  Map,
  makeFakeExportSurface,
) => {
  const { expect } = chai;

  /**
   * The behavior every ExportSurface must have. Run against each adapter and
   * against the fake used by the other export specs, so they agree.
   * @param {string} name The name of the implementation.
   * @param {function(): {surface: object, cleanup: Function}} setup Creates
   * the surface.
   */
  const checkContract = (name, setup) => {
    describe(`${name} meets the ExportSurface contract`, () => {
      let surface;
      let cleanup;

      beforeEach(() => {
        ({ surface, cleanup } = setup());
      });

      afterEach(() => cleanup?.());

      it("has every member", () => {
        expect(() => ExportSurface.assertSurface(surface)).to.not.throw();
        expect(surface.el).to.be.instanceof(HTMLElement);
        expect(surface.inputEl).to.be.instanceof(HTMLElement);
        expect(surface.capabilities.topDown).to.be.a("boolean");
        expect(surface.capabilities.heading).to.be.a("boolean");
      });

      it("reports its size, pixel ratio and limits", () => {
        const size = surface.getViewportSize();
        expect(size.width).to.be.above(0);
        expect(size.height).to.be.above(0);
        expect(surface.getViewportRect().width).to.equal(size.width);
        expect(surface.getPixelRatio()).to.be.above(0);
        const limits = surface.getRenderLimits();
        expect(limits).to.be.an("object");
        Object.values(limits).forEach((value) => {
          expect(value).to.be.a("number");
        });
      });

      it("returns removers from its listeners", () => {
        const removeRender = surface.onRender(() => {});
        const removeError = surface.onRenderError(() => {});
        expect(removeRender).to.be.a("function");
        expect(removeError).to.be.a("function");
        removeRender();
        removeError();
        expect(surface.isClosed()).to.equal(false);
        surface.requestRender();
      });

      it("tracks loading with numeric state", () => {
        const tracker = surface.trackLoading();
        const state = tracker.getState();
        expect(state.busy).to.be.a("number");
        expect(state.progress).to.be.a("number");
        expect(tracker.describe()).to.be.an("object");
        tracker.stop();
      });

      it("reports the heading and the scale", () => {
        expect(surface.getHeading()).to.be.a("number");
        const meters = surface.getMetersPerPixel({ x: 10, y: 10 });
        expect(meters === null || typeof meters === "number").to.equal(true);
      });

      it("locks and unlocks the view and the camera inputs", () => {
        surface.enterTopDown();
        surface.setCameraInputsEnabled(false);
        surface.rotateHeadingBy(0.1);
        surface.setCameraInputsEnabled(true);
        surface.exitTopDown();
      });

      it("captures a frame synchronously, and restores after a scale change", async () => {
        const restore = surface.guardRenderLoop();
        expect(restore).to.be.a("function");
        surface.setResolutionScale(1.5);
        let captured = null;
        surface.captureFrame((source) => {
          captured = { width: source.width, height: source.height };
        });
        surface.setResolutionScale(1);
        await restore();
        expect(captured.width).to.be.above(0);
        expect(captured.height).to.be.above(0);
      });
    });
  };

  describe("ExportSurface Test Suite", () => {
    describe("assertSurface", () => {
      it("names the members that are missing", () => {
        const surface = makeFakeExportSurface();
        delete surface.trackLoading;
        delete surface.getHeading;
        expect(() => ExportSurface.assertSurface(surface)).to.throw(
          /getHeading, trackLoading/,
        );
        expect(() => ExportSurface.assertSurface(null)).to.throw(TypeError);
      });
    });

    checkContract("FakeExportSurface", () => ({
      surface: makeFakeExportSurface(),
    }));

    checkContract("CesiumExportSurface", () => {
      const el = document.createElement("div");
      Object.assign(el.style, { width: "400px", height: "300px" });
      document.body.appendChild(el);
      const view = new CesiumWidgetView({ el, model: new Map() });
      view.render();
      return {
        surface: new CesiumExportSurface(view),
        cleanup: () => {
          view.onClose();
          el.remove();
        },
      };
    });

    describe("Cesium internals that CesiumExportSurface relies on", () => {
      let el;
      let view;

      beforeEach(() => {
        el = document.createElement("div");
        Object.assign(el.style, { width: "400px", height: "300px" });
        document.body.appendChild(el);
        view = new CesiumWidgetView({ el, model: new Map() });
        view.render();
      });

      afterEach(() => {
        view.onClose();
        el.remove();
      });

      // These are private to Cesium. If one fails after a Cesium upgrade,
      // update CesiumExportSurface and the list in its class description.
      it("still has Scene#context._gl", () => {
        // eslint-disable-next-line no-underscore-dangle
        const gl = view.scene.context._gl;
        expect(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)).to.be.above(0);
      });

      it("still has CesiumWidget#_showRenderLoopErrors", () => {
        expect(view.widget).to.have.property("_showRenderLoopErrors");
      });

      it("still reports render errors and resolution scale publicly", () => {
        expect(view.scene.renderError.addEventListener).to.be.a("function");
        expect(view.scene.globe.tileLoadProgressEvent).to.be.an("object");
        expect(view.widget.resolutionScale).to.be.a("number");
        expect(view.scene).to.have.property("rethrowRenderErrors");
      });
    });
  });
});
