define(["jquery", "views/metadataView/AnnotationTablesView", "models/Search"], (
  $,
  AnnotationTablesView,
  Search,
) => {
  const { expect } = chai;
  const { CLASS_NAMES } = AnnotationTablesView;
  const supplements = {
    propertyURI: "https://example.org/IsSupplementTo",
    heading: "This dataset supplements",
    definition:
      "This dataset provides supporting material for the related work.",
  };
  const references = { propertyURI: "https://example.org/References" };
  const doi = "10.3390/metabo10120518";
  const work = `https://doi.org/${doi}`;
  const url = "https://example.org/a?b=1&c=2";
  const table = {
    title: "Related works",
    placement: "afterFileTable",
    properties: [supplements, references],
  };

  describe("AnnotationTablesView", () => {
    let view;
    let container;
    let anchor;
    let annotations;

    function pill(property, label, uri = work) {
      const el = document.createElement("div");
      container.append(el);
      return {
        el,
        property: { uri: property.propertyURI, label },
        value: { uri, label: "River metabolism" },
      };
    }

    async function mountAccordion() {
      view.mountAfter(anchor);
      // Let Fomantic's MutationObserver find the headings before we click one.
      await Promise.resolve();
      return view.$(`.${CLASS_NAMES.toggle}`);
    }

    beforeEach(() => {
      container = document.createElement("div");
      // Keep the popup in view even after a long Mocha report.
      container.style.cssText = "position: fixed; inset: 10% 10% auto;";
      document.body.append(container);
      anchor = document.createElement("div");
      container.append(anchor);
      annotations = [
        pill(references, "References"),
        pill(supplements, "IsSupplementTo"),
        pill(references, "References"),
      ];
      view = new AnnotationTablesView({ tables: [table], annotations });
    });

    afterEach(() => {
      view.onClose();
      container.remove();
    });

    it("keeps repeated works in document order within the first matching section", () => {
      view.tables = [table, { ...table, title: "More" }];
      const [first, supplement, second] = annotations;
      const sections = view.groupAnnotations();
      expect(sections).to.have.length(1);
      const { groups } = sections[0];
      expect(groups[0].rows).to.have.members([supplement]);
      expect(groups[1].rows).to.have.ordered.members([first, second]);
      expect(first.el.style.display).to.equal("");
    });

    it("lists only works with a usable link and a matching property URI", () => {
      const source = pill(references, "References", url);
      source.value.label = null;
      view.annotations = [
        pill({ propertyURI: "https://example.org/other" }, "References"),
        pill({}, "References"),
        pill(references, "References", "javascript:void(0)"),
        pill(references, "References", null),
        source,
      ];
      const { groups } = view.groupAnnotations()[0];
      expect(groups).to.have.length(1);
      expect(groups[0].rows).to.have.members([source]);
    });

    it("keeps matching sections in config order", () => {
      view.tables = [
        { ...table, placement: "elsewhere" },
        { ...table, properties: [references] },
        { ...table, properties: [] },
        { title: "Draft", placement: "afterFileTable" },
        { ...table, title: "Papers", properties: [supplements] },
      ];
      expect(
        view.groupAnnotations().map((section) => section.title),
      ).to.deep.equal(["Related works", "Papers"]);
      view.tables = [];
      expect(view.groupAnnotations()).to.be.empty;
    });

    it("hides only the pills listed in the table and restores them on close", () => {
      const other = pill({ propertyURI: "urn:other" }, "Other");
      annotations.push(other);
      view.mountAfter(anchor);
      expect(anchor.nextElementSibling).to.equal(view.el);
      expect(view.$(`.${CLASS_NAMES.summary}`).text()).to.include(
        "3 related entries",
      );
      expect(annotations[0].el.style.display).to.equal("none");
      expect(other.el.style.display).to.equal("");

      view.onClose();
      expect(annotations[0].el.style.display).to.equal("");
      expect(anchor.nextElementSibling).not.to.equal(view.el);
    });

    it("clears jQuery data from all popup buttons on close", async () => {
      const toggles = await mountAccordion();
      const info = view.$(`.${CLASS_NAMES.info}`);
      const search = view.$(`.${CLASS_NAMES.workSearch}`);
      info[0].focus();
      info[0].click();
      toggles[0].click();
      search[0].focus();
      search[0].click();
      expect(search.attr("aria-expanded")).to.equal("true");

      view.onClose();
      info.add(search).each((_, button) => {
        expect($.hasData(button)).to.be.false;
      });
    });

    it("identifies works by DOI when titles are missing or repeated", () => {
      annotations[1].value.label = null;
      annotations[2].value.uri = "doi:10.1234/other";
      view.mountAfter(anchor);
      const rows = view.$("li");
      expect(rows).to.have.length(3);
      const first = rows.first();
      expect(first.text()).to.equal(doi);
      expect(first.find("a").attr("href")).to.equal(work);
      expect(first.find("[aria-describedby]")).to.have.length(0);

      [doi, "10.1234/other"].forEach((id, index) => {
        const row = rows.eq(index + 1);
        const link = row.find("a");
        const button = row.find("button");
        expect(link.text()).to.equal("River metabolism");
        const description = link.attr("aria-describedby");
        expect(document.getElementById(description).textContent).to.equal(id);
        expect(button.attr("aria-describedby")).to.equal(description);
      });
    });

    it("shows markup as text and links HTTP DOIs over HTTPS", () => {
      const label = '"Quoted" <b>text</b> & more';
      view.tables = [
        {
          ...table,
          title: label,
          properties: [{ ...references, heading: label }],
        },
      ];
      annotations[0].value = { uri: url };
      annotations[0].property.label = label;
      annotations[2].value = { uri: work.replace("https:", "http:"), label };
      view.mountAfter(anchor);
      expect(view.$("b")).to.have.length(0);
      const links = view.$(`.${CLASS_NAMES.work}`);
      expect(links.first().text()).to.equal(url);
      expect(links.first().attr("href")).to.equal(url);
      expect(links.eq(1).attr("href")).to.equal(work);
      expect(links.eq(1).text()).to.equal(label);
      expect(view.$(`.${CLASS_NAMES.term}`)).to.have.length(0);
    });

    it("starts with all groups closed and lets users open several", async () => {
      const toggles = await mountAccordion();
      expect(toggles).to.have.length(2);
      expect(toggles.first().text()).to.include(supplements.heading);
      expect(toggles.first().text()).to.include("IsSupplementTo");
      expect(toggles.last().text()).to.include("References (2)");
      toggles.each((_, button) => {
        expect(button.getAttribute("aria-expanded")).to.equal("false");
        expect(document.getElementById(button.getAttribute("aria-controls"))).to
          .exist;
        button.click();
      });
      expect(toggles.first().attr("aria-expanded")).to.equal("true");
      expect(toggles.last().attr("aria-expanded")).to.equal("true");
    });

    it("searches by relationship and waits for confirmation to search by work URI", async () => {
      const previous = MetacatUI.appSearchModel;
      const search = new Search({ all: [{ value: "ocean" }] });
      const navigate = sinon.stub(MetacatUI.uiRouter, "navigate");
      const uri = work.replace("https:", "http:");
      annotations[1].value = { uri };
      try {
        MetacatUI.appSearchModel = search;
        const toggles = await mountAccordion();
        const info = view.$(`.${CLASS_NAMES.info}`).first();
        info.trigger("click");
        info.next().find("button").trigger("click");
        expect(search.get("annotation")).to.deep.equal([
          { label: "IsSupplementTo", value: supplements.propertyURI },
        ]);
        expect(search.getQuery()).not.to.include("ocean");

        toggles[0].click();
        const button = view.$(`.${CLASS_NAMES.workSearch}`).first();
        expect(button.attr("aria-label")).to.include(doi);
        button.find("i").trigger("click");
        sinon.assert.calledOnce(navigate);
        expect(search.get("annotation")[0].value).to.equal(
          supplements.propertyURI,
        );
        const popup = button.next();
        expect(popup.text()).to.include("Find datasets with this DOI");
        expect(popup.text()).to.include(doi);
        const action = popup.find("button");
        expect(action.text().trim()).to.equal("Search the catalog");
        action[0].click();
        expect(search.get("annotation")).to.deep.equal([
          { label: doi, value: uri },
        ]);
        expect(search.getQuery("annotation", { forPOST: true })).to.equal(
          `sem_annotation:"${uri}"`,
        );
        sinon.assert.calledTwice(navigate);
        sinon.assert.alwaysCalledWithExactly(navigate, "data", {
          trigger: true,
        });
      } finally {
        navigate.restore();
        MetacatUI.appSearchModel = previous;
      }
    });

    it("shows the work URL as text and returns focus to the magnifier on Escape", async () => {
      annotations[1].value.uri = url;
      const toggles = await mountAccordion();
      toggles[0].click();
      const trigger = view.$(`.${CLASS_NAMES.workSearch}`)[0];
      trigger.focus();
      trigger.click();
      const popup = trigger.nextElementSibling;
      expect(popup.textContent).to.include("Find datasets with this URL");
      expect(popup.textContent).to.include(url);
      const action = popup.querySelector("button");
      action.focus();
      expect(trigger.getAttribute("aria-expanded")).to.equal("true");
      action.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
      expect(document.activeElement).to.equal(trigger);
      expect(trigger.getAttribute("aria-expanded")).to.equal("false");
    });

    it("shows the definition as text and skips unsafe vocabulary links", () => {
      const propertyURI = "javascript:void(0)";
      view.tables = [
        {
          ...table,
          properties: [{ propertyURI, definition: "<em>Example</em>" }],
        },
      ];
      annotations[0].property.uri = propertyURI;
      view.mountAfter(anchor);
      const info = view.$(`.${CLASS_NAMES.info}`);
      info.trigger("click");
      expect(info.next().text()).to.include("<em>Example</em>");
      expect(info.next().find("em, a")).to.have.length(0);
    });

    it("shows the definition for a closed group until focus leaves the popup", () => {
      view.mountAfter(anchor);
      const toggles = view.$(`.${CLASS_NAMES.toggle}`);
      const info = view.$(`.${CLASS_NAMES.info}`).first();
      info[0].focus();
      info[0].click();
      const popup = info.next();
      expect(toggles.first().attr("aria-expanded")).to.equal("false");
      expect(popup.is(":visible")).to.be.true;
      expect(popup.text()).to.include(supplements.definition);
      expect(popup.text()).to.include("IsSupplementTo");
      expect(popup.text()).not.to.include("River metabolism");
      expect(popup.find("a").attr("href")).to.equal(supplements.propertyURI);

      popup.find("a")[0].focus();
      popup.find("button")[0].focus();
      expect(info.attr("aria-expanded")).to.equal("true");

      toggles[1].focus();
      expect(info.attr("aria-expanded")).to.equal("false");
      expect(document.activeElement).to.equal(toggles[1]);
    });
  });
});
