import { randomBytes, timingSafeEqual } from "node:crypto";
import { publicUrl } from "@capstone/shared";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";

const STATE_COOKIE = "oauth_state";

export const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure: publicUrl().startsWith("https://"),
  path: "/",
});

/** Keeps the OAuth `state` in a cookie, so sign-in is CSRF-safe without server sessions. */
const stateStore = {
  store(req, callback) {
    const state = randomBytes(24).toString("base64url");
    req.res.cookie(STATE_COOKIE, state, { ...cookieOptions(), maxAge: 10 * 60 * 1000 });
    callback(null, state);
  },
  verify(req, received, callback) {
    const expected = Buffer.from(req.cookies?.[STATE_COOKIE] || "");
    const actual = Buffer.from(String(received || ""));
    req.res.clearCookie(STATE_COOKIE, cookieOptions());
    const ok = expected.length > 0 && expected.length === actual.length && timingSafeEqual(expected, actual);
    callback(null, ok, ok ? undefined : { message: "Sign-in expired. Please try again." });
  },
};

if (googleEnabled) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: `${publicUrl()}/api/auth/google/callback`,
        store: stateStore,
      },
      (_accessToken, _refreshToken, profile, done) => done(null, profile),
    ),
  );
}

export default passport;
