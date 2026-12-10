import { NextResponse, connection } from "next/server";
import { rest } from "@/lib/supabase-rest";

interface IngestHealth {
  now: string;
  last_hourly_file_at: string | null;
  last_poll_at: string | null;
  last_archive_sync_at: string | null;
  pending_jobs: number;
  oldest_pending_job_at: string | null;
  failed_jobs_24h: number;
  replay_backlog: number;
}

const HOUR = 3_600_000;
// Hourly files land within ~1h20 (one per hour, polled every 20 min); the archive runs at most daily.
const LIMITS = {
  hourlyFileAgeH: 2,
  archiveAgeH: 36,
  pendingJobs: 2000,
  oldestPendingH: 24,
  replayBacklog: 100_000,
};

/**
 * Ingest health (D-075), watched by a Google Cloud Monitoring uptime check that emails the owner: 200 when the
 * worker is keeping up, 503 with the reasons when not. Checks the data rather than the process, so a crashed
 * worker, a stopped VM or a stuck write all show up. Edge-cached for 60 s.
 */
export async function GET() {
  await connection();
  let h: IngestHealth;
  try {
    ({ data: h } = await rest<IngestHealth>("rpc/ingest_health"));
  } catch (e) {
    return reply(503, { ok: false, problems: [`database unreachable: ${(e as Error).message.slice(0, 200)}`] });
  }
  const now = Date.parse(h.now);
  const ageH = (t: string | null) => (t ? (now - Date.parse(t)) / HOUR : Infinity);
  const problems: string[] = [];
  const hourly = ageH(h.last_hourly_file_at);
  if (hourly > LIMITS.hourlyFileAgeH) problems.push(`no hourly Tenhou file ingested for ${hourly.toFixed(1)} h`);
  const archive = ageH(h.last_archive_sync_at);
  if (archive > LIMITS.archiveAgeH) problems.push(`no complete archive run for ${archive.toFixed(1)} h`);
  if (h.pending_jobs > LIMITS.pendingJobs) problems.push(`${h.pending_jobs} log jobs pending`);
  const oldest = h.oldest_pending_job_at ? ageH(h.oldest_pending_job_at) : 0;
  if (oldest > LIMITS.oldestPendingH) problems.push(`oldest pending log job waiting ${oldest.toFixed(1)} h`);
  if (h.replay_backlog > LIMITS.replayBacklog) problems.push(`rank replay backlog ${h.replay_backlog}`);
  return reply(problems.length ? 503 : 200, { ok: problems.length === 0, problems, limits: LIMITS, ...h });
}

function reply(status: number, body: object) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "public, max-age=0, s-maxage=60", "X-Robots-Tag": "noindex" },
  });
}
