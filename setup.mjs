// Generate a one-time owner handoff. Never put plaintext passwords in SQL.
import { writeFileSync, readFileSync } from "node:fs";
import { hash, day } from "./worker.js";
const passwords = [crypto.randomUUID(), crypto.randomUUID()];
const sql =
  readFileSync("schema.sql", "utf8") +
  "\nINSERT INTO settings(id,admin,teacher,cycle) VALUES(1,'" +
  (await hash(passwords[0])) +
  "','" +
  (await hash(passwords[1])) +
  "'," +
  day(Date.now(), "00:00") +
  ");";
writeFileSync(
  "initial.secret.txt",
  "Administrator: " +
    passwords[0] +
    "\nTeacher: " +
    passwords[1] +
    "\nSign in as administrator and change both passwords under Settings. Each change signs you out. Delete this file after changing them.\n",
  { flag: "wx", mode: 0o600 },
);
writeFileSync("initial.local.sql", sql, { flag: "wx", mode: 0o600 });
