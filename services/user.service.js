import db from "../config/database.js";
import bcrypt from "bcryptjs";

export const findUserByUsername = (username) => {
  return db("users").where({ username }).first();
};

export const findUserById = (id) => {
  return db("users").where({ id }).first();
};

export const createUser = async ({ username, password }) => {
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(password, salt);
  return db("users").insert({ username, password: hashedPassword });
};

export const updateUser = async (id, { username, newPassword }) => {
  const updateData = { username };

  if (newPassword) {
    const salt = await bcrypt.genSalt(10);
    updateData.password = await bcrypt.hash(newPassword, salt);
  }

  return db("users").where({ id }).update(updateData);
};

export const matchPassword = (enteredPassword, storedPassword) => {
  return bcrypt.compare(enteredPassword, storedPassword);
};
