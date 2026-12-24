import { randomUUID } from "node:crypto";
import { Router } from "express";
import { HttpError, SESSION_COOKIE, log, notFound, rateLimit, requireAuth, signSession } from "@capstone/shared";
import { sendAuthNotification } from "../config/mq.js";
import passport, { cookieOptions, googleEnabled } from "../config/passport.js";
import User from "../models/user.model.js";

const router = Router();
const guestEnabled = () => process.env.ALLOW_GUEST_LOGIN === "true";

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.isGuest ? null : user.email,
  avatar: user.avatar,
  isGuest: user.isGuest,
});

function startSession(res, user) {
  const { token, maxAge } = signSession(user);
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge });
  return token;
}

const requireGoogle = (_req, _res, next) =>
  next(googleEnabled ? undefined : new HttpError(503, "Google sign-in is not configured"));

router.get("/providers", (_req, res) => {
  res.json({ google: googleEnabled, guest: guestEnabled() });
});

router.get("/google", requireGoogle, passport.authenticate("google", { session: false, scope: ["profile", "email"] }));

router.get("/google/callback", requireGoogle, (req, res, next) => {
  passport.authenticate("google", { session: false }, async (error, profile) => {
    if (error || !profile) {
      log.warn("Google sign-in failed", { reason: error?.message || "denied or expired" });
      return res.redirect("/?error=signin");
    }
    try {
      const email = profile.emails?.[0]?.value;
      if (!email) return res.redirect("/?error=signin");

      const user = await User.findOneAndUpdate(
        { googleId: profile.id },
        { $set: { email, name: profile.displayName || email, avatar: profile.photos?.[0]?.value } },
        { upsert: true, returnDocument: "after" },
      );
      sendAuthNotification({ userId: user._id, action: "google_login", timestamp: new Date(), email });
      startSession(res, user);
      res.redirect("/");
    } catch (failure) {
      next(failure);
    }
  })(req, res, next);
});

/** One-click demo account, so anyone reviewing the project can try it without Google. */
router.post(
  "/guest",
  rateLimit({ name: "guest", limit: Number(process.env.GUEST_LIMIT_PER_HOUR) || 10, windowSec: 3600, key: (req) => req.ip }),
  async (_req, res) => {
    if (!guestEnabled()) throw new HttpError(403, "Guest access is turned off");
    const id = randomUUID();
    const user = await User.create({
      googleId: `guest:${id}`,
      email: `${id}@guest.invalid`,
      name: `Guest ${id.slice(0, 4)}`,
      isGuest: true,
    });
    const token = startSession(res, user);
    res.status(201).json({ user: publicUser(user), token });
  },
);

router.post("/logout", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
  res.status(204).end();
});

router.get("/me", requireAuth, async (req, res) => {
  const user = await User.findById(req.user.id);
  if (!user) throw notFound("User not found");
  res.json({ user: publicUser(user) });
});

export default router;
