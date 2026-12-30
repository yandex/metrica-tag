import * as chai from 'chai';
import * as sinon from 'sinon';
import { COUNTER_ID_PARAM, REQUEST_MODE_KEY } from 'src/api/common';
import { DEFAULT_COUNTER_TYPE } from 'src/providers/counterOptions/const';
import {
    IMAGE_TRANSPORT_ID,
    TRANSPORTS_MAP,
} from 'src/transport/transportsMap';
import type { TransportFn } from 'src/transport/types';
import type { CounterOptions } from 'src/utils/counterOptions/types';
import * as deferBase from 'src/utils/defer/base';
import * as defer from 'src/utils/defer/defer';
import { createKnownError } from 'src/utils/errorLogger/knownError';
import { mix } from 'src/utils/object/mix';
import { bodyToQuery } from 'src/utils/querystring';
import { useImage } from '../image';

describe('Image', () => {
    const opt: CounterOptions = {
        id: 123,
        counterType: DEFAULT_COUNTER_TYPE,
    };
    const someTestUrl = 'https://mc.yandex.ru/watch/123';
    const someTestQueryString = `${COUNTER_ID_PARAM}=${opt.id}`;
    const someTestBody = bodyToQuery('{"a":1}');
    const debugStack = [TRANSPORTS_MAP[IMAGE_TRANSPORT_ID]!.id];
    const knownError = createKnownError(debugStack);
    const someTimeoutId = 42;
    const deferSandbox = sinon.createSandbox();
    const sandbox = sinon.createSandbox();
    const appendChildStub = sandbox.stub<
        Parameters<Node['appendChild']>,
        ReturnType<Node['appendChild']>
    >();
    const removeChildStub = sandbox
        .stub<
            Parameters<Node['removeChild']>,
            ReturnType<Node['removeChild']>
        >()
        .callsFake((node) => mix(node, { parentNode: null }));
    const createElementStub = sandbox.stub<
        Parameters<Document['createElement']>,
        ReturnType<Document['createElement']>
    >();

    let setDeferBaseStub: sinon.SinonStub<
        Parameters<typeof deferBase.setDeferBase>,
        ReturnType<typeof deferBase.setDeferBase>
    >;
    let clearDeferStub: sinon.SinonStub<
        Parameters<typeof defer.clearDefer>,
        ReturnType<typeof defer.clearDefer>
    >;

    beforeEach(() => {
        setDeferBaseStub = deferSandbox
            .stub(deferBase, 'setDeferBase')
            .returns(someTimeoutId);
        clearDeferStub = deferSandbox.stub(defer, 'clearDefer');
    });

    afterEach(() => {
        deferSandbox.restore();
        sandbox.resetHistory();
    });

    it('returns false if ctx has no createElement', () => {
        const ctx = { document: {} } as unknown as Window;

        chai.expect(useImage(ctx, opt)).to.eq(false);
    });

    it('sends the request through an image and cleans up on load', async () => {
        const img = {
            style: {},
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLImageElement;
        createElementStub.returns(img);
        const ctx = {
            document: {
                compatMode: 'CSS1Compat',
                documentElement: {
                    appendChild: appendChildStub,
                } as unknown as HTMLElement,
                createElement: createElementStub,
            },
            navigator: { vendor: 'Apple Computer, Inc.' },
        } as unknown as Window;
        const transport = useImage(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: {
                [COUNTER_ID_PARAM]: `${opt.id}`,
                [REQUEST_MODE_KEY]: 'something',
            },
            rBody: someTestBody,
        });

        sinon.assert.calledOnceWithExactly(
            setDeferBaseStub,
            ctx,
            sinon.match.func,
            3000,
        );
        chai.expect(img.src).to.eq(
            `${someTestUrl}?${someTestQueryString}&${someTestBody}`,
        );
        chai.expect(img.style).to.deep.eq({
            position: 'absolute',
            visibility: 'hidden',
            width: '0px',
            height: '0px',
        });
        sinon.assert.calledOnceWithExactly(appendChildStub, img);

        img.onload!(new Event('load'));

        chai.expect(await request).to.eq(null);
        sinon.assert.calledOnceWithExactly(removeChildStub, img);
        sinon.assert.calledWith(clearDeferStub, ctx, someTimeoutId);
    });

    it('does not append the image or apply styling when not Safari', async () => {
        const img = {
            style: {},
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLImageElement;
        createElementStub.returns(img);
        const ctx = {
            document: {
                compatMode: 'CSS1Compat',
                documentElement: {
                    appendChild: appendChildStub,
                } as unknown as HTMLElement,
                createElement: createElementStub,
            },
            navigator: {},
        } as unknown as Window;
        const transport = useImage(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: {
                [COUNTER_ID_PARAM]: `${opt.id}`,
                [REQUEST_MODE_KEY]: 'something',
            },
        });

        chai.expect(img.src).to.eq(`${someTestUrl}?${someTestQueryString}`);
        chai.expect(img.style).to.deep.eq({});
        sinon.assert.notCalled(appendChildStub);

        img.onload!(new Event('load'));

        chai.expect(await request).to.eq(null);
        sinon.assert.calledOnceWithExactly(removeChildStub, img);
    });

    it('rejects with a known error if the image fails to load', async () => {
        const img = {
            style: {},
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLImageElement;
        createElementStub.returns(img);
        const ctx = {
            document: {
                compatMode: 'CSS1Compat',
                documentElement: {} as HTMLElement,
                createElement: createElementStub,
            },
            navigator: {},
        } as unknown as Window;
        const transport = useImage(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        img.onerror!('error');
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
        sinon.assert.calledOnceWithExactly(removeChildStub, img);
    });

    it('rejects with a known error when the timeout fires', async () => {
        const img = {
            style: {},
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLImageElement;
        createElementStub.returns(img);
        const ctx = {
            document: {
                compatMode: 'CSS1Compat',
                documentElement: {} as HTMLElement,
                createElement: createElementStub,
            },
            navigator: {},
        } as unknown as Window;
        const transport = useImage(ctx, opt) as TransportFn;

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
        sinon.assert.calledOnceWithExactly(removeChildStub, img);
    });

    it('keeps the timeout rejection if the image loads after the timeout', async () => {
        const img = {
            style: {},
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLImageElement;
        createElementStub.returns(img);
        const ctx = {
            document: {
                compatMode: 'CSS1Compat',
                documentElement: {} as HTMLElement,
                createElement: createElementStub,
            },
            navigator: {},
        } as unknown as Window;
        const transport = useImage(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        setDeferBaseStub.yield();
        img.onload!(new Event('load'));
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
        sinon.assert.calledOnceWithExactly(removeChildStub, img);
        sinon.assert.calledWith(clearDeferStub, ctx, someTimeoutId);
    });

    it('keeps the timeout rejection if the image fails after the timeout', async () => {
        const img = {
            style: {},
            parentNode: { removeChild: removeChildStub },
        } as unknown as HTMLImageElement;
        createElementStub.returns(img);
        const ctx = {
            document: {
                compatMode: 'CSS1Compat',
                documentElement: {} as HTMLElement,
                createElement: createElementStub,
            },
            navigator: {},
        } as unknown as Window;
        const transport = useImage(ctx, opt) as TransportFn;

        const request = transport(someTestUrl, {
            debugStack,
            rQuery: { [COUNTER_ID_PARAM]: `${opt.id}` },
        });
        setDeferBaseStub.yield();
        img.onerror!('error');
        const rejection = await request.then(
            () => chai.assert.fail('The request must be rejected'),
            (error: Error) => error,
        );

        chai.expect(rejection.message).to.eq(knownError.message);
        sinon.assert.calledOnceWithExactly(removeChildStub, img);
    });
});
