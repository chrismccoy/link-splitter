export const requireAuth = (req, res, next) => {
  if (!req.session.user) {
    req.flash("error", "You must be logged in to view that page.");
    return res.redirect("/");
  }
  next();
};
