"use strict";

define(["backbone", "views/maps/export/canvas/loadLogo"], (
  Backbone,
  loadLogo,
) => {
  const { expect } = chai;

  // A 1 x 1 transparent PNG.
  const PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  const BROKEN = "data:image/png;base64,AAAA";

  const makePortal = (imageURL) =>
    new Backbone.Model({
      logo:
        imageURL === undefined ? undefined : new Backbone.Model({ imageURL }),
    });

  const expectAbortError = (promise) =>
    promise.then(
      () => {
        throw new Error("Expected the promise to reject");
      },
      (error) => {
        expect(error.name).to.equal("AbortError");
      },
    );

  describe("loadLogo Test Suite", () => {
    it("resolves with null when there is no portal", async () => {
      expect(await loadLogo(undefined, undefined)).to.equal(null);
    });

    it("resolves with null when the portal has no logo", async () => {
      expect(await loadLogo(undefined, makePortal())).to.equal(null);
      expect(await loadLogo(undefined, makePortal(""))).to.equal(null);
    });

    it("loads the portal's logo with CORS, so the canvas can be saved", async () => {
      const logo = await loadLogo(undefined, makePortal(PNG));
      expect(logo).to.be.an.instanceof(HTMLImageElement);
      expect(logo.crossOrigin).to.equal("anonymous");
      expect(logo.naturalWidth).to.equal(1);
      expect(logo.naturalHeight).to.equal(1);
    });

    it("resolves with null when the logo cannot be loaded", async () => {
      expect(await loadLogo(undefined, makePortal(BROKEN))).to.equal(null);
    });

    it("rejects with an AbortError when already aborted", () => {
      const controller = new AbortController();
      controller.abort();
      return expectAbortError(loadLogo(controller.signal, makePortal(PNG)));
    });

    it("rejects with an AbortError when aborted while loading", () => {
      const controller = new AbortController();
      const promise = loadLogo(controller.signal, makePortal(PNG));
      controller.abort();
      return expectAbortError(promise);
    });

    it("ignores an abort after the logo has loaded", async () => {
      const controller = new AbortController();
      const logo = await loadLogo(controller.signal, makePortal(PNG));
      controller.abort();
      expect(logo).to.be.an.instanceof(HTMLImageElement);
    });
  });
});
