import * as chai from 'chai';
import * as sinon from 'sinon';
import { COUNTER_ID_PARAM, REQUEST_MODE_KEY } from 'src/api/common';
import { DEFAULT_COUNTER_TYPE } from 'src/providers/counterOptions/const';
import { CONTENT_TYPE_HEADER } from 'src/sender/default/const';
import type { TransportFn } from 'src/transport/types';
import { WATCH_WMODE_JSON } from 'src/transport/watchModes';
import type { CounterOptions } from 'src/utils/counterOptions/types';
import { makeHttpError } from 'src/utils/errorLogger/createError';
import { createKnownError } from 'src/utils/errorLogger/knownError';
import { mix } from 'src/utils/object/mix';
import { bodyToQuery } from 'src/utils/querystring';
import { useXHR } from '../xhr';

describe('XHR', () => {
    const opt: CounterOptions = {
        id: 123,
        counterType: DEFAULT_COUNTER_TYPE,
    };
    const someTestUrl = 'https://mc.yandex.ru/watch/123';
    const someTestQueryString = `${COUNTER_ID_PARAM}=${opt.id}`;
    const someTestBody = bodyToQuery('{"a":1}');
    const someTestHeaders = {
        [CONTENT_TYPE_HEADER]: 'application/x-www-form-urlencoded',
    };
    const someTestResult = { result: 'result' };
    const someTestResponseText = JSON.stringify(someTestResult);
    const someTestText = 'raw text';
    const debugStack = ['x', 'h', 'r'];
    const knownError = createKnownError(debugStack);
    const httpError = makeHttpError({
        status: 500,
        statusText: 'Server Error',
        responseText: 'oops',
    });
    const sandbox = sinon.createSandbox();
    const openStub = sandbox.stub<
        Parameters<XMLHttpRequest['open']>,
        ReturnType<XMLHttpRequest['open']>
    >();
    const setRequestHeaderStub = sandbox.stub<
        Parameters<XMLHttpRequest['setRequestHeader']>,
        ReturnType<XMLHttpRequest['setRequestHeader']>
    >();
    const sendStub = sandbox.stub<
        Parameters<XMLHttpRequest['send']>,
        ReturnType<XMLHttpRequest['send']>
    >();
    const xhrConstructorStub = sandbox.stub<[], XMLHttpRequest>();

    afterEach(() => {
        sandbox.reset();
    });

    it('returns false if ctx has no XMLHttpRequest', () => {
        const ctx = {} as Window;

        chai.expect(useXHR(ctx, opt)).to.eq(false);
    });

    it('returns false if reading XMLHttpRequest throws', () => {
        const ctx = {
            get XMLHttpRequest() {
                throw new Error('broken');
            },
        } as unknown as Window;

        chai.expect(useXHR(ctx, opt)).to.eq(false);
    });

    it('returns false if withCredentials is not supported', () => {
        const xhr = {} as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = { XMLHttpRequest: xhrConstructorStub } as unknown as Window;

        chai.expect(useXHR(ctx, opt)).to.eq(false);
    });

    it('returns false in Opera 12 on a cyrillic host', () => {
        const xhr = { withCredentials: true } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            location: { host: 'привет.рф' },
            opera: { version: () => '12.12' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;

        chai.expect(useXHR(ctx, opt)).to.eq(false);
    });

    it('returns a transport outside Opera 12', () => {
        const xhr = { withCredentials: true } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            location: { host: 'привет.рф' },
            opera: { version: () => '13.12' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;

        chai.expect(useXHR(ctx, opt)).to.be.a('function');
    });

    it('sends the request with verb, headers, credentials and body and resolves with the parsed response', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            verb: 'POST',
            rBody: someTestBody,
            rHeaders: someTestHeaders,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            wmode: true,
        });
        mix(xhr, {
            readyState: 4,
            status: 200,
            responseText: someTestResponseText,
        });
        xhr.onreadystatechange!(new Event('readystatechange'));

        chai.expect(await request).to.deep.eq(someTestResult);
        sinon.assert.calledOnceWithExactly(
            openStub,
            'POST',
            `${someTestUrl}?${REQUEST_MODE_KEY}=${WATCH_WMODE_JSON}&${someTestQueryString}`,
            true,
        );
        sinon.assert.calledOnceWithExactly(
            setRequestHeaderStub,
            CONTENT_TYPE_HEADER,
            'application/x-www-form-urlencoded',
        );
        sinon.assert.calledOnceWithExactly(sendStub, someTestBody);
        chai.expect(xhr.withCredentials).to.eq(true);
    });

    it('resolves with null if wmode is not set', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        mix(xhr, { readyState: 4, status: 200 });
        xhr.onreadystatechange!(new Event('readystatechange'));

        chai.expect(await request).to.eq(null);
        sinon.assert.calledOnceWithExactly(
            openStub,
            'GET',
            `${someTestUrl}?${someTestQueryString}`,
            true,
        );
    });

    it('rejects with a known error if the status is not 200', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            wmode: true,
        });
        mix(xhr, {
            readyState: 4,
            status: 500,
            responseText: someTestResponseText,
        });
        xhr.onreadystatechange!(new Event('readystatechange'));
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
    });

    it('rejects with a known error if the response is not valid json', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            wmode: true,
        });
        mix(xhr, { readyState: 4, status: 200, responseText: 'not json' });
        xhr.onreadystatechange!(new Event('readystatechange'));
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
    });

    it('rejects with a known error if the parsed result is empty', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            wmode: true,
        });
        mix(xhr, { readyState: 4, status: 200, responseText: 'null' });
        xhr.onreadystatechange!(new Event('readystatechange'));
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
    });

    it('rejects with a known error if reading the response text throws', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
            get responseText() {
                throw new Error('bad response');
            },
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            wmode: true,
        });
        mix(xhr, { readyState: 4, status: 200 });
        xhr.onreadystatechange!(new Event('readystatechange'));
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
    });

    it('resolves with the raw text if returnRawResponse is set', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            returnRawResponse: true,
        });
        mix(xhr, { readyState: 4, status: 200, responseText: someTestText });
        xhr.onreadystatechange!(new Event('readystatechange'));

        chai.expect(await request).to.eq(someTestText);
    });

    it('rejects with an http error if the status is not 200 and returnRawResponse is set', async () => {
        const xhr = {
            open: openStub,
            setRequestHeader: setRequestHeaderStub,
            send: sendStub,
            withCredentials: false,
        } as unknown as XMLHttpRequest;
        xhrConstructorStub.returns(xhr);
        const ctx = {
            JSON,
            location: { host: 'mc.yandex.ru' },
            XMLHttpRequest: xhrConstructorStub,
        } as unknown as Window;
        const transport = useXHR(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            returnRawResponse: true,
        });
        mix(xhr, {
            readyState: 4,
            status: 500,
            statusText: 'Server Error',
            responseText: 'oops',
        });
        xhr.onreadystatechange!(new Event('readystatechange'));
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(httpError.message);
    });
});
