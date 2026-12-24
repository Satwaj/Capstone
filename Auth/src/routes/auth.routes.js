import { randomUUID } from "node:crypto";
import { Router } from "express";
import {
  HttpError, SESSION_COOKIE, log, notFound, rateLimit, requireAdmin, requireAuth, serviceUrl, signSession, signTicket, verifySession,
} from "@capstone/shared";
import { sendAuthNotification } from "../config/mq.js";
import passport, { cookieOptions, googleEnabled } from "../config/passport.js";
import User from "../models/user.model.js";

const router = Router();
const guestEnabled = () => process.env.ALLOW_GUEST_LOGIN === "true";

/** Admins are Google accounts named in ADMIN_EMAILS. Google has verified the address, and guests never qualify. */
const isAdmin = (user) =>
  !user.isGuest &&
  (process.env.ADMIN_EMAILS || "").toLowerCase().split(",").map((email) => email.trim()).filter(Boolean).includes(user.email.toLowerCase());

const publicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.isGuest ? null : user.email,
  avatar: user.avatar,
  isGuest: user.isGuest,
  isAdmin: isAdmin(user),
});

function startSession(res, user) {
  const { token, maxAge } = signSession(user, { admin: isAdmin(user) });
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge });
  return token;
}

/**
 * Moves everything a guest made into the Google account they just signed in with. Each service
 * moves its own data. Repeating it is harmless, so a failed attempt can simply be tried again.
 */
async function adoptGuest(req, user) {
  const session = verifySession(req.cookies?.[SESSION_COOKIE] || "");
  const guest = session && (await User.findOne({ _id: session.id, isGuest: true }));
  if (!guest) return;

  const headers = { Authorization: `Bearer ${signTicket("transfer", { from: String(guest._id), to: String(user._id) })}` };
  await Promise.all(
    [`${serviceUrl("sandbox")}/api/sandbox/transfer`, `${serviceUrl("ai")}/api/ai/transfer`].map(async (url) => {
      const response = await fetch(url, { method: "POST", headers, signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`${new URL(url).pathname} returned ${response.status}`);
    }),
  );
  await guest.deleteOne();
  log.info("Guest projects moved to a Google account", { userId: user._id });
}

// Only ever a page of this app, so sign-in cannot be used to send people to another site.
const NEXT_COOKIE = "oauth_next";
const isProjectPage = (path) => typeof path === "string" && /^\/project\/[0-9a-f]{24}$/.test(path);

function rememberPage(req, res, next) {
  if (isProjectPage(req.query.next)) res.cookie(NEXT_COOKIE, req.query.next, { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
  else res.clearCookie(NEXT_COOKIE, cookieOptions());
  next();
}

const requireGoogle = (_req, _res, next) =>
  next(googleEnabled ? undefined : new HttpError(503, "Google sign-in is not configured"));

router.get("/providers", (_req, res) => {
  res.json({ google: googleEnabled, guest: guestEnabled() });
});

// select_account: people signed in to several Google accounts choose one, instead of the browser choosing for them.
router.get(
  "/google",
  requireGoogle,
  rememberPage,
  passport.authenticate("google", { session: false, scope: ["profile", "email"], prompt: "select_account" }),
);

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
      try {
        await adoptGuest(req, user);
      } catch (failure) {
        // Stay signed in as the guest, so nothing is lost and they can try again.
        log.error("Could not move guest projects", { error: failure });
        return res.redirect("/?error=transfer");
      }
      sendAuthNotification({ userId: user._id, action: "google_login", timestamp: new Date(), email });
      startSession(res, user);
      const page = req.cookies?.[NEXT_COOKIE];
      res.clearCookie(NEXT_COOKIE, cookieOptions());
      res.redirect(isProjectPage(page) ? page : "/");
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
  // Adding or removing an admin takes effect on the next visit, without signing in again.
  if (Boolean(req.user.admin) !== isAdmin(user)) startSession(res, user);
  res.json({ user: publicUser(user) });
});

router.get("/admin/users", requireAuth, requireAdmin, async (_req, res) => {
  const users = await User.find().sort({ createdAt: -1 }).limit(2000).lean();
  res.json({ users: users.map((user) => ({ ...publicUser(user), createdAt: user.createdAt })) });
});

export default router;
