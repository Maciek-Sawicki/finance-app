import type { Request, Response } from "express";
import User from "../models/user.model.js";
import bcrypt from "bcrypt";
import * as authService from "../services/auth.service.js";
import { generateTokenAndSetCookie } from "../libs/utils/generateToken.js";
import { asyncHandler } from "../middleware/asyncHandler.js";

export const signUp = asyncHandler(async (req, res) => {
  const { username, email, firstName, lastName, password, country } = req.body;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const existingUser = await User.findOne({ $or: [{ username }, { email }] });

  if (!username || !email || !firstName || !lastName || !password) {
    return res.status(400).json({ message: "All fields are required." });
  }
  if (!emailRegex.test(email)) {
    return res.status(400).json({ message: "Invalid email format." });
  }
  if (existingUser) {
    return res.status(400).json({ message: "Username or email already exists." });
  }
  if (password.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters long." });
  }

  const newUser = await authService.signUp({ username, email, firstName, lastName, password, country });

  generateTokenAndSetCookie(newUser._id, res);

  res.status(201).json({
    message: "User created successfully.",
    user: {
      id: newUser._id,
      username: newUser.username,
      email: newUser.email,
      firstName: newUser.firstName,
      lastName: newUser.lastName,
    },
  });
});

export const signIn = asyncHandler(async (req, res) => {
  const { username, email, password } = req.body;

  if (!username && !email) {
    return res.status(400).json({ message: "Username or email is required." });
  }
  if (!password) {
    return res.status(400).json({ message: "Password is required." });
  }

  const user = await User.findOne({ $or: [{ username }, { email }] }).select("+password");

  // Same status/message whether the account doesn't exist or the password
  // is wrong - "User not found" vs "Invalid password" let an attacker
  // enumerate valid usernames/emails by watching which response they get.
  if (!user) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  const isPasswordValid = await bcrypt.compare(password, user.password);

  if (!isPasswordValid) {
    return res.status(401).json({ message: "Invalid credentials." });
  }

  // Only the httpOnly cookie carries the session - it used to also be
  // returned here as a plain string, which the client stored in
  // localStorage and read back into an Authorization header (see
  // client/src/lib/api.ts's old request interceptor). That defeated the
  // point of httpOnly: an XSS bug could read localStorage and steal a
  // fully-valid 30-day credential, whereas it can't read the cookie at all.
  generateTokenAndSetCookie(user._id, res);

  res.status(200).json({
    message: "User signed in successfully.",
    user: {
      id: user._id,
      username: user.username,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
    },
  });
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  const user = await User.findById(userId).select("-password");

  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  res.status(200).json({ user });
});

const MAX_NAME_LENGTH = 50;

export const updateName = asyncHandler(async (req, res) => {
  const [firstName, lastName] = [req.body?.firstName, req.body?.lastName].map((name: unknown) =>
    typeof name === "string" ? name.trim() : ""
  );
  if (!firstName || !lastName) {
    return res.status(400).json({ message: "First and last name are required." });
  }
  if (firstName.length > MAX_NAME_LENGTH || lastName.length > MAX_NAME_LENGTH) {
    return res.status(400).json({ message: `Names can have at most ${MAX_NAME_LENGTH} characters.` });
  }

  const user = await User.findByIdAndUpdate(req.user._id, { firstName, lastName }, { returnDocument: "after" });
  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  res.status(200).json({ user });
});

export const changePassword = asyncHandler(async (req, res) => {
  const currentPassword: unknown = req.body?.currentPassword;
  const newPassword: unknown = req.body?.newPassword;
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ message: "Current and new password are required." });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ message: "Password must be at least 8 characters long." });
  }

  const user = await User.findById(req.user._id).select("+password");
  // 400, not 401: the session itself is fine.
  if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
    return res.status(400).json({ message: "The current password is wrong." });
  }

  const password = await bcrypt.hash(newPassword, 10);
  // Whole seconds, like a token's `iat`, so the new token below stays valid.
  const passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  await User.updateOne({ _id: user._id }, { password, passwordChangedAt });

  // Every older session ends (see authenticate); this one goes on.
  generateTokenAndSetCookie(user._id, res);
  res.status(200).json({ message: "Password changed." });
});

export const signOut = (req: Request, res: Response) => {
  res.clearCookie("token", {
    path: "/",
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: "strict",
  });
  res.status(200).json({ message: "User signed out successfully." });
};
