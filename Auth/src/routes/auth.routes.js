import { Router } from "express";
import User from "../models/user.model.js";
import passport from "passport";
import { sendAuthNotification } from "../config/mq.js";
import jwt from "jsonwebtoken";

const router = Router();

router.get(
  "/google",
  passport.authenticate("google", {
    session: false,
    scope: ["profile", "email"],
  }),
);

router.get(
  "/google/callback",
  passport.authenticate("google", {
    session: false,
    failureRedirect: "/",
  }),
  async (req, res) => {
    try {
      const { id, displayName, emails, photos } = req.user;
      let user = await User.findOne({ googleId: id });

      if (!user) {
        user = new User({
          googleId: id,
          email: emails[0].value,
          name: displayName,
          avatar: photos[0].value,
        });
        await user.save();
      }

      await sendAuthNotification({
        userId: user._id,
        action: "google_login",
        timestamp: new Date(),
        email: emails[0].value,
      });

      // Generate JWT token
      const token = jwt.sign({ id: user._id }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });

      // Set token in cookie
      res.cookie("token", token, {
        httpOnly: true, // JS can't read it — XSS protection
        secure: false, // only sent over HTTPS
        sameSite: "lax", // allow cross-site (iframes, different subdomains)
        // domain: ".cryboy.in", // works across all *.cryboy.in subdomains
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });
      const frontendUrl = process.env.FRONTEND_URL || "http://localhost:5173";
      res.redirect(`${frontendUrl}?token=${token}`);
    } catch (err) {
      console.error("Error during Google authentication:", err);
      res.redirect("/"); // Redirect to your frontend on error
    }
  },
);

router.get("/me", async (req, res) => {
  try {
    const token = req.cookies?.token || req.headers["authorization"]?.split(" ")[1];
    if (!token) {
      return res.status(401).json({ message: "Authentication token is missing" });
    }
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select("-__v");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }
    res.json({ user });
  } catch (err) {
    res.status(401).json({ message: "Invalid or expired token" });
  }
});

export default router;
