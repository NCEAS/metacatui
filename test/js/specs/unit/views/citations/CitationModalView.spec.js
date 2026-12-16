define([
  "models/CitationModel",
  "views/citations/CitationModalView",
  "views/CanonicalDatasetHandlerView",
], (CitationModel, CitationModalView, CanonicalDatasetHandlerView) => {
  const { expect } = chai;

  describe("CitationModalView", () => {
    let modal;
    let handler;
    let other;
    const sandbox = sinon.createSandbox();

    beforeEach(() => {
      modal = new CitationModalView({
        model: new CitationModel({ title: "Local observations" }),
      }).render();
      modal.$el.removeClass("fade");
    });

    afterEach(() => {
      sandbox.restore();
      handler?.remove();
      handler = null;
      other?.onClose();
      other = null;
      modal.onClose();
    });

    it("formats the dataset citation before firing rendered", () => {
      let title;
      modal.once("rendered", () => {
        title =
          modal.citationContainer.querySelector("cite .title").textContent;
      });
      modal.show();

      expect(title).to.equal("Local observations");
      expect(modal.$(".modal-header").text()).to.include("Cite this Dataset");
      expect(modal.$("cite")).to.have.length(1);
      expect(modal.$(".title a")).to.have.length(0);
    });

    it("keeps the canonical citation first and both headings on reopen", () => {
      handler = new CanonicalDatasetHandlerView({
        metadataView: { citationModal: modal },
      });
      handler.modifyCitationModal();
      modal.show();
      // The original citation can arrive from CrossRef after opening.
      handler.citationModel.set("title", "Original observations");

      const entries = () =>
        Array.from(
          modal.citationContainer.querySelectorAll("h5, cite .title"),
          (el) => el.textContent,
        );
      const expected = [
        "Canonical Dataset",
        "Original observations",
        "This Version of the Dataset",
        "Local observations",
      ];
      expect(entries()).to.deep.equal(expected);
      modal.el.querySelector(".close").click();
      modal.show();
      expect(entries()).to.deep.equal(expected);
    });

    it("labels each dialog and copies only its own citation on every opening", () => {
      other = new CitationModalView({
        title: "Cite <em>other</em>",
        content: "<strong>Other observations</strong>",
      }).render();
      other.$el.removeClass("fade");
      // Leave a second citation earlier in the DOM to catch global selectors.
      document.body.append(other.el);
      expect(other.$(".modal-header").text()).to.include("Cite <em>other</em>");
      expect(other.$("strong").text()).to.equal("Other observations");

      const copies = [];
      sandbox.stub(document, "execCommand").callsFake((command) => {
        copies.push([command, window.getSelection().toString().trim()]);
        return true;
      });
      modal.show();
      expect(modal.el.getAttribute("role")).to.equal("dialog");
      const title = document.getElementById(
        modal.el.getAttribute("aria-labelledby"),
      );
      expect(modal.el.contains(title)).to.be.true;
      expect(title.textContent).to.equal("Cite this Dataset");
      const close = modal.el.querySelector('button[aria-label="Close"]');
      modal.copyButton.click();
      expect(modal.copyButton.textContent).to.include("Copied!");
      close.click();
      modal.copyButton.click();
      expect(copies).to.deep.equal([["copy", "Local observations."]]);

      modal.show();
      expect(modal.copyButton.textContent).to.include("Copy To Clipboard");
      modal.copyButton.click();
      expect(copies).to.have.length(2);
      expect(copies[1]).to.deep.equal(copies[0]);
      close.click();
      expect(modal.el.isConnected).to.be.false;

      other.show();
      other.copyButton.click();
      expect(copies[2]).to.deep.equal(["copy", "Other observations"]);
    });

    it("copies once after the dialog closes mid-fade and reopens", () => {
      // Bootstrap can finish the opening transition after hide has started.
      modal.$el.trigger("hide").trigger("shown").trigger("hidden");
      const copy = sandbox.stub(document, "execCommand").returns(true);
      modal.show();
      modal.copyButton.click();
      expect(copy.calledOnce).to.be.true;
    });

    it("updates the manual copy text when either citation changes", () => {
      sandbox.stub(document, "execCommand").returns(false);
      handler = new CanonicalDatasetHandlerView({
        metadataView: { citationModal: modal },
      });
      handler.modifyCitationModal();
      modal.show();
      modal.copyButton.click();
      const input = modal.el.querySelector("textarea");

      modal.model.set("title", "Indexed observations");
      expect(input.value).to.include("Indexed observations");
      expect(input.selectionStart).to.equal(0);
      expect(input.selectionEnd).to.equal(input.value.length);

      modal.copyButton.focus();
      handler.citationModel.set("title", "Original observations");
      expect(input.value).to.include("Original observations");
      expect(input.value).to.equal(modal.citationContainer.innerText);
      expect(document.activeElement).to.equal(modal.copyButton);
    });

    it("hides the manual copy field after a successful retry or close", () => {
      const copy = sandbox.stub(document, "execCommand").returns(false);
      modal.show();
      modal.copyButton.click();
      const input = modal.el.querySelector("textarea");
      expect(document.activeElement).to.equal(input);
      expect(input.value).to.equal(modal.citationContainer.innerText);
      expect(input.selectionStart).to.equal(0);
      expect(input.selectionEnd).to.equal(input.value.length);
      copy.returns(true);
      modal.copyButton.click();
      expect(modal.$("textarea:visible")).to.have.length(0);
      copy.returns(false);
      modal.copyButton.click();
      expect(modal.copyButton.textContent).not.to.include("Copied!");
      modal.el.querySelector(".close").click();
      modal.show();
      expect(modal.$("textarea:visible")).to.have.length(0);
    });
  });
});
