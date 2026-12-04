import { ensureInitialSeed } from "@/lib/bootstrap";
import { getStorageMode } from "@/db/store";

async function main() {
  console.log(`[seed] Storage mode: ${getStorageMode()}`);
  const result = await ensureInitialSeed();
  console.log(
    `[seed] Done — seeded=${result.seeded}, added=${result.addedCount}, totalLocations=${result.totalLocations}`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("[seed] Failed:", err);
  process.exit(1);
});
