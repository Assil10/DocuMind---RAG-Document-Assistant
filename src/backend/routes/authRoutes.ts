import crypto from 'crypto';
import { Router } from 'express';
import {
  type AuthenticatedRequest,
  hashPassword,
  requireAuth,
  signAuthToken,
  verifyPassword,
} from '../middleware/auth.ts';
import { store } from '../repositories/store.ts';
import { createDefaultRagConfig } from '../../shared/constants.ts';
import { loginSchema, signupSchema } from '../validators/schemas.ts';

export const authRouter = Router();

authRouter.post('/signup', async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid signup input.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const { password, fullName } = parsed.data;

  try {
    const existing = await store.read((db) => db.users.find((u) => u.email === email));
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const now = new Date().toISOString();
    const userId = crypto.randomUUID();

    const profile = await store.mutate((db) => {
      const user = {
        id: userId,
        email,
        fullName,
        passwordHash: hash,
        passwordSalt: salt,
        createdAt: now,
      };
      db.users.push(user);
      db.ragConfigs.push(createDefaultRagConfig(userId));
      return {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        createdAt: user.createdAt,
      };
    });

    const token = signAuthToken(profile);
    res.status(201).json({ user: profile, token });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Unable to create account. Please try again.' });
  }
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid login credentials.' });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const { password } = parsed.data;

  try {
    const user = await store.read((db) => db.users.find((u) => u.email === email) ?? null);
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const profile = {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      createdAt: user.createdAt,
    };
    const token = signAuthToken(profile);
    res.json({ user: profile, token });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Unable to sign in. Please try again.' });
  }
});

authRouter.post('/logout', (_req, res) => {
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
