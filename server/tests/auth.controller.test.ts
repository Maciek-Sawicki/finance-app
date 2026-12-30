import request from 'supertest';
import express from 'express';
import bcrypt from 'bcrypt';
import User from '../models/user.model.js';
import { updateName, changePassword } from '../controllers/auth.controller.js';

jest.mock('../models/user.model.js');
const MockedUser = jest.mocked(User);

const app = express();
app.use(express.json());
app.use((req, _res, next) => { req.user = { _id: 'u1' } as unknown as typeof req.user; next(); });
app.patch('/me', updateName);
app.post('/password', changePassword);

beforeAll(() => { process.env.JWT_SECRET ??= 'test-secret'; });
afterEach(() => jest.clearAllMocks());

describe('updateName', () => {
  it('saves trimmed names and nothing else from the body', async () => {
    MockedUser.findByIdAndUpdate.mockResolvedValue({ firstName: 'Jan', lastName: 'Nowak' });

    const res = await request(app).patch('/me').send({ firstName: ' Jan ', lastName: 'Nowak', email: 'x@y.z' });

    expect(res.status).toBe(200);
    expect(MockedUser.findByIdAndUpdate).toHaveBeenCalledWith('u1', { firstName: 'Jan', lastName: 'Nowak' }, expect.anything());
  });

  it.each([{ firstName: ' ', lastName: 'N' }, { firstName: 'J' }, { firstName: { $ne: 1 }, lastName: 'N' }, { firstName: 'x'.repeat(51), lastName: 'N' }])(
    'rejects %j', async (body) => {
      expect((await request(app).patch('/me').send(body)).status).toBe(400);
      expect(MockedUser.findByIdAndUpdate).not.toHaveBeenCalled();
    });
});

describe('changePassword', () => {
  const stored = async () => MockedUser.findById.mockReturnValue({
    select: jest.fn().mockResolvedValue({ _id: 'u1', password: await bcrypt.hash('old-password', 4) }),
  } as unknown as ReturnType<typeof User.findById>);

  it('stores a hash, ends older sessions and starts a new one', async () => {
    await stored();
    const res = await request(app).post('/password').send({ currentPassword: 'old-password', newPassword: 'new-password' });

    expect(res.status).toBe(200);
    expect(res.headers['set-cookie']?.[0]).toMatch(/^token=/);
    const update = MockedUser.updateOne.mock.calls[0]![1] as { password: string; passwordChangedAt: Date };
    expect(await bcrypt.compare('new-password', update.password)).toBe(true);
    expect(update.passwordChangedAt.getMilliseconds()).toBe(0);
  });

  it.each([
    { currentPassword: 'wrong-password', newPassword: 'new-password' },
    { currentPassword: 'old-password', newPassword: 'short' },
    { currentPassword: { $ne: 1 }, newPassword: 'new-password' },
    { newPassword: 'new-password' },
  ])('changes nothing for %j', async (body) => {
    await stored();
    const res = await request(app).post('/password').send(body);

    expect(res.status).toBe(400);
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(MockedUser.updateOne).not.toHaveBeenCalled();
  });
});
