import { createAdminClient } from "@/utils/supabase/admin";

export async function GET() {
  try {
    const supabase = createAdminClient();

    const { error } = await supabase
      .from("_cursor_supabase_healthcheck")
      .select("*")
      .limit(1);

    if (error && !error.message.toLowerCase().includes("does not exist")) {
      return Response.json(
        { ok: false, error: error.message },
        { status: 500 },
      );
    }

    return Response.json({ ok: true, source: "supabase-server-route" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
}
