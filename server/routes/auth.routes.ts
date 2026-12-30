import express from 'express';
import { authenticate } from '../middleware/authenticate.js';
import { passwordLimiter, signInLimiter, signUpLimiter } from '../middleware/rateLimiters.js';
import { signUp, signIn, signOut, getCurrentUser, updateName, changePassword } from '../controllers/auth.controller.js';

const router = express.Router();

router.post('/signup', signUpLimiter, signUp);
router.post('/signin', signInLimiter, signIn);
router.post('/signout', signOut);
router.get('/me', authenticate, getCurrentUser);
router.patch('/me', authenticate, updateName);
router.post('/password', authenticate, passwordLimiter, changePassword);

export default router;
