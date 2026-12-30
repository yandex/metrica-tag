import * as chai from 'chai';
import * as sinon from 'sinon';
import { COUNTER_ID_PARAM, REQUEST_MODE_KEY } from 'src/api/common';
import { DEFAULT_COUNTER_TYPE } from 'src/providers/counterOptions/const';
import { CONTENT_TYPE_HEADER } from 'src/sender/default/const';
import type { TransportFn } from 'src/transport/types';
import { WATCH_WMODE_JSON } from 'src/transport/watchModes';
import type { CounterOptions } from 'src/utils/counterOptions/types';
import * as deferBase from 'src/utils/defer/base';
import * as defer from 'src/utils/defer/defer';
import { createKnownError } from 'src/utils/errorLogger/knownError';
import { noop } from 'src/utils/function/noop';
import { PolyPromise } from 'src/utils/promise';
import { bodyToQuery } from 'src/utils/querystring';
import { useFetch } from '..';

describe('Fetch', () => {
    const opt: CounterOptions = {
        id: 123,
        counterType: DEFAULT_COUNTER_TYPE,
    };
    const someTestUrl = 'url';
    const defaultWatchMode = `${REQUEST_MODE_KEY}=${WATCH_WMODE_JSON}`;
    const someTestResult = { result: 'result' };
    const someTestText = 'raw text';
    const someTestQuery = { [COUNTER_ID_PARAM]: `${opt.id}` };
    const someTestQueryString = `${COUNTER_ID_PARAM}=${opt.id}`;
    const someTestBody = bodyToQuery('{"a":1}');
    const someTestHeaders = {
        [CONTENT_TYPE_HEADER]: 'application/x-www-form-urlencoded',
    };
    const someTimeOut = 100;
    const someTimeoutId = 42;
    const debugStack = ['f', 'e', 't', 'c', 'h'];
    const timeoutDebugStack = [...debugStack, 'timeout'];
    const badFetchError = 'bad controller';
    const knownError = createKnownError(debugStack);
    const timeoutError = createKnownError(timeoutDebugStack);
    const sandbox = sinon.createSandbox();

    let setDeferBaseStub: sinon.SinonStub<
        Parameters<typeof deferBase.setDeferBase>,
        ReturnType<typeof deferBase.setDeferBase>
    >;
    let clearDeferStub: sinon.SinonStub<
        Parameters<typeof defer.clearDefer>,
        ReturnType<typeof defer.clearDefer>
    >;
    let fetchStub: sinon.SinonStub<
        Parameters<NonNullable<Window['fetch']>>,
        Promise<Partial<Response>>
    >;

    beforeEach(() => {
        setDeferBaseStub = sandbox
            .stub(deferBase, 'setDeferBase')
            .returns(someTimeoutId);
        clearDeferStub = sandbox.stub(defer, 'clearDefer');
        fetchStub = sandbox.stub<
            Parameters<NonNullable<Window['fetch']>>,
            Promise<Partial<Response>>
        >();
    });

    afterEach(() => {
        sandbox.restore();
    });

    it('returns false if ctx has no fetch', () => {
        chai.expect(useFetch({} as Window, opt)).to.eq(false);
    });

    it('returns a transport if ctx has fetch', () => {
        const ctx = { fetch: fetchStub } as unknown as Window;

        chai.expect(useFetch(ctx, opt)).to.be.a('function');
    });

    describe('request options', () => {
        it('requests the watch mode url and resolves with the parsed json', async () => {
            const jsonStub = sandbox
                .stub<[], Promise<unknown>>()
                .resolves(someTestResult);
            fetchStub.resolves({ ok: true, json: jsonStub });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const result = await transport(someTestUrl, {
                debugStack,
                rQuery: someTestQuery,
                wmode: true,
            });

            sinon.assert.calledOnceWithExactly(
                fetchStub,
                `${someTestUrl}?${defaultWatchMode}&${someTestQueryString}`,
                sinon.match.object,
            );
            sinon.assert.calledOnce(jsonStub);
            chai.expect(result).to.eq(someTestResult);
        });

        it('sends the request options and the abort signal to fetch', async () => {
            const signal = { aborted: false } as AbortSignal;
            const abortControllerStub = sandbox
                .stub<[], AbortController>()
                .returns({ signal, abort: noop });
            fetchStub.resolves({ ok: true });
            const ctx = {
                fetch: fetchStub,
                AbortController: abortControllerStub,
            } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            await transport(someTestUrl, {
                debugStack,
                verb: 'POST',
                rBody: someTestBody,
                rHeaders: someTestHeaders,
                rQuery: someTestQuery,
            });

            sinon.assert.calledOnce(abortControllerStub);
            sinon.assert.calledOnceWithExactly(
                fetchStub,
                `${someTestUrl}?${someTestQueryString}`,
                {
                    method: 'POST',
                    body: someTestBody,
                    credentials: 'include',
                    headers: someTestHeaders,
                    signal,
                    cache: undefined,
                },
            );
        });

        it('lets rQuery override the watch mode parameter', async () => {
            const jsonStub = sandbox
                .stub<[], Promise<unknown>>()
                .resolves(someTestResult);
            fetchStub.resolves({ ok: true, json: jsonStub });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            await transport(someTestUrl, {
                debugStack,
                rQuery: {
                    ...someTestQuery,
                    [REQUEST_MODE_KEY]: '8',
                },
                wmode: true,
            });

            sinon.assert.calledOnceWithExactly(
                fetchStub,
                `${someTestUrl}?${REQUEST_MODE_KEY}=8&${someTestQueryString}`,
                sinon.match.object,
            );
        });

        it('sends requests without a signal if ctx has no AbortController', async () => {
            fetchStub.resolves({
                ok: true,
                json: sandbox
                    .stub<[], Promise<unknown>>()
                    .resolves(someTestResult),
            });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const result = await transport(someTestUrl, {
                debugStack,
                rQuery: someTestQuery,
                wmode: true,
            });

            sinon.assert.calledOnceWithExactly(
                fetchStub,
                `${someTestUrl}?${defaultWatchMode}&${someTestQueryString}`,
                sinon.match({ signal: undefined }),
            );
            chai.expect(result).to.eq(someTestResult);
        });

        it('sends requests without a signal if reading AbortController fails', async () => {
            fetchStub.resolves({
                ok: true,
                json: sandbox
                    .stub<[], Promise<unknown>>()
                    .resolves(someTestResult),
            });
            const ctx = {
                fetch: fetchStub,
                get AbortController() {
                    throw new Error('Broken abort controller');
                },
            } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const result = await transport(someTestUrl, {
                debugStack,
                rQuery: someTestQuery,
                wmode: true,
            });

            sinon.assert.calledOnceWithExactly(
                fetchStub,
                `${someTestUrl}?${defaultWatchMode}&${someTestQueryString}`,
                sinon.match({ signal: undefined }),
            );
            chai.expect(result).to.eq(someTestResult);
        });
    });

    describe('response', () => {
        it('resolves with null if wmode is not set', async () => {
            const readBodyStub = sandbox.stub<[], Promise<never>>();
            fetchStub.resolves({
                ok: true,
                arrayBuffer: readBodyStub,
                blob: readBodyStub,
                formData: readBodyStub,
                json: readBodyStub,
                text: readBodyStub,
            });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const result = await transport(someTestUrl, {
                debugStack,
                rQuery: someTestQuery,
            });

            sinon.assert.calledOnceWithExactly(
                fetchStub,
                `${someTestUrl}?${someTestQueryString}`,
                sinon.match.object,
            );
            chai.expect(result).to.eq(null);
            // FIXME METR-79979: read the response even when no response is expected.
            sinon.assert.notCalled(readBodyStub);
        });

        it('resolves with the raw text if returnRawResponse is set', async () => {
            const jsonStub = sandbox
                .stub<[], Promise<unknown>>()
                .resolves(someTestResult);
            const textStub = sandbox
                .stub<[], Promise<string>>()
                .resolves(someTestText);
            fetchStub.resolves({ ok: true, json: jsonStub, text: textStub });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const result = await transport(someTestUrl, {
                debugStack,
                wmode: true,
                returnRawResponse: true,
            });

            sinon.assert.calledOnce(textStub);
            sinon.assert.notCalled(jsonStub);
            chai.expect(result).to.eq(someTestText);
        });

        it('rejects with a known error if the response is not ok', async () => {
            fetchStub.resolves({ ok: false });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                wmode: true,
            });
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            chai.expect(error.message).to.eq(knownError.message);
        });

        it('rejects without reading the body if the response is not ok and returnRawResponse is set', async () => {
            const jsonStub = sandbox
                .stub<[], Promise<unknown>>()
                .resolves(someTestResult);
            const textStub = sandbox
                .stub<[], Promise<string>>()
                .resolves(someTestText);
            fetchStub.resolves({
                ok: false,
                status: 500,
                statusText: 'Server Error',
                json: jsonStub,
                text: textStub,
            });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                wmode: true,
                returnRawResponse: true,
            });
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            sinon.assert.notCalled(jsonStub);
            sinon.assert.notCalled(textStub);
            chai.expect(error.message).to.eq(knownError.message);
        });

        it('rejects with a known error if the json parsing fails', async () => {
            const jsonStub = sandbox
                .stub<[], Promise<unknown>>()
                .rejects(new Error('bad json'));
            fetchStub.resolves({ ok: true, json: jsonStub });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                wmode: true,
            });
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            chai.expect(error.message).to.eq(knownError.message);
        });

        it('rejects with a known error if fetch fails', async () => {
            fetchStub.rejects(new Error('network error'));
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                wmode: true,
            });
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            chai.expect(error.message).to.eq(knownError.message);
        });
    });

    describe('timeout', () => {
        it('registers a timeout for the request', async () => {
            fetchStub.resolves({ ok: true });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            await transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
            });

            sinon.assert.calledOnceWithExactly(
                setDeferBaseStub,
                ctx,
                sinon.match.func,
                someTimeOut,
            );
        });

        it('does not register a timeout if timeOut is not set', async () => {
            fetchStub.resolves({ ok: true });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            await transport(someTestUrl, { debugStack });

            sinon.assert.notCalled(setDeferBaseStub);
            sinon.assert.notCalled(clearDeferStub);
        });

        it('aborts the request and rejects with a timeout error', async () => {
            const abortStub = sandbox.stub<
                Parameters<AbortController['abort']>,
                ReturnType<AbortController['abort']>
            >();
            const abortControllerStub = sandbox
                .stub<[], AbortController>()
                .returns({
                    signal: { aborted: false } as AbortSignal,
                    abort: () => abortStub(),
                });
            fetchStub.resolves({ ok: true });
            const ctx = {
                fetch: fetchStub,
                AbortController: abortControllerStub,
            } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
            });
            setDeferBaseStub.yield();
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            sinon.assert.calledOnce(abortStub);
            chai.expect(error.message).to.eq(timeoutError.message);
        });

        it('rejects with a timeout error if abort throws', async () => {
            const abortStub = sandbox.stub<
                Parameters<AbortController['abort']>,
                ReturnType<AbortController['abort']>
            >();
            abortStub.throws(new Error(badFetchError));
            const abortControllerStub = sandbox
                .stub<[], AbortController>()
                .returns({
                    signal: { aborted: false } as AbortSignal,
                    abort: () => abortStub(),
                });
            fetchStub.resolves({ ok: true });
            const ctx = {
                fetch: fetchStub,
                AbortController: abortControllerStub,
            } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
            });
            setDeferBaseStub.yield();
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            sinon.assert.calledOnce(abortStub);
            chai.expect(error.message).to.eq(timeoutError.message);
        });

        it('rejects with a timeout error if ctx has no AbortController', async () => {
            fetchStub.resolves({ ok: true });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
            });
            setDeferBaseStub.yield();
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            chai.expect(error.message).to.eq(timeoutError.message);
        });

        it('clears the timeout once the request resolves', async () => {
            fetchStub.resolves({
                ok: true,
                json: sandbox
                    .stub<[], Promise<unknown>>()
                    .resolves(someTestResult),
            });
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const result = await transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
                wmode: true,
            });

            chai.expect(result).to.eq(someTestResult);
            sinon.assert.calledOnceWithExactly(
                clearDeferStub,
                ctx,
                someTimeoutId,
            );
        });

        it('clears the timeout once the request rejects', async () => {
            fetchStub.rejects(new Error('network error'));
            const ctx = { fetch: fetchStub } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const request = transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
            });
            const error = await request.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            chai.expect(error.message).to.eq(knownError.message);
            sinon.assert.calledOnceWithExactly(
                clearDeferStub,
                ctx,
                someTimeoutId,
            );
        });

        it('does not abort subsequent requests when a previous one times out', async () => {
            const abortControllerStub = sandbox
                .stub<[], AbortController>()
                .callsFake(() => {
                    const signal = { aborted: false };

                    return {
                        signal: signal as AbortSignal,
                        abort: () => {
                            signal.aborted = true;
                        },
                    };
                });
            const jsonStub = sandbox
                .stub<[], Promise<unknown>>()
                .resolves(someTestResult);
            fetchStub.callsFake((_url, init) => {
                if (init?.signal?.aborted) {
                    return PolyPromise.reject(new Error('aborted'));
                }

                return PolyPromise.resolve({ ok: true, json: jsonStub });
            });
            const ctx = {
                fetch: fetchStub,
                AbortController: abortControllerStub,
            } as unknown as Window;
            const transport = useFetch(ctx, opt) as TransportFn;

            const firstRequest = transport(someTestUrl, {
                debugStack,
                timeOut: someTimeOut,
                wmode: true,
            });
            setDeferBaseStub.yield();
            const firstError = await firstRequest.then(
                () => chai.assert.fail('The request must be rejected'),
                (rejection: Error) => rejection,
            );

            const secondResult = await transport(someTestUrl, {
                debugStack,
                wmode: true,
            });

            chai.expect(firstError.message).to.eq(timeoutError.message);
            chai.expect(secondResult).to.eq(someTestResult);
            sinon.assert.calledTwice(abortControllerStub);
        });
    });
});
