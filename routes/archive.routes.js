import express from "express";
import * as linkService from "../services/link.service.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import asyncHandler from "../utils/async.handler.js";
import { AppError } from "../utils/error.handler.js";

const router = express.Router();

router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const links = await linkService.getArchivedLinks();
    res.render("archive/index", { title: "Archive", links });
  }),
);

router.put(
  "/:shortId",
  asyncHandler(async (req, res, next) => {
    const link = await linkService.archiveLink(req.params.shortId);
    if (!link) {
      return next(new AppError("Link not found or already archived.", 404));
    }
    req.flash("success", `Link "${link.name}" moved to archive!`);
    res.redirect("/dashboard");
  }),
);

router.put(
  "/restore/:shortId",
  asyncHandler(async (req, res, next) => {
    const link = await linkService.restoreLink(req.params.shortId);
    if (!link) {
      return next(new AppError("Archived link not found.", 404));
    }
    req.flash("success", `Link "${link.name}" restored successfully!`);
    res.redirect("/archive");
  }),
);

router.delete(
  "/delete/:shortId",
  asyncHandler(async (req, res, next) => {
    const deletedCount = await linkService.deleteArchivedLink(
      req.params.shortId,
    );
    if (deletedCount === 0) {
      return next(new AppError("Archived link not found.", 404));
    }
    req.flash("success", `Link permanently deleted!`);
    res.redirect("/archive");
  }),
);

export default router;
