import { Injector } from '@angular/core';
import { RxStomp } from '@stomp/rx-stomp';
import { ReconnectionTimeMode } from '@stomp/stompjs';
import { of, throwError } from 'rxjs';
import { AuthService } from 'src/app/services/auth.service';
import { UserService } from 'src/app/services/user.service';
import { myRxStompConfig, prepareConnect } from './my-rx-stomp.config';

describe('myRxStompConfig', () => {
  // A repeatedly failing connection (backend down, or a rejected CONNECT)
  // must back off instead of retrying at a fixed interval forever.
  it('backs off exponentially, capped, instead of retrying at a fixed rate forever', () => {
    expect(myRxStompConfig.reconnectDelay).toBeGreaterThan(0);
    expect(myRxStompConfig.reconnectTimeMode).toBe(ReconnectionTimeMode.EXPONENTIAL);
    expect(myRxStompConfig.maxReconnectDelay).toBeGreaterThanOrEqual(myRxStompConfig.reconnectDelay as number);
  });
});

/**
 * Security hardening (Dec 2026): the access token moved into an HttpOnly cookie, which this
 * module has no way to read or attach anymore -- connectHeaders is always {} now, and the
 * cookie reaches the WebSocket handshake automatically. What's left to test is the proactive
 * refresh: an about-to-be-stale session gets one chance to refresh via getUser() before the
 * handshake, so a signed-in tab reconnecting after a while doesn't connect anonymously for no
 * reason.
 */
describe('prepareConnect', () => {
  let auth: jasmine.SpyObj<AuthService>;
  let users: jasmine.SpyObj<UserService>;
  let client: { stompClient: { connectHeaders: Record<string, string> } };
  let injector: Injector;

  beforeEach(() => {
    auth = jasmine.createSpyObj('AuthService', ['hasSession', 'isAuthenticated']);
    users = jasmine.createSpyObj('UserService', ['getUser']);
    users.getUser.and.returnValue(of({} as any));
    client = { stompClient: { connectHeaders: {} } };
    injector = Injector.create({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: UserService, useValue: users },
      ],
    });
  });

  const run = () => prepareConnect(client as unknown as RxStomp, injector);

  it('connects with a fresh session without any API call', async () => {
    auth.hasSession.and.returnValue(true);
    auth.isAuthenticated.and.returnValue(true);

    await run();

    expect(users.getUser).not.toHaveBeenCalled();
    expect(client.stompClient.connectHeaders).toEqual({});
  });

  it('refreshes a stale-looking session first, before connecting', async () => {
    auth.hasSession.and.returnValue(true);
    auth.isAuthenticated.and.returnValue(false);

    await run();

    expect(users.getUser).toHaveBeenCalledTimes(1);
    expect(client.stompClient.connectHeaders).toEqual({});
  });

  it('still connects, anonymously, when the refresh fails and the session was logged out', async () => {
    auth.hasSession.and.returnValue(true);
    auth.isAuthenticated.and.returnValue(false);
    users.getUser.and.returnValue(throwError(() => new Error('refresh failed')));

    await expectAsync(run()).toBeResolved();

    expect(client.stompClient.connectHeaders).toEqual({});
  });

  it('makes no API call for a logged-out visitor', async () => {
    auth.hasSession.and.returnValue(false);
    auth.isAuthenticated.and.returnValue(false);

    await run();

    expect(users.getUser).not.toHaveBeenCalled();
    expect(client.stompClient.connectHeaders).toEqual({});
  });
});
