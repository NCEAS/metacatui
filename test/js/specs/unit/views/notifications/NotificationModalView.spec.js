define([
  "jquery",
  "backbone",
  "models/notifications/ObjectNotification",
  "views/notifications/NotificationModalView",
], ($, Backbone, ObjectNotification, NotificationModalView) => {
  const expect = chai.expect;

  describe("NotificationModalView Test Suite", () => {
    let appModel;
    let userModel;
    let model;
    let view;
    let OriginalMetacatUI;
    let originalModal;

    const defer = () => {
      const deferred = {};
      deferred.promise = new Promise((resolve, reject) => {
        deferred.resolve = resolve;
        deferred.reject = reject;
      });
      return deferred;
    };

    const resourceTypes = [
      {
        type: "datasetChanges",
        label: "Dataset Changes",
        description: "Dataset changes description",
      },
      {
        type: "citations",
        label: "Citations",
        description: "Citations description",
      },
    ];

    beforeEach(() => {
      OriginalMetacatUI = window.MetacatUI;
      appModel = new Backbone.Model({
        enableNotificationService: true,
        notificationServiceApiVersion: "v1",
        notificationServiceResourceTypes: resourceTypes,
        notificationServiceUrl: "https://notifications.example.com",
      });
      appModel.addCSS = sinon.stub();
      userModel = new Backbone.Model({
        email: "user@example.com",
        loggedIn: true,
        username: "http://orcid.org/0000-0002-1615-3963",
      });
      userModel.getTokenPromise = sinon.stub().resolves("token");

      window.MetacatUI = {
        appModel,
        appUserModel: userModel,
        root: "http://localhost:3000",
      };

      originalModal = $.fn.modal;
      $.fn.modal = sinon.stub().returnsThis();

      model = new ObjectNotification(
        {
          loadedSubscriptions: true,
          pid: "test-pid",
          savedResourceTypes: ["citations"],
        },
        {
          appModel,
          userModel,
          NotificationClient: function NotificationClient() {
            return {};
          },
        },
      );
      view = new NotificationModalView({ model });
    });

    afterEach(() => {
      view?.remove();
      model?.stopListening();
      $.fn.modal = originalModal;
      window.MetacatUI = OriginalMetacatUI;
      sinon.restore();
    });

    it("renders configured resource type checkboxes", () => {
      view.render();

      expect(
        view.el.querySelectorAll("input[name='notification-resource-type']")
          .length,
      ).to.equal(2);
      expect(view.checkboxes.citations.checked).to.equal(true);
      expect(view.checkboxes.datasetChanges.checked).to.equal(false);
    });

    it("renders setup error codes as view-owned messages", () => {
      userModel.set("email", "");

      view.render();

      expect(view.el.textContent).to.contain(
        "Enter an email address on your account settings page before managing notifications.",
      );
    });

    it("restores saved checkbox state when cancelled", () => {
      view.render();
      view.checkboxes.citations.checked = false;
      view.checkboxes.datasetChanges.checked = true;

      view.cancelChanges({ preventDefault: sinon.spy() });

      expect(view.checkboxes.citations.checked).to.equal(true);
      expect(view.checkboxes.datasetChanges.checked).to.equal(false);
    });

    it("toggles a checkbox when its notification type row is clicked", () => {
      view.render();
      const row = view.checkboxes.datasetChanges.closest(
        ".notification-modal__type-row",
      );

      row.click();

      expect(view.checkboxes.datasetChanges.checked).to.equal(true);
    });

    it("saves selected resource types through the model", async () => {
      view.render();
      const saveStub = sinon
        .stub(model, "saveSubscriptions")
        .resolves({ changed: true, resourceTypes: ["datasetChanges"] });
      model.set("savedResourceTypes", ["datasetChanges"]);
      view.checkboxes.citations.checked = false;
      view.checkboxes.datasetChanges.checked = true;

      await view.saveChanges({ preventDefault: sinon.spy() });

      expect(saveStub.calledOnce).to.be.true;
      expect(saveStub.firstCall.args[0]).to.deep.equal(["datasetChanges"]);
      expect(view.checkboxes.datasetChanges.checked).to.equal(true);
      expect(view.checkboxes.citations.checked).to.equal(false);
    });

    it("re-emits subscriptions:saved from the model", () => {
      const savedSpy = sinon.spy();
      const payload = {
        pid: "test-pid",
        resourceTypes: ["citations"],
      };
      view.on("subscriptions:saved", savedSpy);

      model.trigger("subscriptions:saved", payload);

      expect(savedSpy.calledOnceWith(payload)).to.be.true;
    });

    it("ignores stale load completions after a model reset", async () => {
      const loadDeferred = defer();
      sinon.stub(model, "loadSubscriptions").callsFake(() => {
        model.loadRequestId += 1;
        return loadDeferred.promise;
      });
      view.render();

      const loadPromise = view.loadSubscriptions();
      userModel.set("email", "");
      loadDeferred.resolve();
      await loadPromise;

      expect(view.el.textContent).to.contain(
        "Enter an email address on your account settings page before managing notifications.",
      );
    });

    it("ignores a pending lookup and stops listening when its own model is closed", async () => {
      view.remove();
      view = new NotificationModalView({ pid: "rm.1" }).render();
      const response = defer();
      sinon.stub(view.model, "ensureClient").resolves({
        getResourceTypesByPid: () => response.promise,
      });
      const lookup = view.loadSubscriptions();

      view.onClose();
      response.resolve(["datasetChanges"]);
      await lookup;

      expect(view.model.get("savedResourceTypes")).to.deep.equal([]);
      expect(view.model.get("loadedSubscriptions")).to.equal(false);

      const reset = sinon.spy();
      view.model.on("notifications:reset", reset);
      userModel.set("email", "new@example.com");
      sinon.assert.notCalled(reset);
    });

    it("keeps an injected model active after closing the dialog", () => {
      const reset = sinon.spy();
      model.on("notifications:reset", reset);

      view.onClose();
      expect(model.get("savedResourceTypes")).to.deep.equal(["citations"]);
      sinon.assert.notCalled(reset);

      userModel.set("email", "new@example.com");
      sinon.assert.calledOnce(reset);
    });

    it("returns focus to Watch after Escape closes the dialog", () => {
      $.fn.modal = originalModal;
      const opener = document.createElement("button");
      document.body.append(opener);
      view.options.buttonEl = opener;
      view.render();
      view.$el.modal("show");
      const backdrop = [...document.querySelectorAll(".modal-backdrop")].at(-1);
      const transitionEnd = $.support.transition.end;

      try {
        $(backdrop).trigger(transitionEnd);
        view.$el.trigger(transitionEnd);
        expect(document.activeElement).to.equal(view.el);

        view.$el.trigger($.Event("keyup", { which: 27 }));
        view.$el.trigger(transitionEnd);
        $(backdrop).trigger(transitionEnd);

        expect(document.activeElement).to.equal(opener);
      } finally {
        view.onClose();
        opener.remove();
        $(backdrop).remove();
      }
    });

    ["opening", "open", "closing"].forEach((state) => {
      it(`removes the backdrop when the dialog is disposed while ${state}`, () => {
        $.fn.modal = originalModal;
        view.render();
        view.$el.modal("show");
        const backdrop = [...document.querySelectorAll(".modal-backdrop")].at(
          -1,
        );
        const transitionEnd = $.support.transition.end;

        try {
          if (state !== "opening") $(backdrop).trigger(transitionEnd);
          if (state === "closing") view.hide();

          view.onClose();
          $(backdrop).trigger(transitionEnd);

          expect(backdrop.isConnected).to.equal(false);
          expect(view.el.isConnected).to.equal(false);
        } finally {
          $(backdrop).remove();
          $(document).off("focusin.modal");
        }
      });
    });
  });
});
