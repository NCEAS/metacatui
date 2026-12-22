define([
  "views/uiElements/ExpandableTextView",
  `text!${MetacatUI.root}/css/metacatui-common.css`,
], (ExpandableTextView, commonCSS) => {
  const { expect } = chai;

  describe("ExpandableTextView", () => {
    const styleId = "expandableTextTestStyles";
    let view;

    before(() => MetacatUI.appModel.addCSS(commonCSS, styleId));
    after(() => MetacatUI.appModel.removeCSS(styleId));
    afterEach(() => view.remove());

    async function waitForResize() {
      // ResizeObserver runs after animation frame callbacks, before paint.
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
    }

    async function render(content) {
      view = new ExpandableTextView({ content, maxLines: 3 }).render();
      view.el.style.cssText = "width: 30ch; font: 16px/20px monospace";
      document.body.append(view.el);
      await waitForResize();
    }

    it("shows short formatted text without a toggle and strips unsafe attributes", async () => {
      await render('<strong onclick="void(0)">Survey</strong> data');
      expect(view.$("strong").text()).to.equal("Survey");
      expect(view.$("[onclick], button")).to.have.length(0);
    });

    it("keeps the last visible link active and skips clipped controls until expanded", async () => {
      await render(
        'One<br>Two<br><a href="#three">Three</a><br><a href="#four">Four</a>' +
          "<details>More sources</details>",
      );
      const [visible, hidden] = view.el.querySelectorAll("a");
      const details = view.el.querySelector("details");
      expect(view.preview.clientHeight).to.equal(60);
      expect(visible.inert).to.be.false;
      expect(hidden.inert).to.be.true;
      expect(details.inert).to.be.true;

      view.button.click();
      expect(view.button.getAttribute("aria-expanded")).to.equal("true");
      expect(view.preview.clientHeight).to.be.greaterThan(60);
      expect(hidden.inert).to.be.false;
      expect(details.inert).to.be.false;

      view.button.click();
      expect(view.button.getAttribute("aria-expanded")).to.equal("false");
      expect(view.preview.clientHeight).to.equal(60);
      expect(hidden.inert).to.be.true;
      expect(details.inert).to.be.true;
    });

    it("moves focus to the preview when the reader clicks Read more", async () => {
      await render('One<br>Two<br>Three<br><a href="#four">Four</a>');
      view.button.focus();
      view.button.click();
      expect(document.activeElement).to.equal(view.preview);
    });

    it("adds and removes the toggle as the text wraps on resize", async () => {
      await render("One two three four five six");
      expect(view.$("button")).to.have.length(0);
      view.el.style.width = "6ch";
      await waitForResize();
      expect(view.$("button").text()).to.equal("Read more");

      view.button.focus();
      view.el.style.width = "30ch";
      await waitForResize();
      expect(view.$("button")).to.have.length(0);
      expect(document.activeElement).to.equal(view.preview);
    });
  });
});
