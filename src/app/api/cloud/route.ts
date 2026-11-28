import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { cloudSaves } from "@/db/schema";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3_000_000;
const MAX_SLOTS = 8;
const validKey = (k: unknown): k is string => typeof k === "string" && /^[a-zA-Z0-9-]{16,64}$/.test(k);
const validSlot = (s: unknown): s is string => typeof s === "string" && /^[a-zA-Z0-9_-]{1,24}$/.test(s);

/** GET /api/cloud?key=…            → список слотов (без данных)
 *  GET /api/cloud?key=…&slot=…     → один слот целиком */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  const slot = url.searchParams.get("slot");
  if (!validKey(key)) return NextResponse.json({ error: "bad_key" }, { status: 400 });
  try {
    if (slot) {
      if (!validSlot(slot)) return NextResponse.json({ error: "bad_slot" }, { status: 400 });
      const [row] = await db.select().from(cloudSaves).where(and(eq(cloudSaves.playerKey, key), eq(cloudSaves.slot, slot)));
      if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
      return NextResponse.json({ save: row });
    }
    const rows = await db
      .select({
        slot: cloudSaves.slot,
        name: cloudSaves.name,
        level: cloudSaves.level,
        area: cloudSaves.area,
        playMin: cloudSaves.playMin,
        updatedAt: cloudSaves.updatedAt,
        sum: cloudSaves.sum,
      })
      .from(cloudSaves)
      .where(eq(cloudSaves.playerKey, key))
      .orderBy(desc(cloudSaves.updatedAt));
    return NextResponse.json({ saves: rows });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "db" }, { status: 503 });
  }
}

export async function PUT(req: Request) {
  let b: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > MAX_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 });
    b = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  if (!validKey(b.key) || !validSlot(b.slot) || typeof b.data !== "string" || typeof b.sum !== "string") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const meta = (b.meta ?? {}) as Record<string, unknown>;
  const values = {
    playerKey: b.key,
    slot: b.slot,
    name: String(meta.name ?? "").slice(0, 40),
    level: Math.max(1, Math.min(99, Math.floor(Number(meta.level) || 1))),
    area: String(meta.area ?? "").slice(0, 60),
    playMin: Math.max(0, Math.min(99999, Math.floor(Number(meta.playMin) || 0))),
    data: b.data,
    sum: b.sum.slice(0, 32),
    updatedAt: new Date(),
  };
  try {
    const existing = await db.select({ slot: cloudSaves.slot }).from(cloudSaves).where(eq(cloudSaves.playerKey, b.key));
    if (existing.length >= MAX_SLOTS && !existing.some((r) => r.slot === b.slot)) {
      return NextResponse.json({ error: "slots_full" }, { status: 409 });
    }
    await db
      .insert(cloudSaves)
      .values(values)
      .onConflictDoUpdate({ target: [cloudSaves.playerKey, cloudSaves.slot], set: values });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "db" }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  const slot = url.searchParams.get("slot");
  if (!validKey(key) || !validSlot(slot)) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  try {
    await db.delete(cloudSaves).where(and(eq(cloudSaves.playerKey, key), eq(cloudSaves.slot, slot)));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "db" }, { status: 503 });
  }
}
