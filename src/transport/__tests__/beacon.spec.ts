import * as chai from 'chai';
import * as sinon from 'sinon';
import { COUNTER_ID_PARAM, FORCE_URLENCODED_KEY } from 'src/api/common';
import { DEFAULT_COUNTER_TYPE } from 'src/providers/counterOptions/const';
import type { TransportFn } from 'src/transport/types';
import type { CounterOptions } from 'src/utils/counterOptions/types';
import { createKnownError } from 'src/utils/errorLogger/knownError';
import * as nativeFunctionUtils from 'src/utils/function/isNativeFunction/isNativeFunction';
import { bodyToQuery } from 'src/utils/querystring';
import { repeat } from 'src/utils/string/repeat';
import { URL_CHAR_LIMIT, useBeacon } from '../beacon';

describe('beacon transport', () => {
    const opt: CounterOptions = {
        id: 123,
        counterType: DEFAULT_COUNTER_TYPE,
    };
    const someTestUrl = 'https://mc.yandex.ru/watch/123';
    const someTestQueryString = `${COUNTER_ID_PARAM}=${opt.id}&${FORCE_URLENCODED_KEY}=1`;
    const someTestBody = bodyToQuery('{"a":1}');
    const tooLongError = createKnownError('sb.tlq');
    const androidWebViewUserAgent = '(Linux; Android; wv)';
    const sandbox = sinon.createSandbox();

    let isNativeFunctionStub: sinon.SinonStub<
        Parameters<typeof nativeFunctionUtils.isNativeFunction>,
        ReturnType<typeof nativeFunctionUtils.isNativeFunction>
    >;

    beforeEach(() => {
        isNativeFunctionStub = sandbox
            .stub(nativeFunctionUtils, 'isNativeFunction')
            .returns(true);
    });

    afterEach(() => {
        sandbox.restore();
    });

    it('returns false in Android WebView', () => {
        const sendBeaconStub = sandbox.stub<
            Parameters<Navigator['sendBeacon']>,
            ReturnType<Navigator['sendBeacon']>
        >();
        const ctx = {
            navigator: {
                userAgent: androidWebViewUserAgent,
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;

        chai.expect(useBeacon(ctx, opt)).to.eq(false);
        sinon.assert.notCalled(isNativeFunctionStub);
    });

    it('returns false if navigator has no sendBeacon', () => {
        const ctx = {
            navigator: {},
        } as unknown as Window;

        chai.expect(useBeacon(ctx, opt)).to.eq(false);
        sinon.assert.notCalled(isNativeFunctionStub);
    });

    it('returns false if sendBeacon is not native', () => {
        const sendBeaconStub = sandbox.stub<
            Parameters<Navigator['sendBeacon']>,
            ReturnType<Navigator['sendBeacon']>
        >();
        isNativeFunctionStub.returns(false);
        const ctx = {
            navigator: {
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;

        chai.expect(useBeacon(ctx, opt)).to.eq(false);
        sinon.assert.calledOnceWithExactly(
            isNativeFunctionStub,
            'sendBeacon',
            sendBeaconStub,
        );
    });

    it('returns a transport if sendBeacon is native', () => {
        const sendBeaconStub = sandbox.stub<
            Parameters<Navigator['sendBeacon']>,
            ReturnType<Navigator['sendBeacon']>
        >();
        const ctx = {
            navigator: {
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;

        chai.expect(useBeacon(ctx, opt)).to.be.a('function');
    });

    it('rejects without sending if navigator is offline', async () => {
        const sendBeaconStub = sandbox
            .stub<
                Parameters<Navigator['sendBeacon']>,
                ReturnType<Navigator['sendBeacon']>
            >()
            .returns(true);
        const ctx = {
            navigator: {
                onLine: false,
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;
        const transport = useBeacon(ctx, opt) as TransportFn;

        const rejection = await transport(someTestUrl, {
            debugStack: [],
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        }).then(
            () => chai.assert.fail('The request must be rejected'),
            (reason: undefined) => reason,
        );

        chai.expect(rejection).to.be.undefined;
        sinon.assert.notCalled(sendBeaconStub);
    });

    it('sends the url with the query, the force parameter and the body', async () => {
        const sendBeaconStub = sandbox
            .stub<
                Parameters<Navigator['sendBeacon']>,
                ReturnType<Navigator['sendBeacon']>
            >()
            .returns(true);
        const ctx = {
            navigator: {
                onLine: true,
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;
        const transport = useBeacon(ctx, opt) as TransportFn;

        const result = await transport(someTestUrl, {
            debugStack: [],
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            rBody: someTestBody,
        });

        chai.expect(result).to.eq('');
        sinon.assert.calledOnceWithExactly(
            sendBeaconStub,
            `${someTestUrl}?${someTestQueryString}&${someTestBody}`,
        );
    });

    it('sends the url without the body if rBody is not set', async () => {
        const sendBeaconStub = sandbox
            .stub<
                Parameters<Navigator['sendBeacon']>,
                ReturnType<Navigator['sendBeacon']>
            >()
            .returns(true);
        const ctx = {
            navigator: {
                onLine: true,
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;
        const transport = useBeacon(ctx, opt) as TransportFn;

        const result = await transport(someTestUrl, {
            debugStack: [],
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });

        chai.expect(result).to.eq('');
        sinon.assert.calledOnceWithExactly(
            sendBeaconStub,
            `${someTestUrl}?${someTestQueryString}`,
        );
    });

    it('rejects if sendBeacon returns false', async () => {
        const sendBeaconStub = sandbox
            .stub<
                Parameters<Navigator['sendBeacon']>,
                ReturnType<Navigator['sendBeacon']>
            >()
            .returns(false);
        const ctx = {
            navigator: {
                onLine: true,
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;
        const transport = useBeacon(ctx, opt) as TransportFn;

        const rejection = await transport(someTestUrl, {
            debugStack: [],
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            rBody: someTestBody,
        }).then(
            () => chai.assert.fail('The request must be rejected'),
            (reason: undefined) => reason,
        );

        chai.expect(rejection).to.be.undefined;
        sinon.assert.calledOnceWithExactly(
            sendBeaconStub,
            `${someTestUrl}?${someTestQueryString}&${someTestBody}`,
        );
    });

    it('rejects with a known error if the url is too long', async () => {
        const sendBeaconStub = sandbox
            .stub<
                Parameters<Navigator['sendBeacon']>,
                ReturnType<Navigator['sendBeacon']>
            >()
            .returns(true);
        const ctx = {
            navigator: {
                onLine: true,
                sendBeacon: sendBeaconStub,
            },
        } as unknown as Window;
        const transport = useBeacon(ctx, opt) as TransportFn;

        const rejection = await transport(someTestUrl, {
            debugStack: [],
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
            rBody: repeat('1', URL_CHAR_LIMIT),
        }).then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(tooLongError.message);
        sinon.assert.notCalled(sendBeaconStub);
    });
});
