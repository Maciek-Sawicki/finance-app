import request from 'supertest';
import express from 'express';
import cookieParser from 'cookie-parser';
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
