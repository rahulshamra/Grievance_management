import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { httpError } from "../utils/http.js";

export function authenticate(req, _res, next) {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) throw httpError(401, "Authentication required");
    req.user = jwt.verify(token, env.jwtSecret);
    next();
  } catch (error) {
    next(error.status ? error : httpError(401, "Invalid or expired token"));
  }
}

export function allowRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(httpError(403, "You are not allowed to perform this action"));
    next();
  };
}
