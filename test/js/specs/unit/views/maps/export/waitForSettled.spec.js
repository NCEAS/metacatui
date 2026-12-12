"use strict";

define([
  "views/maps/export/waitForSettled",
  "views/maps/export/constants",
  "/test/js/specs/unit/views/maps/export/surface/FakeExportSurface.js",
], (waitForSettled, constants, makeFakeExportSurface) => {
  const { expect } = chai;

  describe("waitForSettled Test Suite", () => {
    let clock;
    let surface;
    let layers;
    let model;
    let warn;

    const makeLayer = (status, visible = true) => ({
      get: (key) => ({ status, label: "Layer" })[key],
      isVisible: () => visible,
    });

    /**
     * Records how a promise ended, without awaiting it, so the fake clock
     * can be advanced while it is pending.
     * @param {Promise} promise The promise.
     * @returns {object} `outcome` is set once the promise has settled.
     */
    const watch = (promise) => {
      const result = { outcome: null };
      promise.then(
        (value) => {
          result.outcome = { value };
        },
        (error) => {
          result.outcome = { error };
        },
      );
      return result;
    };

    /** Lets promise callbacks run. */
    const flush = () => Promise.resolve().then(() => {});

    beforeEach(() => {
      clock = sinon.useFakeTimers({ now: 1000 });
      surface = makeFakeExportSurface();
      // Every requested frame is drawn at once.
      surface.requestRender = sinon.spy(() => surface.emitRender());
      layers = [];
      model = { getAllLayers: () => layers, get: () => undefined };
      warn = sinon.stub(console, "warn");
    });

    afterEach(() => {
      clock.restore();
      warn.restore();
    });

    it("settles once the map has been idle for a quiet period", async () => {
      const wait = watch(waitForSettled(surface, model));
      clock.tick(constants.EXPORT_QUIET_MS - 100);
      await flush();
      expect(wait.outcome).to.equal(null);

      clock.tick(300);
      await flush();
      expect(wait.outcome.value).to.deep.equal({
        settled: true,
        failedLayers: 0,
      });
      expect(warn.callCount).to.equal(0);
    });

    it("waits while the map or a layer is loading", async () => {
      surface.load.busy = 1;
      const loading = makeLayer("loading");
      layers.push(loading);
      const wait = watch(waitForSettled(surface, model));

      clock.tick(2000);
      await flush();
      expect(wait.outcome).to.equal(null);

      surface.load.busy = 0;
      clock.tick(2000);
      await flush();
      expect(wait.outcome).to.equal(null);

      layers.length = 0;
      clock.tick(1000);
      await flush();
      expect(wait.outcome.value.settled).to.equal(true);
    });

    it("gives up when loading makes no progress", async () => {
      surface.load.busy = 3;
      const wait = watch(waitForSettled(surface, model));

      clock.tick(constants.EXPORT_SETTLE_STALL_MS - 500);
      await flush();
      expect(wait.outcome).to.equal(null);

      clock.tick(1000);
      await flush();
      expect(wait.outcome.value).to.deep.equal({
        settled: false,
        failedLayers: 0,
      });
      expect(warn.firstCall.args[0]).to.contain("no progress");
    });

    it("keeps waiting while loading progresses, up to the time limit", async () => {
      surface.load.busy = 3;
      const wait = watch(waitForSettled(surface, model));
      const step = constants.EXPORT_SETTLE_STALL_MS / 2;
      for (
        let waited = 0;
        waited < constants.EXPORT_SETTLE_TIMEOUT_MS - step;
        waited += step
      ) {
        surface.load.progress += 1;
        clock.tick(step);
        // eslint-disable-next-line no-await-in-loop
        await flush();
        expect(wait.outcome).to.equal(null);
      }

      surface.load.progress += 1;
      clock.tick(step + 200);
      await flush();
      expect(wait.outcome.value.settled).to.equal(false);
      expect(warn.firstCall.args[0]).to.contain("time limit");
    });

    it("is not settled when a visible layer failed to load", async () => {
      layers.push(makeLayer("error"), makeLayer("error", false));
      const wait = watch(waitForSettled(surface, model));
      clock.tick(1000);
      await flush();
      expect(wait.outcome.value).to.deep.equal({
        settled: false,
        failedLayers: 1,
      });
    });

    it("rejects when aborted, and stops listening", async () => {
      const controller = new AbortController();
      const wait = watch(
        waitForSettled(surface, model, { signal: controller.signal }),
      );
      controller.abort();
      await flush();
      expect(wait.outcome.error.name).to.equal("AbortError");
      const tracker = surface.trackLoading.firstCall.returnValue;
      expect(tracker.stop.callCount).to.equal(1);
      const renders = surface.requestRender.callCount;
      clock.tick(1000);
      expect(surface.requestRender.callCount).to.equal(renders);
    });

    it("rejects when the map fails to draw or is closed", async () => {
      const failed = watch(waitForSettled(surface, model));
      surface.emitRenderError("out of memory");
      await flush();
      expect(failed.outcome.error.message).to.equal("out of memory");

      const closed = watch(waitForSettled(surface, model));
      surface.closed = true;
      clock.tick(200);
      await flush();
      expect(closed.outcome.error.message).to.contain("closed");
    });
  });
});
