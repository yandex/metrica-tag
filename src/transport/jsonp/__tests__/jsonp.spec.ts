import * as chai from 'chai';
import * as sinon from 'sinon';
import { COUNTER_ID_PARAM, REQUEST_MODE_KEY } from 'src/api/common';
import { DEFAULT_COUNTER_TYPE } from 'src/providers/counterOptions/const';
import {
    JSONP_TRANSPORT_ID,
    TRANSPORTS_MAP,
} from 'src/transport/transportsMap';
import type { TransportFn, TransportResponse } from 'src/transport/types';
import { WATCH_WMODE_JSONP } from 'src/transport/watchModes';
import { cFind } from 'src/utils/array/find';
import type { CounterOptions } from 'src/utils/counterOptions/types';
import * as deferBase from 'src/utils/defer/base';
import * as defer from 'src/utils/defer/defer';
import * as injectScripts from 'src/utils/dom/insertScript';
import { createKnownError } from 'src/utils/errorLogger/knownError';
import { noop } from 'src/utils/function/noop';
import { cKeys } from 'src/utils/object/utils';
import { bodyToQuery } from 'src/utils/querystring';
import { startsWith } from 'src/utils/string/startsWith';
import { CALLBACK_PREFIX, useJsonp } from '../jsonp';

type TestWindow = Window & Record<string, unknown>;

describe('JSONP', () => {
    const opt: CounterOptions = {
        id: 123,
        counterType: DEFAULT_COUNTER_TYPE,
    };
    const someTestUrl = 'https://mc.yandex.ru/watch/123';
    const someTestQueryString = `${COUNTER_ID_PARAM}=${opt.id}`;
    const someTestBody = bodyToQuery('{"a":1}');
    const someTestResult = { im: 'test' };
    const debugStack = [TRANSPORTS_MAP[JSONP_TRANSPORT_ID]!.id];
    const knownError = createKnownError(debugStack);
    const someTimeoutId = 42;
    const patch = sinon.createSandbox();
    const sandbox = sinon.createSandbox();
    const removeChildStub = sandbox.stub<
        Parameters<Node['removeChild']>,
        ReturnType<Node['removeChild']>
    >();
    let insertScriptStub: sinon.SinonStub<
        Parameters<typeof injectScripts.insertScript>,
        ReturnType<typeof injectScripts.insertScript>
    >;
    let setDeferBaseStub: sinon.SinonStub<
        Parameters<typeof deferBase.setDeferBase>,
        ReturnType<typeof deferBase.setDeferBase>
    >;
    let clearDeferStub: sinon.SinonStub<
        Parameters<typeof defer.clearDefer>,
        ReturnType<typeof defer.clearDefer>
    >;

    beforeEach(() => {
        insertScriptStub = patch.stub(injectScripts, 'insertScript');
        setDeferBaseStub = patch
            .stub(deferBase, 'setDeferBase')
            .returns(someTimeoutId);
        clearDeferStub = patch.stub(defer, 'clearDefer');
    });

    afterEach(() => {
        patch.restore();
        sandbox.reset();
    });

    it('returns false if ctx has no createElement', () => {
        const ctx = { document: {} } as unknown as TestWindow;

        chai.expect(useJsonp(ctx, opt)).to.eq(false);
    });

    it('sends the script and resolves with the callback data', async () => {
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        insertScriptStub.returns(script);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            rBody: someTestBody,
            wmode: true,
        });

        const callbackName = cFind(
            (key) => startsWith(key, CALLBACK_PREFIX),
            cKeys(ctx),
        )!;
        const callback = ctx[callbackName] as (data: TransportResponse) => void;
        chai.expect(callback).to.be.a('function');
        sinon.assert.calledOnceWithExactly(insertScriptStub, ctx, {
            src: `${someTestUrl}?callback=${callbackName}&${someTestQueryString}&${REQUEST_MODE_KEY}=${WATCH_WMODE_JSONP}&${someTestBody}`,
        });
        sinon.assert.calledOnceWithExactly(
            setDeferBaseStub,
            ctx,
            sinon.match.func,
            10000,
        );

        script.onload!(new Event('load'));
        callback(someTestResult);

        chai.expect(await request).to.eq(someTestResult);
        chai.expect(ctx).to.not.have.property(callbackName);
        sinon.assert.calledWith(clearDeferStub, ctx, someTimeoutId);
        sinon.assert.calledOnceWithExactly(removeChildStub, script);
    });

    it('includes the jsonp mode in the url if wmode is false', async () => {
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        insertScriptStub.returns(script);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            wmode: false,
        });

        const callbackName = cFind(
            (key) => startsWith(key, CALLBACK_PREFIX),
            cKeys(ctx),
        )!;
        sinon.assert.calledOnceWithExactly(insertScriptStub, ctx, {
            src: `${someTestUrl}?callback=${callbackName}&${someTestQueryString}&${REQUEST_MODE_KEY}=${WATCH_WMODE_JSONP}`,
        });
    });

    it('creates the callback before inserting the script', () => {
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        let callbackNameAtInsert: string | undefined;
        insertScriptStub.callsFake(() => {
            callbackNameAtInsert = cFind(
                (key) => startsWith(key, CALLBACK_PREFIX),
                cKeys(ctx),
            );

            return script;
        });
        const transport = useJsonp(ctx, opt) as TransportFn;

        transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });

        sinon.assert.calledOnce(insertScriptStub);
        chai.expect(callbackNameAtInsert).to.be.a('string');
        chai.expect(ctx[callbackNameAtInsert!]).to.be.a('function');
    });

    it('rejects with a known error if the script fails to load', async () => {
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        insertScriptStub.returns(script);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        const errorDebugStack = ['jso', 'n', 'p'];

        const request = transport(someTestUrl, {
            debugStack: errorDebugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        const callbackName = cFind(
            (key) => startsWith(key, CALLBACK_PREFIX),
            cKeys(ctx),
        )!;
        const callback = ctx[callbackName] as (data: TransportResponse) => void;
        chai.expect(callback).to.be.a('function');
        script.onerror!('error');
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(
            createKnownError(errorDebugStack).message,
        );
        chai.expect(ctx).to.not.have.property(callbackName);
        sinon.assert.calledOnceWithExactly(removeChildStub, script);
        sinon.assert.calledWith(clearDeferStub, ctx, someTimeoutId);
    });

    it('rejects with a known error when the timeout fires', async () => {
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        insertScriptStub.returns(script);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        setDeferBaseStub.yield();
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
        sinon.assert.calledOnceWithExactly(removeChildStub, script);
    });

    it('rejects with jp.s if the script cannot be inserted', async () => {
        insertScriptStub.returns(undefined);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq('jp.s');
        const callbackName = cFind(
            (key) => startsWith(key, CALLBACK_PREFIX),
            cKeys(ctx),
        );
        chai.expect(callbackName).to.be.undefined;
    });

    it('rejects with the error thrown while removing the script', async () => {
        const removeError = new Error('cannot remove');
        removeChildStub.throws(removeError);
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        insertScriptStub.returns(script);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        const callbackName = cFind(
            (key) => startsWith(key, CALLBACK_PREFIX),
            cKeys(ctx),
        )!;
        const callback = ctx[callbackName] as (data: TransportResponse) => void;
        chai.expect(callback).to.be.a('function');
        callback(someTestResult);
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection).to.eq(removeError);
    });

    it('keeps the timeout rejection if the response arrives after the timeout', async () => {
        const script = {
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLScriptElement;
        insertScriptStub.returns(script);
        const ctx = {
            Math,
            document: { createElement: noop },
            navigator: {},
        } as unknown as TestWindow;
        const transport = useJsonp(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        setDeferBaseStub.yield();
        script.onload!(new Event('load'));
        const callbackName = cFind(
            (key) => startsWith(key, CALLBACK_PREFIX),
            cKeys(ctx),
        )!;
        chai.expect(callbackName).to.be.a('string');
        const callback = ctx[callbackName] as (data: TransportResponse) => void;
        chai.expect(callback).to.be.a('function');
        callback(someTestResult);
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
        chai.expect(ctx).to.not.have.property(callbackName);
        sinon.assert.calledTwice(removeChildStub);
    });
});
