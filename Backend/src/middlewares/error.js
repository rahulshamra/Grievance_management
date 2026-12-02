import { ZodError } from "zod";

export function notFound(_req, _res, next) {
  const error = new Error("Route not found");
  error.status = 404;
  next(error);
}
export function errorHandler(error, _req, res, _next) {
  const isValidationError = error instanceof ZodError;
  const isUploadError = error.name === "MulterError";
  const isDatabaseUnavailable = error.name === "PrismaClientInitializationError" ||
    error.name === "PrismaClientRustPanicError" ||
    ["P1000", "P1001"].includes(error.code);
  const status = isValidationError ? 400 :
    isUploadError ? error.code === "LIMIT_FILE_SIZE" ? 413 : 400 :
    isDatabaseUnavailable ? 503 :
    error.code === "P2025" ? 404 :
      error.code === "P2002" ? 409 :
        error.status || 500;
  if (status >= 500) console.error(error.name || "Error", error.message);
  const message = isValidationError
    ? error.issues.map(issue => issue.message).join(", ") || "Invalid request data"
    : isUploadError && error.code === "LIMIT_FILE_SIZE" ? "Uploaded file exceeds the 10 MB limit"
    : isDatabaseUnavailable ? "Database unavailable. Check the backend database configuration."
    : status >= 500 ? "Internal server error" : error.message;
  res.status(status).json({
    success: false,
    message
  });
}
