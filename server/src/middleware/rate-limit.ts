import { rateLimit } from 'express-rate-limit';

// Absorb bursts from shared Wi-Fi before Firebase verification. Authenticated
// limits follow the account even when the device switches networks.
const defaults = {
  windowMs: 60_000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' },
};
export const apiLimiter = rateLimit({ ...defaults, limit: 600 });
export const accountLimiter = rateLimit({
  ...defaults, limit: 100, keyGenerator: req => req.user!.uid,
});
export const strictLimiter = rateLimit({
  ...defaults, limit: 5, keyGenerator: req => req.user!.uid + ':' + req.method + ':' + req.path,
});
