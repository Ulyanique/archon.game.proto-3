import { index, integer, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";

/** Зал славы: завершённые (или оборвавшиеся) забеги. Счёт пересчитывается на сервере. */
export const hallOfFame = pgTable(
  "hall_of_fame",
  {
    id: serial("id").primaryKey(),
    callsign: text("callsign").notNull(),
    archetype: text("archetype").notNull().default("custom"),
    level: integer("level").notNull().default(1),
    kills: integer("kills").notNull().default(0),
    headshots: integer("headshots").notNull().default(0),
    quests: integer("quests").notNull().default(0),
    codex: integer("codex").notNull().default(0),
    playMin: integer("play_min").notNull().default(0),
    score: integer("score").notNull().default(0),
    /** death | retired */
    outcome: text("outcome").notNull().default("death"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("hall_score_idx").on(t.score)],
);

/** Облачные сохранения: анонимный ключ игрока (хранится в localStorage) + слот. */
export const cloudSaves = pgTable(
  "cloud_saves",
  {
    playerKey: text("player_key").notNull(),
    slot: text("slot").notNull(),
    name: text("name").notNull().default(""),
    level: integer("level").notNull().default(1),
    area: text("area").notNull().default(""),
    playMin: integer("play_min").notNull().default(0),
    data: text("data").notNull(),
    sum: text("sum").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerKey, t.slot] })],
);
