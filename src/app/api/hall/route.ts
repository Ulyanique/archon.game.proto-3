import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { hallOfFame } from "@/db/schema";
import { computeScore } from "@/lib-score";

export const dynamic = "force-dynamic";

const clamp = (v: unknown, min: number, max: number) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
};

export async function GET() {
  try {
    const rows = await db.select().from(hallOfFame).orderBy(desc(hallOfFame.score), desc(hallOfFame.createdAt)).limit(25);
    return NextResponse.json({ entries: rows });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ entries: [], error: "db" }, { status: 503 });
  }
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const callsign = String(body.callsign ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 24) || "Безымянный";
  const archetype = String(body.archetype ?? "custom").replace(/[^a-z_]/gi, "").slice(0, 24) || "custom";
  const stats = {
    level: clamp(body.level, 1, 30),
    kills: clamp(body.kills, 0, 5000),
    headshots: clamp(body.headshots, 0, 5000),
    quests: clamp(body.quests, 0, 60),
    codex: clamp(body.codex, 0, 100),
    playMin: clamp(body.playMin, 0, 6000),
  };
  stats.headshots = Math.min(stats.headshots, stats.kills);
  const outcome = body.outcome === "retired" ? "retired" : "death";
  try {
    const [row] = await db
      .insert(hallOfFame)
      .values({ callsign, archetype, ...stats, outcome, score: computeScore(stats) })
      .returning();
    return NextResponse.json({ entry: row }, { status: 201 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "db" }, { status: 503 });
  }
}
