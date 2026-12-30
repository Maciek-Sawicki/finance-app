import User from "../models/user.model.js";
import jwt from "jsonwebtoken";
import type { Request, Response, NextFunction } from "express";

export const authenticate = async (req: Request, res: Response, next: NextFunction) => {
  try {
    // The httpOnly cookie is the only session mechanism (see auth.controller signIn).
    const token = req.cookies.token;

    if (!token) {
      // Local development only: requests without a session act as the seeded
      // dev user (scripts/seedDev.ts), so the client skips the login screen.
      const devEmail = process.env.DEV_AUTO_LOGIN_EMAIL;
      if (devEmail && process.env.NODE_ENV === "development") {
        const devUser = await User.findOne({ email: devEmail }).select("-password");
        if (devUser) {
          req.user = devUser;
          return next();
        }
      }
      return res.status(401).json({ message: "Unauthorized: No token provided." });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw new Error("Missing JWT_SECRET environment variable.");
    }

    const decoded = jwt.verify(token, secret);
    const id = typeof decoded === "object" ? decoded.id : undefined;
    if (!id) {
      return res.status(401).json({ message: "Invalid token payload." });
    }

    const user = await User.findById(id).select("-password");
    if (!user) {
      // 401, not 404: a token for a deleted user is just an invalid session.
      return res.status(401).json({ message: "Unauthorized: User not found." });
    }

    // Changing the password signs out every other device. `iat` is in seconds.
    const issuedAt = typeof decoded === "object" ? decoded.iat ?? 0 : 0;
    if (user.passwordChangedAt && issuedAt * 1000 < user.passwordChangedAt.getTime()) {
      return res.status(401).json({ message: "Session expired. Please sign in again." });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error("Error in authenticate middleware:", error);

    if (error instanceof Error && error.name === "TokenExpiredError") {
      return res.status(401).json({ message: "Session expired. Please sign in again." });
    }
    if (error instanceof Error && error.name === "JsonWebTokenError") {
      return res.status(401).json({ message: "Invalid token." });
    }

    res.status(500).json({ message: "Internal server error." });
  }
};
