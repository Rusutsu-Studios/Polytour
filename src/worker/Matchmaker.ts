import { DurableObject } from "cloudflare:workers";
import {
  nextRoomAdmission,
  ROOM_ADMISSION_KEY,
  type RoomAdmission,
} from "./room-admission.js";

/** Counts the rooms of one internet connection. The queues are still planned. */
export class Matchmaker extends DurableObject<Env> {
  async admitRoomCreation(): Promise<RoomAdmission> {
    const { storage } = this.ctx;
    // Read and written without an await between, so nobody can slip in.
    const result = nextRoomAdmission(
      storage.kv.get<number>(ROOM_ADMISSION_KEY),
      Date.now(),
    );
    if (!result.success) return result;
    storage.kv.put(ROOM_ADMISSION_KEY, result.whole);
    if ((await storage.getAlarm()) === null)
      await storage.setAlarm(result.whole);
    return { success: true };
  }

  /** Once the allowance is whole again, nothing about the connection is kept. */
  override async alarm(): Promise<void> {
    const { storage } = this.ctx;
    const whole = storage.kv.get<number>(ROOM_ADMISSION_KEY) ?? 0;
    if (whole > Date.now()) await storage.setAlarm(whole);
    else await storage.deleteAll();
  }

  override fetch(): Response {
    return Response.json({ kind: "matchmaker", status: "ok" });
  }
}
