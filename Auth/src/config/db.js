import { createDb } from "@capstone/shared";

export const db = createDb("auth", "AUTH_MONGO_URI", "MONGO_URI");
