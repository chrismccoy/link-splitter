import express from "express";
import { body, validationResult } from "express-validator";
import * as linkService from "../services/link.service.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import asyncHandler from "../utils/async.handler.js";
import { AppError } from "../utils/error.handler.js";
import formatLinkData from "../utils/link.formatter.js";
import getRedirectUrl from "../utils/redirect.logic.js";
import updateLinkData from "../utils/link.updater.js";

const router = express.Router();

export const adminPaths = [
  "dashboard",
  "create",
  "links",
  "settings",
  "logout",
];

const linkValidationRules = [
  body("name", "Link name is required").notEmpty().trim(),
  body("url").toArray(),
  body("perc").toArray(),
  body("url", "At least one URL is required").isArray({ min: 1 }),
  body("perc", "At least one percentage is required").isArray({ min: 1 }),
  body("url.*", "Each URL must be a valid http or https URL")
    .trim()
    .isURL({ require_protocol: true, protocols: ["http", "https"] }),
  body("perc.*", "Each percentage must be a number from 0 to 100").isFloat({
    min: 0,
    max: 100,
  }),
  body("url").custom((urls) => {
    if (new Set(urls).size !== urls.length) {
      throw new Error("Destination URLs must be unique");
    }
    return true;
  }),
  body("perc").custom((percs) => {
    const percentages = Array.isArray(percs) ? percs : [percs];
    const total = percentages.reduce(
      (sum, val) => sum + (parseFloat(val) || 0),
      0,
    );
    if (Math.round(total) !== 100) {
      throw new Error("Percentages must add up to 100");
    }
    return true;
  }),
];

router.get(
  "/dashboard",
  requireAuth,
  asyncHandler(async (req, res) => {
    const links = await linkService.getActiveLinks();
    res.render("links/index", { title: "Dashboard", links });
  }),
);

router.get("/create", requireAuth, (req, res) => {
  res.render("links/create", { title: "Create New Link" });
});

router.post(
  "/create",
  requireAuth,
  linkValidationRules,
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash("error", errors.array()[0].msg);
      return res.redirect("/create");
    }

    const linkData = formatLinkData(req.body);
    await linkService.createLink(linkData);
    req.flash("success", "Link created successfully!");
    res.redirect("/dashboard");
  }),
);

router.get(
  "/links/:shortId/edit",
  requireAuth,
  asyncHandler(async (req, res, next) => {
    const link = await linkService.findLinkByShortId(req.params.shortId);
    if (!link) {
      return next(new AppError("Link not found.", 404));
    }
    res.render("links/edit", { title: `Edit: ${link.name}`, link });
  }),
);

router.put(
  "/links/:shortId",
  requireAuth,
  linkValidationRules,
  asyncHandler(async (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      req.flash("error", errors.array()[0].msg);
      return res.redirect(`/links/${req.params.shortId}/edit`);
    }

    const { shortId } = req.params;
    const updatedData = await updateLinkData(shortId, req.body);
    const link = await linkService.updateLink(shortId, updatedData);

    if (!link) {
      return next(new AppError("Link not found.", 404));
    }

    req.flash("success", "Link updated successfully!");
    res.redirect("/dashboard");
  }),
);

router.delete(
  "/delete/:shortId",
  requireAuth,
  asyncHandler(async (req, res, next) => {
    const deletedCount = await linkService.deleteActiveLink(req.params.shortId);
    if (deletedCount === 0) {
      return next(new AppError("Link not found.", 404));
    }
    req.flash("success", "Link deleted successfully!");
    res.redirect("/dashboard");
  }),
);

router.get(
  "/:shortId",
  asyncHandler(async (req, res, next) => {
    const { shortId } = req.params;
    if (adminPaths.includes(shortId)) {
      return next();
    }

    const link = await linkService.findLinkByShortId(shortId);

    if (!link || link.is_archive) {
      return next(new AppError("Link not found or has been archived.", 404));
    }

    const { redirectUrl, detailId } = getRedirectUrl(link);
    if (!redirectUrl) {
      return next(new AppError("Link not found or has no destinations.", 404));
    }

    await linkService.recordClick(link.id, detailId);

    res.redirect(302, redirectUrl);
  }),
);

export default router;
