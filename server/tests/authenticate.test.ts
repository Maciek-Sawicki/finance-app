import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import User from '../models/user.model.js';
import { authenticate } from '../middleware/authenticate.js';

jest.mock('../models/user.model.js');
const MockedUser = jest.mocked(User);

const app = express();
app.use(cookieParser());
app.get('/me', authenticate, (req, res) => { res.json({ email: req.user.email }); });

const env = { ...process.env };
afterEach(() => { process.env = { ...env }; jest.clearAllMocks(); });

const devUserFound = () =>
  MockedUser.findOne.mockReturnValue({
    select: jest.fn().mockResolvedValue({ _id: 'dev1', email: 'dev@cashora.local' }),
  } as unknown as ReturnType<typeof User.findOne>);

describe('authenticate: DEV_AUTO_LOGIN_EMAIL', () => {
  it('acts as the dev user when there is no session, in development', async () => {
    Object.assign(process.env, { NODE_ENV: 'development', DEV_AUTO_LOGIN_EMAIL: 'dev@cashora.local' });
    devUserFound();

    const res = await request(app).get('/me');

    expect(res.status).toBe(200);
    expect(res.body.email).toBe('dev@cashora.local');
    expect(MockedUser.findOne).toHaveBeenCalledWith({ email: 'dev@cashora.local' });
  });

  it.each(['production', 'test', undefined])('is ignored with NODE_ENV=%s', async (nodeEnv) => {
    Object.assign(process.env, { DEV_AUTO_LOGIN_EMAIL: 'dev@cashora.local' });
    if (nodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = nodeEnv;
    devUserFound();

    expect((await request(app).get('/me')).status).toBe(401);
    expect(MockedUser.findOne).not.toHaveBeenCalled();
  });

  it('is off without DEV_AUTO_LOGIN_EMAIL', async () => {
    process.env.NODE_ENV = 'development';
    delete process.env.DEV_AUTO_LOGIN_EMAIL;

    expect((await request(app).get('/me')).status).toBe(401);
  });
});

describe('authenticate: session checks', () => {
  it('answers 401, not 404, for a valid token whose user no longer exists', async () => {
    process.env.JWT_SECRET ??= 'test-secret';
    const token = jwt.sign({ id: 'gone' }, process.env.JWT_SECRET);
    MockedUser.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(null) } as unknown as ReturnType<typeof User.findById>);

    expect((await request(app).get('/me').set('Cookie', `token=${token}`)).status).toBe(401);
  });

  it('rejects sessions from before a password change and accepts later ones', async () => {
    process.env.JWT_SECRET ??= 'test-secret';
    const changed = 1_800_000_000; // seconds
    MockedUser.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({ email: 'a@b.c', passwordChangedAt: new Date(changed * 1000) }),
    } as unknown as ReturnType<typeof User.findById>);
    const status = async (iat: number) => {
      const token = jwt.sign({ id: 'u1', iat }, process.env.JWT_SECRET!);
      return (await request(app).get('/me').set('Cookie', `token=${token}`)).status;
    };

    expect(await status(changed - 1)).toBe(401);
    expect(await status(changed)).toBe(200);
  });

  it('ignores an Authorization: Bearer header - the cookie is the only session', async () => {
    process.env.JWT_SECRET ??= 'test-secret';
    const token = jwt.sign({ id: 'u1' }, process.env.JWT_SECRET);

    expect((await request(app).get('/me').set('Authorization', `Bearer ${token}`)).status).toBe(401);
    expect(MockedUser.findById).not.toHaveBeenCalled();
  });
});
