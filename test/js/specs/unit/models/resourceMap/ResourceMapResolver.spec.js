define([
  "/test/js/specs/shared/clean-state.js",
  "models/resourceMap/ResourceMapResolver",
  "models/dataONEServices/ObjectService",
  "models/resourceMap/ResourceMap",
  "models/sysmeta/SystemMetadata",
  "common/QueryService",
], (
  cleanState,
  ResourceMapResolver,
  ObjectService,
  ResourceMap,
  SysMeta,
  QueryService,
) => {
  const should = chai.should();
  const expect = chai.expect;

  describe("ResourceMapResolver Test Suite", () => {
    const state = cleanState(() => {
      const sandbox = sinon.createSandbox();
      const rmr = new ResourceMapResolver({
        consoleLevel: "info",
        metaServiceUrl: "https://example.org/sysmeta",
        resolveServiceUrl: "https://example.org/resolve",
      });
      return { sandbox, rmr };
    }, beforeEach);

    afterEach(() => {
      state.sandbox.restore();
    });

    describe("Instantiation & option validation", () => {
      it("creates an instance with defaults", () => {
        state.rmr.should.be.instanceof(ResourceMapResolver);
        state.rmr.storage.should.exist;
        state.rmr.maxSteps.should.equal(200);
        state.rmr.maxFetchTime.should.equal(45000);
        state.rmr.eventLog.logs.size.should.equal(0);
        state.rmr.eventLog.consoleLevel.should.equal("info");
        state.rmr.versionTracker.should.exist;
      });

      it("requires explicit metadata and object-read endpoints", () => {
        const originalMetacatUI = globalThis.MetacatUI;
        globalThis.MetacatUI = {
          appModel: { get: () => "https://global.example.org/service" },
        };
        try {
          expect(
            () =>
              new ResourceMapResolver({
                resolveServiceUrl: "https://example.org/resolve",
              }),
          ).to.throw("ResourceMapResolver: metaServiceUrl is required");
          expect(
            () =>
              new ResourceMapResolver({
                metaServiceUrl: "https://example.org/meta",
              }),
          ).to.throw(
            "ResourceMapResolver: resolveServiceUrl or objectServiceUrl is required",
          );
          expect(
            () =>
              new ResourceMapResolver({
                metaServiceUrl: "https://example.org/meta",
                objectServiceUrl: "https://example.org/object",
              }),
          ).not.to.throw();
        } finally {
          globalThis.MetacatUI = originalMetacatUI;
        }
      });
    });

    describe("searchIndex()", () => {
      it("escapes PID values when building the Solr query", async () => {
        const pid = 'pid:"v1"+(x/y)';
        const queryWithFetch = state.sandbox
          .stub(QueryService, "queryWithFetch")
          .resolves({ response: { numFound: 0, docs: [] } });

        await ResourceMapResolver.searchIndex(pid);

        queryWithFetch.calledOnce.should.be.true;
        queryWithFetch.firstCall.args[0].q.should.equal(
          QueryService.buildIdQuery(pid),
        );
        queryWithFetch.firstCall.args[0].fields.should.include("dateUploaded");
      });

      it("returns a direct RM for a data PID when one RM is indexed", async () => {
        state.sandbox.stub(QueryService, "queryWithFetch").resolves({
          response: {
            numFound: 1,
            docs: [
              {
                id: "data.1",
                formatType: "DATA",
                resourceMap: ["rm.1"],
              },
            ],
          },
        });

        const result = await ResourceMapResolver.searchIndex("data.1");

        result.rm.should.equal("rm.1");
        result.meta.isData.should.equal(true);
      });

      const ORE_FORMAT_ID = "http://www.openarchives.org/ore/terms";
      [
        {
          from: "format type and format ID",
          fields: { formatType: "RESOURCE", formatId: ORE_FORMAT_ID },
        },
        { from: "format ID", fields: { formatId: ORE_FORMAT_ID } },
      ].forEach(({ from, fields }) => {
        it(`identifies a resource map PID from ${from}`, async () => {
          state.sandbox.stub(QueryService, "queryWithFetch").resolves({
            response: {
              numFound: 1,
              docs: [{ id: "resource_map_1", ...fields }],
            },
          });

          const result =
            await ResourceMapResolver.searchIndex("resource_map_1");

          result.rm.should.equal("resource_map_1");
          result.meta.isResourceMap.should.equal(true);
        });
      });

      it("does not classify a generic resource as a resource map", async () => {
        state.sandbox.stub(QueryService, "queryWithFetch").resolves({
          response: {
            numFound: 1,
            docs: [{ id: "generic-resource.1", formatType: "RESOURCE" }],
          },
        });

        const result =
          await ResourceMapResolver.searchIndex("generic-resource.1");

        should.equal(result.rm, null);
        should.equal(result.meta.isResourceMap, undefined);
      });

      it("does not overwrite a direct resource map match with indexed resourceMap values", async () => {
        state.sandbox.stub(QueryService, "queryWithFetch").resolves({
          response: {
            numFound: 1,
            docs: [
              {
                id: "resource_map_1",
                formatType: "RESOURCE",
                formatId: "http://www.openarchives.org/ore/terms",
                resourceMap: ["resource_map_other"],
              },
            ],
          },
        });

        const result = await ResourceMapResolver.searchIndex("resource_map_1");

        result.rm.should.equal("resource_map_1");
        result.meta.rms.should.deep.equal(["resource_map_other"]);
      });

      it("rejects index responses with duplicate documents for one PID", async () => {
        state.sandbox.stub(QueryService, "queryWithFetch").resolves({
          response: {
            numFound: 2,
            docs: [
              { id: "data.dup.1", formatType: "DATA" },
              { id: "data.dup.1", formatType: "DATA" },
            ],
          },
        });

        let caught = null;
        try {
          await ResourceMapResolver.searchIndex("data.dup.1");
        } catch (error) {
          caught = error;
        }

        expect(caught).to.be.instanceOf(Error);
        caught.message.should.match(/Multiple documents were found in index/);
      });
    });

    describe("fetchResourceMap()", () => {
      it("constructs a routable fallback ObjectService for CN reads", async () => {
        const resolver = new ResourceMapResolver({
          metaServiceUrl: "https://cn.example.org/meta",
          resolveServiceUrl: "https://cn.example.org/resolve",
        });
        const download = state.sandbox
          .stub(ObjectService.prototype, "download")
          .resolves("<rdf:RDF></rdf:RDF>");
        state.sandbox.stub(ResourceMap, "fromXml").returns({
          getMemberPids: () => [],
        });

        await resolver.fetchResourceMap("resource_map_1");

        sinon.assert.calledOnceWithExactly(download, "resource_map_1", {
          responseType: "text",
          timeoutMs: 45000,
          signal: undefined,
        });
        const service = download.firstCall.thisValue;
        service.readBaseUrl.should.equal("https://cn.example.org/resolve");
        service.resolveServiceUrl.should.equal(
          "https://cn.example.org/resolve",
        );
        service.locationResolver.should.exist;
      });

      it("passes configured services when parsing a downloaded Resource Map", async () => {
        const originalMetacatUI = globalThis.MetacatUI;
        const resolveServiceUrl = "https://cn.example.org/cn/v2/resolve";
        const objectServiceUrl = "https://mn.example.org/mn/v2/object";
        const objectService = {
          download: state.sandbox.stub().resolves("<rdf:RDF></rdf:RDF>"),
        };
        const resolver = new ResourceMapResolver({
          objectService,
          metaServiceUrl: "https://cn.example.org/cn/v2/meta",
          resolveServiceUrl,
          objectServiceUrl,
        });
        const fromXml = state.sandbox.stub(ResourceMap, "fromXml").returns({
          getMemberPids: () => [],
        });

        globalThis.MetacatUI = {
          appModel: {
            get() {
              throw new Error("ResourceMapResolver read application globals");
            },
          },
        };
        let result;
        try {
          result = await resolver.fetchResourceMap("resource_map_1", {
            timeoutMs: 0,
          });
        } finally {
          globalThis.MetacatUI = originalMetacatUI;
        }

        sinon.assert.calledOnceWithExactly(
          objectService.download,
          "resource_map_1",
          {
            responseType: "text",
            timeoutMs: 0,
            signal: undefined,
          },
        );
        result.status.should.equal(200);
        sinon.assert.calledOnceWithExactly(
          fromXml,
          "resource_map_1",
          "<rdf:RDF></rdf:RDF>",
          { resolveServiceUrl, objectServiceUrl },
        );
      });

      it("preserves structured ownership conflicts from verification fetches", async () => {
        const issues = [
          {
            code: "ambiguousResourceMapRoot",
            severity: "error",
            reason: "ambiguous",
          },
        ];
        const conflict = Object.assign(new Error("ambiguous owner"), {
          issues,
        });
        state.sandbox
          .stub(ObjectService.prototype, "download")
          .resolves("<rdf:RDF></rdf:RDF>");
        state.sandbox.stub(ResourceMap, "fromXml").throws(conflict);

        let caught = null;
        try {
          await state.rmr.fetchResourceMap("resource_map_1");
        } catch (error) {
          caught = error;
        }

        caught.should.equal(conflict);
        caught.issues.should.equal(issues);
      });
    });

    describe("trackMissingResourceMap()", () => {
      it("sends one PID-only analytics event", () => {
        const { sandbox, rmr } = state;
        const trackCustomEvent = sandbox.stub();
        rmr.eventLog.analyticsModel = { trackCustomEvent };

        rmr.trackMissingResourceMap("meta.1");

        sinon.assert.calledOnceWithExactly(
          trackCustomEvent,
          "resource_map_missing",
          { pid: "meta.1" },
        );
      });
    });

    describe("checkStorage()", () => {
      it("resolves with a resMap value when storage contains a mapping", async () => {
        const { sandbox, rmr } = state;
        sandbox.stub(rmr.storage, "getItem").resolves("rm_pid_123");
        const result = await rmr.checkStorage("obj_pid_123");
        result.should.equal("rm_pid_123");
      });

      it("resolves with null when storage has no mapping", async () => {
        const { sandbox, rmr } = state;
        sandbox.stub(rmr.storage, "getItem").resolves(null);
        const result = await rmr.checkStorage("obj_pid_456");
        should.equal(result, null);
      });
    });

    describe("guessPid()", () => {
      it("returns the guessed PID and fetch status when the map contains the PID", async () => {
        const { sandbox, rmr } = state;
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: true, fetchStatus: 200 });

        const guessed = await rmr.guessPid("myObjPid");
        guessed.should.deep.equal({
          rm: "resource_map_myObjPid",
          fetchStatus: 200,
        });
        rmr.verify.calledOnceWith("resource_map_myObjPid", "myObjPid").should.be
          .true;
      });

      it("reports the fetch status when the guessed map is missing", async () => {
        const { sandbox, rmr } = state;
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: false, fetchStatus: 404 });

        const guessed = await rmr.guessPid("anotherPid");
        guessed.should.deep.equal({ rm: null, fetchStatus: 404 });
      });
    });

    describe("status()", () => {
      it("stores the obj-resMap pair when resMap is provided", () => {
        const { sandbox, rmr } = state;
        sandbox.stub(rmr, "addToStorage").resolves();
        sandbox.stub(rmr, "log").returns({ events: [] });
        sandbox.stub(rmr.events, "trigger");

        const result = rmr.status("obj123", "foundAndValid", "rm123");
        result.success.should.be.true;
        rmr.addToStorage.calledOnceWithExactly("obj123", "rm123").should.be
          .true;
        rmr.events.trigger.calledTwice.should.be.true;
        rmr.events.trigger.firstCall.args[0].should.equal("update");
        rmr.events.trigger.secondCall.args[0].should.equal("update:obj123");
      });

      it("does not store when resMap is null", () => {
        const { sandbox, rmr } = state;
        sandbox.stub(rmr, "addToStorage").resolves();
        sandbox.stub(rmr, "log").returns({ events: [] });
        sandbox.stub(rmr.events, "trigger");

        const result = rmr.status("obj999", "allMiss", null);
        result.success.should.be.false;
        rmr.addToStorage.called.should.be.false;
      });

      it("derives failure flags from the current status metadata", () => {
        const { rmr } = state;
        rmr.eventLog.setConsoleLogLevel(false);
        rmr.status("obj999", "priorMiss", null, {
          unauthorized: true,
          rms: ["rm.old.1", "rm.old.2"],
        });

        const ordinaryMiss = rmr.status("obj999", "allMiss", null, {
          rms: [],
        });
        should.equal(ordinaryMiss.unauthorized, undefined);
        should.equal(ordinaryMiss.multipleRMs, undefined);

        const qualifiedMiss = rmr.status("obj123", "allMiss", null, {
          unauthorized: true,
          rms: ["rm.1", "rm.2"],
        });
        qualifiedMiss.unauthorized.should.equal(true);
        qualifiedMiss.multipleRMs.should.equal(true);
      });

      it("does not carry an earlier authorization failure into a success", () => {
        const { sandbox, rmr } = state;
        rmr.eventLog.setConsoleLogLevel(false);
        sandbox.stub(rmr, "addToStorage").resolves();
        rmr.status("obj123", "unauthorized", null, {
          unauthorized: true,
        });

        const result = rmr.status(
          "obj123",
          "foundAndValid",
          "resource_map_obj123",
          { source: "index" },
        );

        result.success.should.equal(true);
        should.equal(result.unauthorized, undefined);
      });

      it("logs addToStorage failures without throwing", async () => {
        const { sandbox, rmr } = state;
        const persistError = new Error("persist failed");
        sandbox.stub(rmr, "addToStorage").rejects(persistError);
        sandbox.stub(rmr, "log").returns({ events: [] });
        sandbox.stub(rmr.events, "trigger");
        const logStub = sandbox.stub(rmr.eventLog, "consoleLog");

        rmr.status("obj123", "foundAndValid", "rm123");
        await Promise.resolve();

        logStub.calledOnce.should.be.true;
        logStub.firstCall.args[0].should.match(/Failed to persist RM/);
        logStub.firstCall.args[3].should.equal(persistError);
      });
    });

    describe("resolve() control-flow", () => {
      const stubIndexMatch = (sandbox, rm) =>
        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          pid: "meta.1",
          rm,
          meta: { isMetadata: true, rms: [rm] },
        });

      const stubStorage = (sandbox, rmr, initialRM) => {
        const storage = { rm: initialRM, writes: [] };
        sandbox.stub(rmr.storage, "getItem").callsFake(async () => storage.rm);
        sandbox.stub(rmr.storage, "setItem").callsFake(async (_pid, rm) => {
          storage.rm = rm;
          storage.writes.push(rm);
          return rm;
        });
        return storage;
      };

      const stubRM1ToRM2 = (sandbox, rmr, inaccessiblePid = null) => {
        sandbox.stub(rmr, "getSysMeta").callsFake(async (pid) => {
          if (pid === inaccessiblePid) {
            throw Object.assign(new Error("private"), { status: 401 });
          }
          return new SysMeta({ identifier: pid });
        });
        sandbox
          .stub(rmr.versionTracker, "checkPidsInSameVersionChain")
          .resolves({
            sameChain: true,
            chain: ["rm.1", "rm.2"],
            newestPid: "rm.2",
          });
      };

      it("publishes the initial index result before resolving multiple resource maps", async () => {
        const { sandbox, rmr } = state;
        const indexMeta = {
          isMetadata: true,
          indexMatch: {
            id: "meta.1",
            formatType: "METADATA",
            title: "Early title",
          },
          rms: ["rm.1", "rm.2"],
        };
        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: indexMeta });
        let finishMultiRMCheck;
        sandbox.stub(rmr, "multiRMCheck").returns(
          new Promise((resolve) => {
            finishMultiRMCheck = resolve;
          }),
        );
        const events = [];
        rmr.events.on("update:meta.1", (event) => events.push(event));

        const resolving = rmr.resolve("meta.1");
        await Promise.resolve();
        await Promise.resolve();

        events.should.have.length(1);
        events[0].status.should.equal("Index search complete");
        should.equal(events[0].rm, null);
        events[0].meta.indexMatch.title.should.equal("Early title");
        events[0].meta.isMetadata.should.equal(true);

        finishMultiRMCheck({ rm: null, meta: {} });
        await resolving;
      });

      it("publishes an index error before continuing resolution", async () => {
        const { sandbox, rmr } = state;
        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .rejects(new Error("index unavailable"));
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox.stub(rmr, "walkSysmeta").resolves({ rm: null, meta: {} });
        sandbox.stub(rmr, "guessPid").resolves({ rm: null, fetchStatus: 404 });
        sandbox.stub(rmr.eventLog, "consoleLog");
        const events = [];
        rmr.events.on("update:meta.1", (event) => events.push(event));

        await rmr.resolve("meta.1");

        events[0].status.should.equal("Index search complete");
        events[0].meta.indexError.should.equal(true);
        events[0].meta.error.should.equal("index unavailable");
      });

      it("returns immediately on an index match", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: "rmFromIndex", meta: {} });
        sandbox.stub(rmr, "status").callsFake((pid, status, rm) => ({
          success: true,
          pid,
          rm,
        }));

        const result = await rmr.resolve("objPid");
        result.should.deep.equal({
          success: true,
          pid: "objPid",
          rm: "rmFromIndex",
        });

        ResourceMapResolver.searchIndex.calledOnce.should.be.true;
      });

      it("keeps a newer cached Resource Map when the index is stale", async () => {
        const { sandbox, rmr } = state;
        const storage = stubStorage(sandbox, rmr, "rm.2");
        stubIndexMatch(sandbox, "rm.1");
        stubRM1ToRM2(sandbox, rmr);
        sandbox.stub(rmr, "fetchResourceMap").resolves({
          model: { getMemberPids: () => ["meta.1"] },
          status: 200,
        });

        const result = await rmr.resolve("meta.1");

        result.rm.should.equal("rm.2");
        storage.rm.should.equal("rm.2");
        storage.writes.should.deep.equal(["rm.2"]);
      });

      it("rejects a newer cached Resource Map that omits the requested PID", async () => {
        const { sandbox, rmr } = state;
        const storage = stubStorage(sandbox, rmr, "rm.2");
        stubIndexMatch(sandbox, "rm.1");
        stubRM1ToRM2(sandbox, rmr);
        sandbox.stub(rmr, "fetchResourceMap").resolves({
          model: { getMemberPids: () => ["meta.2"] },
          status: 200,
        });

        const result = await rmr.resolve("meta.1");

        result.rm.should.equal("rm.1");
        storage.rm.should.equal("rm.1");
        storage.writes.should.deep.equal(["rm.1"]);
      });

      it("does not replace a newer indexed Resource Map with an older cache", async () => {
        const { sandbox, rmr } = state;
        const storage = stubStorage(sandbox, rmr, "rm.1");
        stubIndexMatch(sandbox, "rm.2");
        stubRM1ToRM2(sandbox, rmr, "rm.2");
        sandbox.stub(rmr, "fetchResourceMap").resolves({
          model: { getMemberPids: () => ["meta.1"] },
          status: 200,
        });

        const result = await rmr.resolve("meta.1");

        result.rm.should.equal("rm.2");
        storage.rm.should.equal("rm.2");
        storage.writes.should.deep.equal(["rm.2"]);
      });

      it("continues resolution when index search throws", async () => {
        const { sandbox, rmr } = state;
        const indexError = new Error("index unavailable");
        sandbox.stub(ResourceMapResolver, "searchIndex").rejects(indexError);
        sandbox.stub(rmr, "checkStorage").resolves("rmFromStorage");
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: true, fetchStatus: 200 });
        const statusStub = sandbox
          .stub(rmr, "status")
          .callsFake((pid, _s, rm) => ({
            success: !!rm,
            pid,
            rm,
          }));
        const logStub = sandbox.stub(rmr.eventLog, "consoleLog");

        const result = await rmr.resolve("objPid");
        result.should.deep.equal({
          success: true,
          pid: "objPid",
          rm: "rmFromStorage",
        });

        logStub.calledOnce.should.be.true;
        statusStub.firstCall.args[3].indexError.should.equal(true);
        statusStub.firstCall.args[3].error.should.equal("index unavailable");
      });

      it("delegates to resolveFromSeriesId when the pid is a SID", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: true } });
        sandbox.stub(rmr, "status").returns({});
        sandbox
          .stub(rmr, "resolveFromSeriesId")
          .resolves({ success: true, pid: "sid123", rm: "rmSid123" });

        const result = await rmr.resolve("sid123");
        result.should.deep.equal({
          success: true,
          pid: "sid123",
          rm: "rmSid123",
        });

        rmr.resolveFromSeriesId.calledOnceWith("sid123").should.be.true;
      });

      it("checks storage when index search returns no resMap", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: false } });
        sandbox.stub(rmr, "checkStorage").resolves("rmFromStorage");
        sandbox
          .stub(rmr, "status")
          .returns({ success: true, rm: "rmFromStorage" });
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: true, fetchStatus: 200 });

        const result = await rmr.resolve("objPid");
        result.should.deep.equal({
          success: true,
          rm: "rmFromStorage",
        });

        rmr.checkStorage.calledOnceWithExactly("objPid").should.be.true;
      });

      it("walks sysmeta when storage check returns no resMap", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: false } });
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox
          .stub(rmr, "walkSysmeta")
          .resolves({ rm: "rmFromSysmeta", meta: {} });
        sandbox
          .stub(rmr, "status")
          .returns({ success: true, rm: "rmFromSysmeta" });
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: true, fetchStatus: 200 });

        const result = await rmr.resolve("objPid");
        result.should.deep.equal({
          success: true,
          rm: "rmFromSysmeta",
        });

        rmr.walkSysmeta.calledOnceWith("objPid").should.be.true;
      });

      it("walks sysmeta when the storage check fails", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: false } });
        sandbox.stub(rmr, "checkStorage").rejects(new Error("storage failed"));
        sandbox
          .stub(rmr, "walkSysmeta")
          .resolves({ rm: "rmFromSysmeta", meta: {} });
        sandbox
          .stub(rmr, "status")
          .returns({ success: true, rm: "rmFromSysmeta" });
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: true, fetchStatus: 200 });
        const logStub = sandbox.stub(rmr.eventLog, "consoleLog");

        const result = await rmr.resolve("objPid");

        result.should.deep.equal({
          success: true,
          rm: "rmFromSysmeta",
        });
        rmr.walkSysmeta.calledOnceWith("objPid").should.be.true;
        logStub.calledOnce.should.be.true;
      });

      it("guesses PID when sysmeta walk returns no resMap", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: false } });
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox.stub(rmr, "walkSysmeta").resolves({ rm: null, meta: {} });
        sandbox
          .stub(rmr, "guessPid")
          .resolves({ rm: "guessedRM", fetchStatus: 200 });
        sandbox.stub(rmr, "status").returns({ success: true, rm: "guessedRM" });

        const result = await rmr.resolve("objPid");
        result.should.deep.equal({
          success: true,
          rm: "guessedRM",
        });

        rmr.guessPid.calledOnceWith("objPid").should.be.true;
      });

      it("returns allMiss when no resMap is found", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: false } });
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox.stub(rmr, "walkSysmeta").resolves({ rm: null, meta: {} });
        sandbox.stub(rmr, "guessPid").resolves({ rm: null, fetchStatus: 404 });
        sandbox.stub(rmr, "status").returns({ success: false, rm: null });

        const result = await rmr.resolve("objPid");
        result.should.deep.equal({
          success: false,
          rm: null,
        });

        ResourceMapResolver.searchIndex.calledOnceWith("objPid").should.be.true;
        rmr.checkStorage.calledOnceWithExactly("objPid").should.be.true;
        rmr.walkSysmeta.calledOnceWith("objPid").should.be.true;
        rmr.guessPid.calledOnceWith("objPid").should.be.true;
      });

      it("returns unauthorized when sysmeta walk reports 401", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: null, meta: { isSid: false } });
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox
          .stub(rmr, "walkSysmeta")
          .resolves({ rm: null, meta: { unauthorized: true } });
        sandbox.stub(rmr, "status").returns({ success: false, rm: null });

        const result = await rmr.resolve("objPid");
        result.success.should.equal(false);

        rmr.walkSysmeta.calledOnceWith("objPid").should.be.true;
      });

      it("accepts a multi-map winner that contains the requested PID", async () => {
        const { sandbox, rmr } = state;
        const options = { timeoutMs: 1234 };
        const events = [];

        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          rm: null,
          meta: { isData: true, rms: ["rm.1", "rm.2"] },
        });
        sandbox.stub(rmr, "multiRMCheck").resolves({
          rm: "rm.2",
          meta: {
            resourceMapDates: {
              "rm.1": "2021-02-09T18:15:00.000Z",
              "rm.2": "2021-02-09T18:20:00.000Z",
            },
          },
        });
        const checkResourceMapMembership = sandbox
          .stub(rmr, "checkResourceMapMembership")
          .resolves({
            isMember: true,
            memberPids: ["data.1"],
            fetchStatus: 200,
          });
        const addToStorage = sandbox.stub(rmr, "addToStorage").resolves();
        rmr.events.on("update:data.1", (event) => events.push(event));

        const result = await rmr.resolve("data.1", options);

        result.success.should.equal(true);
        result.rm.should.equal("rm.2");
        result.meta.multipleRMsResolvedToSingleRoot.should.equal(true);
        sinon.assert.calledOnceWithExactly(
          checkResourceMapMembership,
          "rm.2",
          "data.1",
          options,
        );
        events[events.length - 1].status.should.equal(
          ResourceMapResolver.STATUS.multiRMMatch,
        );
        sinon.assert.calledOnceWithExactly(addToStorage, "data.1", "rm.2");
      });

      it("rejects a multi-map winner that omits the requested PID", async () => {
        const { sandbox, rmr } = state;
        const events = [];

        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          rm: null,
          meta: { isData: true, rms: ["rm.1", "rm.2"] },
        });
        sandbox.stub(rmr, "multiRMCheck").resolves({
          rm: "rm.2",
          meta: {
            resourceMapDates: {
              "rm.1": "2021-02-09T18:15:00.000Z",
              "rm.2": "2021-02-09T18:20:00.000Z",
            },
          },
        });
        sandbox.stub(rmr, "checkResourceMapMembership").resolves({
          isMember: false,
          memberPids: ["data.2"],
          fetchStatus: 200,
        });
        const addToStorage = sandbox.stub(rmr, "addToStorage").resolves();
        const checkStorage = sandbox.stub(rmr, "checkStorage").resolves(null);
        const walkSysmeta = sandbox
          .stub(rmr, "walkSysmeta")
          .resolves({ rm: null, meta: {} });
        const guessPid = sandbox
          .stub(rmr, "guessPid")
          .resolves({ rm: null, fetchStatus: 404 });
        rmr.events.on("update:data.1", (event) => events.push(event));

        const result = await rmr.resolve("data.1");

        result.success.should.equal(false);
        result.should.not.have.property("rm");
        result.multipleRMs.should.equal(true);
        result.meta.rms.should.deep.equal(["rm.1", "rm.2"]);
        result.meta.resourceMapDates.should.deep.equal({
          "rm.1": "2021-02-09T18:15:00.000Z",
          "rm.2": "2021-02-09T18:20:00.000Z",
        });
        result.meta.should.not.have.property("multipleRMsResolvedToSingleRoot");
        events[events.length - 1].status.should.equal(
          ResourceMapResolver.STATUS.multiRMMiss,
        );
        sinon.assert.notCalled(addToStorage);
        sinon.assert.notCalled(checkStorage);
        sinon.assert.notCalled(walkSysmeta);
        sinon.assert.notCalled(guessPid);
      });

      it("reuses a failed isDocumentedBy verification for the multi-map winner", async () => {
        const { sandbox, rmr } = state;
        const options = { timeoutMs: 1234 };
        const events = [];

        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          rm: null,
          meta: {
            isData: true,
            rms: ["rm.1"],
            isDocumentedBy: ["meta.1"],
          },
        });
        sandbox.stub(rmr, "resolveFromMetadataPids").resolves({
          rm: "rm.2",
          meta: { rms: ["rm.2"] },
        });
        const verify = sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: false, fetchStatus: 200 });
        sandbox.stub(rmr, "multiRMCheck").resolves({
          rm: "rm.2",
          meta: {
            resourceMapDates: {
              "rm.1": "2021-02-09T18:15:00.000Z",
              "rm.2": "2021-02-09T18:20:00.000Z",
            },
          },
        });
        const checkResourceMapMembership = sandbox.stub(
          rmr,
          "checkResourceMapMembership",
        );
        const addToStorage = sandbox.stub(rmr, "addToStorage").resolves();
        rmr.events.on("update:data.1", (event) => events.push(event));

        const result = await rmr.resolve("data.1", options);

        result.success.should.equal(false);
        result.should.not.have.property("rm");
        result.multipleRMs.should.equal(true);
        result.meta.rms.should.deep.equal(["rm.1", "rm.2"]);
        sinon.assert.calledOnceWithExactly(verify, "rm.2", "data.1", options);
        sinon.assert.notCalled(checkResourceMapMembership);
        events[events.length - 1].status.should.equal(
          ResourceMapResolver.STATUS.multiRMMiss,
        );
        sinon.assert.notCalled(addToStorage);
      });

      it("keeps a directly requested Resource Map exact for viewing", async () => {
        const { sandbox, rmr } = state;
        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          rm: "rm.old",
          meta: { isResourceMap: true },
        });
        const checkStorage = sandbox
          .stub(rmr, "checkStorage")
          .resolves("rm.new");
        sandbox.stub(rmr, "addToStorage").resolves();

        const result = await rmr.resolve("rm.old");

        result.rm.should.equal("rm.old");
        sinon.assert.notCalled(checkStorage);
      });

      it("returns unrelated Resource Maps for user selection without falling back", async () => {
        const { sandbox, rmr } = state;

        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          rm: null,
          meta: { isSid: false, rms: ["rm1", "rm2"] },
        });
        sandbox.stub(rmr, "multiRMCheck").resolves({
          rm: null,
          meta: {
            multipleRMsNotVersions: true,
            resourceMapDates: {
              rm1: "2021-02-09T18:15:00.000Z",
              rm2: "2021-02-09T18:20:00.000Z",
            },
          },
        });
        const checkStorage = sandbox.stub(rmr, "checkStorage").resolves(null);
        const walkSysmeta = sandbox
          .stub(rmr, "walkSysmeta")
          .resolves({ rm: null, meta: {} });
        const guessPid = sandbox
          .stub(rmr, "guessPid")
          .resolves({ rm: null, fetchStatus: 404 });

        const result = await rmr.resolve("objPid");

        result.multipleRMs.should.equal(true);
        result.meta.resourceMapDates.should.deep.equal({
          rm1: "2021-02-09T18:15:00.000Z",
          rm2: "2021-02-09T18:20:00.000Z",
        });
        sinon.assert.notCalled(checkStorage);
        sinon.assert.notCalled(walkSysmeta);
        sinon.assert.notCalled(guessPid);
      });

      it("resolves a data PID via metadata links from isDocumentedBy", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .onCall(0)
          .resolves({
            rm: null,
            meta: {
              isSid: false,
              isData: true,
              isDocumentedBy: ["meta.1"],
              rms: [],
            },
          })
          .onCall(1)
          .resolves({
            rm: "rm.fromMeta",
            meta: {
              isSid: false,
              rms: ["rm.fromMeta"],
            },
          });

        sandbox.stub(rmr, "reducePidsToLatest").resolves(["meta.1"]);
        sandbox.stub(rmr, "status").callsFake((pid, _status, rm) => ({
          success: !!rm,
          pid,
          rm: rm || null,
        }));
        sandbox
          .stub(rmr, "verify")
          .resolves({ isMember: true, fetchStatus: 200 });

        const result = await rmr.resolve("data.1");
        result.should.deep.equal({
          success: true,
          pid: "data.1",
          rm: "rm.fromMeta",
        });

        ResourceMapResolver.searchIndex.firstCall.args[0].should.equal(
          "data.1",
        );
        ResourceMapResolver.searchIndex.secondCall.args[0].should.equal(
          "meta.1",
        );
      });

      it("preserves direct RM candidates when metadata lookup finds none", async () => {
        const { sandbox, rmr } = state;
        sandbox.stub(ResourceMapResolver, "searchIndex").resolves({
          rm: null,
          meta: {
            isData: true,
            isDocumentedBy: ["meta.1"],
            rms: ["rm.1", "rm.2"],
          },
        });
        sandbox.stub(rmr, "resolveFromMetadataPids").resolves({
          rm: null,
          meta: { rms: [] },
        });
        sandbox.stub(rmr, "multiRMCheck").resolves({
          rm: "rm.2",
          meta: {},
        });
        sandbox.stub(rmr, "checkResourceMapMembership").resolves({
          isMember: true,
          memberPids: ["data.1"],
          fetchStatus: 200,
        });
        sandbox.stub(rmr, "status").returns({ success: true, rm: "rm.2" });

        const result = await rmr.resolve("data.1");

        result.rm.should.equal("rm.2");
        rmr.multiRMCheck.calledOnceWithExactly(["rm.1", "rm.2"], {}).should.be
          .true;
      });

      it("stops self-documentation cycles", async () => {
        const { sandbox, rmr } = state;
        const searchIndex = sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({
            rm: null,
            meta: {
              isData: true,
              isDocumentedBy: ["data.1"],
              rms: ["rm.1", "rm.2"],
            },
          });
        sandbox.stub(rmr, "reducePidsToLatest").resolves(["data.1"]);
        sandbox.stub(rmr, "multiRMCheck").resolves({
          rm: "rm.2",
          meta: {},
        });
        sandbox.stub(rmr, "checkResourceMapMembership").resolves({
          isMember: true,
          memberPids: ["data.1"],
          fetchStatus: 200,
        });
        sandbox.stub(rmr, "addToStorage").resolves();

        const result = await rmr.resolve("data.1");

        result.rm.should.equal("rm.2");
        searchIndex.callCount.should.equal(1);
        result.log.events
          .some(({ meta }) => meta?.resolutionCycle)
          .should.equal(true);
      });

      it("stops cycles across two metadata PIDs", async () => {
        const { sandbox, rmr } = state;
        const searchIndex = sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .callsFake(async (pid) => ({
            rm: null,
            meta: {
              isData: true,
              isDocumentedBy: [pid === "meta.1" ? "meta.2" : "meta.1"],
              rms: [],
            },
          }));
        sandbox.stub(rmr, "reducePidsToLatest").callsFake(async (pids) => pids);
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox.stub(rmr, "walkSysmeta").resolves({ rm: null, meta: {} });
        sandbox.stub(rmr, "guessPid").resolves({ rm: null, fetchStatus: 404 });

        const result = await rmr.resolve("meta.1");

        result.success.should.equal(false);
        searchIndex.callCount.should.equal(2);
        result.log.events
          .some(
            ({ meta }) => meta?.resolutionCycle && meta.cyclePid === "meta.1",
          )
          .should.equal(true);
      });
    });

    describe("metadata PID resolution", () => {
      it("retains nested ambiguous RM candidates", async () => {
        const { sandbox, rmr } = state;
        sandbox.stub(rmr, "reducePidsToLatest").resolves(["meta.1"]);
        sandbox.stub(rmr, "resolve").resolves({
          rm: "rm.1",
          meta: { rms: ["rm.1", "rm.2"] },
        });

        const result = await rmr.resolveFromMetadataPids(["meta.1"]);

        should.equal(result.rm, null);
        result.meta.rms.should.deep.equal(["rm.1", "rm.2"]);
      });

      it("keeps selected PIDs when a later version-chain lookup fails", async () => {
        const { sandbox, rmr } = state;
        sandbox
          .stub(rmr.versionTracker, "checkPidsInSameVersionChain")
          .onFirstCall()
          .resolves({
            sameChain: false,
            chain: ["meta.1"],
            newestPid: "meta.1.latest",
          })
          .onSecondCall()
          .rejects(new Error("version lookup failed"));

        const result = await rmr.reducePidsToLatest([
          "meta.1",
          "meta.2",
          "meta.3",
        ]);

        result.should.deep.equal(["meta.1.latest", "meta.2", "meta.3"]);
      });
    });

    describe("metadata only resolution", () => {
      const metadataPid = "meta.2";
      const earlierPid = "meta.1";
      const seriesId = "meta.series";
      const metadata = {
        id: metadataPid,
        seriesId,
        formatType: "METADATA",
      };
      let query;

      beforeEach(() => {
        const { sandbox, rmr } = state;
        query = sandbox.stub(QueryService, "queryWithFetch");
        query
          .withArgs(sinon.match({ q: QueryService.buildIdQuery(metadataPid) }))
          .resolves({
            response: { docs: [metadata] },
          });
        sandbox.stub(rmr, "checkStorage").resolves(null);
        sandbox.stub(rmr.versionTracker, "getPrev").resolves(null);
        sandbox.stub(rmr, "fetchResourceMap").resolves({
          model: null,
          status: 404,
        });
      });

      it("marks indexed metadata with no resource map as metadata-only", async () => {
        const result = await state.rmr.resolve(metadataPid);

        expect(result.success).to.equal(false);
        expect(result.meta.metadataOnly).to.equal(true);
      });

      it("uses the metadata PID when the route contains a series ID", async () => {
        const { sandbox, rmr } = state;
        query
          .withArgs(sinon.match({ q: QueryService.buildIdQuery(seriesId) }))
          .resolves({
            response: { docs: [metadata] },
          });
        sandbox
          .stub(rmr, "getPidForSid")
          .withArgs(seriesId)
          .resolves(metadataPid);

        const result = await rmr.resolve(seriesId);

        expect(result.pid).to.equal(metadataPid);
        expect(result.meta.metadataOnly).to.equal(true);
      });

      it("marks metadata-only when earlier versions have no map and the guessed map omits the PID", async () => {
        const { rmr } = state;
        rmr.versionTracker.getPrev.withArgs(metadataPid).resolves(earlierPid);
        query
          .withArgs(sinon.match({ q: QueryService.buildIdQuery(earlierPid) }))
          .resolves({
            response: { docs: [{ id: earlierPid, formatType: "METADATA" }] },
          });
        rmr.fetchResourceMap.resolves({
          model: { getMemberPids: () => ["unrelated.1"] },
          status: 200,
        });

        const result = await rmr.resolve(metadataPid);

        expect(result.meta.metadataOnly).to.equal(true);
      });

      [403, 500].forEach((status) => {
        it(`leaves metadata-only unconfirmed when the guessed map fetch returns ${status}`, async () => {
          const { rmr } = state;
          rmr.fetchResourceMap.resolves({ model: null, status });

          const result = await rmr.resolve(metadataPid);

          expect(result.meta.metadataOnly).not.to.equal(true);
        });
      });

      it("leaves metadata-only unconfirmed when the storage lookup fails", async () => {
        const { rmr } = state;
        rmr.checkStorage.rejects(new Error("storage unavailable"));

        const result = await rmr.resolve(metadataPid);

        expect(result.meta.metadataOnly).not.to.equal(true);
      });

      it("leaves metadata-only unconfirmed when a cached map cannot be fetched", async () => {
        const { rmr } = state;
        rmr.checkStorage.resolves("rm.cached");

        const result = await rmr.resolve(metadataPid);

        expect(result.meta.metadataOnly).not.to.equal(true);
      });

      it("leaves metadata-only unconfirmed when the version lookup fails", async () => {
        const { rmr } = state;
        rmr.versionTracker.getPrev.rejects(new Error("network timeout"));

        const result = await rmr.resolve(metadataPid);

        expect(result.meta.metadataOnly).not.to.equal(true);
      });

      [
        { label: "is missing from the index", docs: [] },
        {
          label: "has multiple candidate maps",
          docs: [{ id: earlierPid, resourceMap: ["rm.1", "rm.2"] }],
        },
      ].forEach(({ label, docs }) => {
        it(`leaves metadata-only unconfirmed when the earlier PID ${label}`, async () => {
          const { rmr } = state;
          rmr.versionTracker.getPrev.withArgs(metadataPid).resolves(earlierPid);
          query
            .withArgs(sinon.match({ q: QueryService.buildIdQuery(earlierPid) }))
            .resolves({ response: { docs } });

          const result = await rmr.resolve(metadataPid);

          expect(result.meta.metadataOnly).not.to.equal(true);
        });
      });
    });

    describe("walkSysmeta()", () => {
      it("returns gracefully when prior-version index lookup throws", async () => {
        const { sandbox, rmr } = state;
        const indexError = new Error("solr down");
        sandbox
          .stub(rmr.versionTracker, "getPrev")
          .onFirstCall()
          .resolves("pid.0");
        sandbox.stub(ResourceMapResolver, "searchIndex").rejects(indexError);
        const logStub = sandbox.stub(rmr.eventLog, "consoleLog");

        const result = await rmr.walkSysmeta("pid.1");

        should.equal(result.rm, null);
        result.meta.stepsBack.should.equal(1);
        result.meta.indexError.should.equal(true);
        result.meta.error.should.equal("solr down");
        result.meta.pastPids.should.deep.equal(["pid.0"]);
        logStub.calledOnce.should.be.true;
      });

      it("returns gracefully when the forward walk errors transiently", async () => {
        const { sandbox, rmr } = state;
        // Backward walk finds an old RM one step back...
        sandbox.stub(rmr.versionTracker, "getPrev").resolves("pid.0");
        sandbox
          .stub(ResourceMapResolver, "searchIndex")
          .resolves({ rm: "rm.old" });
        // ...but walking forward to the current RM hits a transient 500.
        const transientError = new Error("sysmeta 500");
        transientError.status = 500;
        sandbox.stub(rmr.versionTracker, "getNth").rejects(transientError);
        const logStub = sandbox.stub(rmr.eventLog, "consoleLog");

        const result = await rmr.walkSysmeta("pid.1");

        // No hard rejection: returns null so resolve() can fall through to
        // the guess strategy, and the error is recorded, not thrown.
        should.equal(result.rm, null);
        result.meta.stepsBack.should.equal(1);
        result.meta.errors.should.deep.equal([500]);
        should.equal(result.meta.unauthorized, undefined);
        logStub.calledOnce.should.be.true;
      });
    });

    describe("checkResourceMapMembership()", () => {
      it("reports fetched membership without publishing a status", async () => {
        const { sandbox, rmr } = state;
        const updates = [];
        rmr.events.on("update", (event) => updates.push(event));
        sandbox.stub(rmr, "fetchResourceMap").resolves({
          model: { getMemberPids: () => ["meta.1", "data.1"] },
          status: 200,
        });

        const result = await rmr.checkResourceMapMembership("rm.1", "meta.1");

        result.should.deep.equal({
          isMember: true,
          memberPids: ["meta.1", "data.1"],
          fetchStatus: 200,
        });
        updates.should.be.empty;
      });
    });

    describe("verify()", () => {
      it("reports membership and fetch status when the map contains the PID", async () => {
        const { sandbox, rmr } = state;
        const model = { getMemberPids: () => ["pidTrue"] };

        sandbox.stub(rmr, "fetchResourceMap").resolves({ model, status: 200 });
        sandbox.stub(rmr, "status"); // we just assert it was called

        const result = await rmr.verify("rm123", "pidTrue");
        result.should.deep.equal({ isMember: true, fetchStatus: 200 });

        rmr.fetchResourceMap.calledOnceWith("rm123").should.be.true;
        rmr.status.calledOnce.should.be.true;
      });

      it("reports a nonmember when the map leaves out the PID", async () => {
        const { sandbox, rmr } = state;
        const model = { getMemberPids: () => [] };

        sandbox.stub(rmr, "fetchResourceMap").resolves({ model, status: 200 });
        sandbox.stub(rmr, "status");

        const result = await rmr.verify("rm123", "missingPid");
        result.should.deep.equal({ isMember: false, fetchStatus: 200 });

        rmr.status.calledOnce.should.be.true;
      });

      it("requires the input PID when validating RM membership", async () => {
        const { sandbox, rmr } = state;
        const model = { getMemberPids: () => ["meta.2"] };

        sandbox.stub(rmr, "fetchResourceMap").resolves({ model, status: 200 });
        sandbox.stub(rmr, "status");

        const result = await rmr.verify("rm123", "data.1");
        result.isMember.should.be.false;

        rmr.status.calledOnce.should.be.true;
        should.not.exist(rmr.status.firstCall.args[3].matchedPid);
      });
    });

    describe("multiRMCheck()", () => {
      const stubCandidateSysMeta = (sandbox, rmr, dates = {}) =>
        sandbox.stub(rmr, "getSysMeta").callsFake(async (pid) => ({
          identifier: pid,
          dateUploaded: dates[pid] || null,
        }));

      const stubVersionHistory = (
        sandbox,
        rmr,
        records,
        inaccessiblePid,
        status,
      ) => {
        sandbox.stub(rmr.versionTracker, "sysMetaIsCached").resolves(false);
        sandbox
          .stub(rmr.versionTracker, "getSysMeta")
          .callsFake(async (pid) => {
            if (pid === inaccessiblePid) {
              throw Object.assign(new Error("inaccessible"), { status });
            }
            if (!records[pid]) throw new Error(`Unexpected PID ${pid}`);
            return records[pid];
          });
      };

      [401, 403].forEach((status) => {
        it(`resolves the latest candidate when older history returns ${status}`, async () => {
          const { sandbox, rmr } = state;
          stubVersionHistory(
            sandbox,
            rmr,
            {
              rm1: {
                identifier: "rm1",
                obsoletes: "private-old",
                obsoletedBy: "rm2",
              },
              rm2: {
                identifier: "rm2",
                obsoletes: "rm1",
                obsoletedBy: null,
              },
            },
            "private-old",
            status,
          );

          const result = await rmr.multiRMCheck(["rm1", "rm2"]);

          result.should.deep.equal({
            rm: "rm2",
            meta: {
              resourceMapDates: {
                rm1: null,
                rm2: null,
              },
            },
          });
        });
      });

      it("flags RMs that are not versions of each other", async () => {
        const { sandbox, rmr } = state;
        stubCandidateSysMeta(sandbox, rmr, {
          rmA: "2021-02-09T18:15:00.000Z",
          rmC: "2021-02-09T18:20:00.000Z",
        });
        sandbox
          .stub(rmr.versionTracker, "checkPidsInSameVersionChain")
          .resolves({ sameChain: false, chainComplete: true });

        const result = await rmr.multiRMCheck(["rmA", "rmC"]);
        result.should.deep.equal({
          rm: null,
          meta: {
            multipleRMsNotVersions: true,
            resourceMapDates: {
              rmA: "2021-02-09T18:15:00.000Z",
              rmC: "2021-02-09T18:20:00.000Z",
            },
          },
        });
      });

      it("resolves the newest accessible candidate in one version chain", async () => {
        const { sandbox, rmr } = state;
        stubCandidateSysMeta(sandbox, rmr);
        sandbox
          .stub(rmr.versionTracker, "checkPidsInSameVersionChain")
          .resolves({
            sameChain: true,
            newestPid: "r2",
            newestInChain: "r3",
            chain: ["r1", "r2", "r3"],
            chainComplete: true,
          });

        const result = await rmr.multiRMCheck(["r1", "r2"]);

        result.should.deep.equal({
          rm: "r2",
          meta: {
            resourceMapDates: {
              r1: null,
              r2: null,
            },
          },
        });
      });

      [401, 403].forEach((status) => {
        it(`uses the newest accessible candidate when a newer candidate returns ${status}`, async () => {
          const { sandbox, rmr } = state;
          stubVersionHistory(
            sandbox,
            rmr,
            {
              "rm.public": {
                identifier: "rm.public",
                obsoletes: null,
                obsoletedBy: "rm.private",
                dateUploaded: "2021-02-09T18:15:00.000Z",
              },
            },
            "rm.private",
            status,
          );

          const result = await rmr.multiRMCheck(["rm.private", "rm.public"]);

          result.should.deep.equal({
            rm: "rm.public",
            meta: {
              resourceMapDates: {
                "rm.private": null,
                "rm.public": "2021-02-09T18:15:00.000Z",
              },
              newerResourceMapUnavailable: true,
            },
          });
        });
      });
    });

    describe("resolveFromSeriesId()", () => {
      it("publishes the authoritative SID mapping before resolving its PID", async () => {
        const { sandbox, rmr } = state;
        const events = [];
        let eventSeenDuringResolve = null;
        rmr.events.on("update:series.1", (event) => events.push(event));
        sandbox.stub(rmr.versionTracker, "getSysMeta").resolves(
          new SysMeta({
            identifier: "meta.2",
            seriesId: "series.1",
            formatId: "eml://ecoinformatics.org/eml-2.2.0",
          }),
        );
        sandbox.stub(rmr, "resolve").callsFake(async () => {
          [eventSeenDuringResolve] = events;
          return { success: false, pid: "meta.2" };
        });

        await rmr.resolveFromSeriesId("series.1");

        eventSeenDuringResolve.status.should.equal("Series ID resolved");
        should.equal(eventSeenDuringResolve.rm, null);
        eventSeenDuringResolve.meta.should.deep.equal({
          sid: "series.1",
          resolvedPid: "meta.2",
          formatId: "eml://ecoinformatics.org/eml-2.2.0",
        });
      });

      it("delegates to resolve() when sysmeta contains an identifier", async () => {
        const { sandbox, rmr } = state;

        sandbox
          .stub(rmr.versionTracker, "getSysMeta")
          .resolves(new SysMeta({ identifier: "pidFromSid" }));
        sandbox.stub(rmr, "status");
        sandbox.stub(rmr, "resolve").resolves({
          success: true,
          pid: "pidFromSid",
          rm: "rmFromSid",
        });

        const result = await rmr.resolveFromSeriesId("sidPID");
        result.should.deep.equal({
          success: true,
          pid: "pidFromSid",
          rm: "rmFromSid",
        });

        rmr.resolve.calledOnceWith("pidFromSid").should.be.true;
      });

      it("does not remove external update listeners for the resolved PID", async () => {
        const { sandbox, rmr } = state;
        const externalSpy = sandbox.spy();
        rmr.events.on("update:pidFromSid", externalSpy);

        sandbox.stub(rmr, "getPidForSid").resolves("pidFromSid");
        sandbox.stub(rmr, "resolve").callsFake(async (pid) => {
          rmr.events.trigger(`update:${pid}`, {
            pid,
            status: "step",
            rm: null,
            meta: {},
          });
          return { success: false, pid };
        });

        await rmr.resolveFromSeriesId("sidPID");
        externalSpy.calledOnce.should.be.true;

        rmr.events.trigger("update:pidFromSid", {
          pid: "pidFromSid",
          status: "after",
          rm: null,
          meta: {},
        });
        externalSpy.calledTwice.should.be.true;
      });

      it("returns a no-PID status when sysmeta lacks an identifier", async () => {
        const { sandbox, rmr } = state;

        sandbox.stub(rmr, "getPidForSid").resolves(null);
        sandbox.stub(rmr, "status").returns({
          success: false,
          pid: "sidOnly",
          rm: null,
        });

        const result = await rmr.resolveFromSeriesId("sidOnly");
        result.should.deep.equal({
          success: false,
          pid: "sidOnly",
          rm: null,
        });

        rmr.status.calledOnce.should.be.true;
      });
    });

    describe("addToStorage()", () => {
      it("clears and retries on quota errors", async () => {
        const { sandbox, rmr } = state;
        const quotaErr = new Error("QuotaExceededError");
        sandbox.stub(rmr.storage, "setItem");
        rmr.storage.setItem.onCall(0).rejects(quotaErr);
        rmr.storage.setItem.onCall(1).resolves("rm123");
        sandbox.stub(rmr.storage, "clear").resolves();

        const result = await rmr.addToStorage("pid", "rm123");

        result.should.equal("rm123");
        rmr.storage.clear.calledOnce.should.be.true;
        rmr.storage.setItem.callCount.should.equal(2);
      });
    });
  });
});
