import express from "express";
import rateLimit from "express-rate-limit";
import { body, validationResult } from "express-validator";
import * as userService from "../services/user.service.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import asyncHandler from "../utils/async.handler.js";

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: "Too many login attempts, please try again after 15 minutes.",
});

const loginValidationRules = [
  body("username", "Please provide a username").notEmpty().trim(),
  body("password", "Please provide a password").notEmpty(),
];

const resetValidationRules = [
  body("username", "Username is required").notEmpty().trim(),
  body("oldPassword", "Old password is required").notEmpty(),
  body("newPassword")
    .optional({ checkFalsy: true })
    .isLength({ min: 5 })
    .withMessage("New password must be at least 5 characters long"),
];

router.get("/", (req, res) => {
  if (req.session.user) {
    return res.redirect("/dashboard");
  }
  res.render("auth/login", { title: "Admin Login" });
});

router.post(
  "/login",
  loginLimiter,
  loginValidationRules,
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash("error", errors.array()[0].msg);
      return res.redirect("/");
    }

    const { username, password } = req.body;
    const user = await userService.findUserByUsername(username);

    if (!user || !(await userService.matchPassword(password, user.password))) {
      req.flash("error", "Incorrect username or password.");
      return res.redirect("/");
    }

    req.session = null;
    req.session = {
      user: { id: user.id, username: user.username },
    };

    req.flash("success", `Welcome back, ${user.username}!`);
    res.redirect("/dashboard");
  }),
);

router.get("/settings", requireAuth, (req, res) => {
  res.render("auth/settings", {
    title: "Settings",
    username: req.session.user.username,
  });
});

router.put(
  "/reset",
  requireAuth,
  resetValidationRules,
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash("error", errors.array()[0].msg);
      return res.redirect("/settings");
    }

    const { username, oldPassword, newPassword } = req.body;
    const user = await userService.findUserById(req.session.user.id);

    if (!user) {
      req.session = null;
      req.flash("error", "User not found. Please log in again.");
      return res.redirect("/");
    }

    if (!(await userService.matchPassword(oldPassword, user.password))) {
      req.flash("error", "The old password you entered is incorrect.");
      return res.redirect("/settings");
    }

    const owner = await userService.findUserByUsername(username);
    if (owner && owner.id !== user.id) {
      req.flash("error", "That username is already taken.");
      return res.redirect("/settings");
    }

    await userService.updateUser(user.id, { username, newPassword });

    req.session.user.username = username;
    req.flash("success", "Account details updated successfully!");
    res.redirect("/settings");
  }),
);

router.post("/logout", (req, res) => {
  req.session = null;
  res.redirect("/");
});

export default router;
