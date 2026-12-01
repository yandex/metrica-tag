import * as chai from 'chai';
import * as sinon from 'sinon';
import { cProtocol, host } from 'src/config';

import {
    remoteControl,
    UTILS_CHECK_STATUS_KEY,
    UTILS_CLOSEST_KEY,
    UTILS_GET_DATA_KEY,
    UTILS_KEY,
    UTILS_SELECT_KEY,
    UTILS_SELECTOR_TYPE_KEY,
} from 'src/providers/remoteControl/remoteControl';
import * as events from 'src/utils/events/events';
import * as domUtils from 'src/utils/dom/loadScript';
import type { EventSetter } from 'src/utils/events/types';
import * as globalUtils from 'src/storage/global/getGlobal';
import type { GlobalStorage } from 'src/storage/global/global';

describe('remoteControl / inline', () => {
    const sandbox = sinon.createSandbox();

    let eventHandlerOn: sinon.SinonStub<
        Parameters<EventSetter['on']>,
        ReturnType<EventSetter['on']>
    >;
    let eventHandlerUn: sinon.SinonStub<
        Parameters<EventSetter['un']>,
        ReturnType<EventSetter['un']>
    >;
    let loadScriptStub: sinon.SinonStub<
        Parameters<typeof domUtils.loadScript>,
        ReturnType<typeof domUtils.loadScript>
    >;
    let setValSpy: sinon.SinonSpy<
        Parameters<GlobalStorage['setVal']>,
        ReturnType<GlobalStorage['setVal']>
    >;

    const metrikaOrigin = 'https://metrika.example.com';

    const windowStub = {
        JSON,

        isFinite,
        isNaN,
    } as unknown as Window;

    beforeEach(() => {
        eventHandlerOn = sinon.stub();
        eventHandlerUn = sinon.stub();
        sandbox.stub(events, 'cEvent').returns({
            on: eventHandlerOn,
            un: eventHandlerUn,
        } as EventSetter);

        loadScriptStub = sandbox.stub(domUtils, 'loadScript');

        setValSpy = sandbox.spy(
            (name: string, value: unknown) => ({}) as GlobalStorage,
        );
        sandbox.stub(globalUtils, 'getGlobalStorage').returns({
            setVal: setValSpy,
            setSafe: sandbox.spy(),
            getVal: sandbox.spy(),
        });
    });

    afterEach(() => {
        sandbox.restore();
    });

    const createResourcePath = (entity: string) =>
        `https://yastatic.net/s3/metrika/1.2.3/form-selector/${entity}_ru.js`;

    const createMessageData = (fileId: string) =>
        ({
            origin: metrikaOrigin,
            data: JSON.stringify({
                id: `${fileId}-new-id`,
                action: 'appendremote',
                version: '3',
                inline: true,
                lang: 'ru',
                appVersion: '1.2.3',
                fileId,
            }),
        }) as MessageEvent<string>;

    const checkUtils = (entityKey: string) => {
        const setValSpyCall = setValSpy.getCall(1);
        sinon.assert.calledWith(setValSpyCall, UTILS_KEY, sinon.match.object);

        const utils = setValSpyCall.args[1] as Record<string, unknown>;
        const entityUtils = utils[entityKey];

        chai.expect(entityUtils).to.have.property(UTILS_CLOSEST_KEY);
        chai.expect(entityUtils).to.have.property(UTILS_SELECT_KEY);
        chai.expect(entityUtils).to.have.property(UTILS_GET_DATA_KEY);
    };

    it('select form', () => {
        eventHandlerOn.callsFake((ctx, _events, cb) => {
            cb.call(ctx, createMessageData('form'));
            return () => {};
        });

        remoteControl(windowStub);

        sinon.assert.calledWith(
            loadScriptStub,
            windowStub,
            createResourcePath('form'),
            sinon.match.func,
        );
        checkUtils('form');
    });

    it('select button', () => {
        eventHandlerOn.callsFake((ctx, _events, cb) => {
            cb.call(ctx, createMessageData('button'));
            return () => {};
        });

        remoteControl(windowStub);

        sinon.assert.calledWith(
            loadScriptStub,
            windowStub,
            createResourcePath('button'),
            sinon.match.func,
        );
        checkUtils('button');
    });

    it('loads the shared button bundle after registering its utils and type', () => {
        remoteControl(windowStub);
        eventHandlerOn.yield({
            origin: metrikaOrigin,
            data: JSON.stringify({
                id: 'shared-button',
                action: 'appendremote',
                inline: true,
                lang: 'ru',
                appVersion: 'ui-projects',
                fileId: 'button',
            }),
        } as MessageEvent<string>);

        const registerUtils = setValSpy.withArgs(
            UTILS_KEY,
            sinon.match.has(UTILS_SELECTOR_TYPE_KEY, 'button'),
        );
        sinon.assert.calledOnce(registerUtils);
        sinon.assert.calledOnceWithExactly(
            loadScriptStub,
            windowStub,
            `${cProtocol}//${host}/metrika-tags/_/form-selector.ru.js`,
            sinon.match.func,
        );
        sinon.assert.callOrder(registerUtils, loadScriptStub);
        checkUtils('button');
    });

    it('loads the shared form bundle after registering its utils and type', () => {
        remoteControl(windowStub);
        eventHandlerOn.yield({
            origin: metrikaOrigin,
            data: JSON.stringify({
                id: 'shared-form',
                action: 'appendremote',
                inline: true,
                lang: 'ru',
                appVersion: 'ui-projects',
                fileId: 'form',
            }),
        } as MessageEvent<string>);

        const registerUtils = setValSpy.withArgs(
            UTILS_KEY,
            sinon.match.has(UTILS_SELECTOR_TYPE_KEY, 'form'),
        );
        sinon.assert.calledOnce(registerUtils);
        sinon.assert.calledOnceWithExactly(
            loadScriptStub,
            windowStub,
            `${cProtocol}//${host}/metrika-tags/_/form-selector.ru.js`,
            sinon.match.func,
        );
        sinon.assert.callOrder(registerUtils, loadScriptStub);
        checkUtils('form');
    });

    it('loads the shared status bundle after registering its utils and type', () => {
        remoteControl(windowStub);
        eventHandlerOn.yield({
            origin: metrikaOrigin,
            data: JSON.stringify({
                id: 'shared-status',
                action: 'appendremote',
                inline: true,
                lang: 'ru',
                appVersion: 'ui-projects',
                fileId: 'status',
            }),
        } as MessageEvent<string>);

        const registerUtils = setValSpy.withArgs(
            UTILS_KEY,
            sinon.match({
                [UTILS_SELECTOR_TYPE_KEY]: 'status',
                ['status']: { [UTILS_CHECK_STATUS_KEY]: sinon.match.func },
            }),
        );
        sinon.assert.calledOnce(registerUtils);
        sinon.assert.calledOnceWithExactly(
            loadScriptStub,
            windowStub,
            `${cProtocol}//${host}/metrika-tags/_/form-selector.ru.js`,
            sinon.match.func,
        );
        sinon.assert.callOrder(registerUtils, loadScriptStub);
    });
});
