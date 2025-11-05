export class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith("4") ? "fail" : "error";
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

export const globalErrorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  err.statusCode = err.statusCode || 500;
  err.status = err.status || "error";

  if (err.isOperational) {
    res.status(err.statusCode).render("template/error", {
      title: `${err.statusCode} ${err.status}`,
      error: err.message,
    });
  } else {
    console.error("ERROR 💥", err);
    res.status(500).render("template/error", {
      title: "500 Error",
      error: "Something went very wrong on our end. Please try again later.",
    });
  }
};
