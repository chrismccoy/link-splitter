import * as userService from "../services/user.service.js";
import db from "../config/database.js";

const accountSeeder = async () => {
  try {
    const userCount = await db("users").count("id as count").first();

    if (userCount && userCount.count > 0) {
      return;
    }

    const username = process.env.DEFAULT_ADMIN_USERNAME || "admin";
    const password = process.env.DEFAULT_ADMIN_PASSWORD;

    if (!password) {
      console.error(
        "No users exist and DEFAULT_ADMIN_PASSWORD is not set; no admin account was created. Set it and restart.",
      );
      return;
    }

    await userService.createUser({ username, password });
    console.log(`Default admin user "${username}" created.`);
  } catch (error) {
    console.error("Error seeding default admin user:", error);
  }
};

export default accountSeeder;
