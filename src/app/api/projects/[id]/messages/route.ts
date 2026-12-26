import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * GET /api/projects/[id]/messages — Charge l'historique persistant de la discussion
 * Iris Studio pour ce projet (table `chat_messages`), afin de retrouver tout le fil
 * conversationnel en rouvrant un livre (comme dans Claude).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Accès non autorisé" }, { status: 401 });
    }

    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Projet introuvable" }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("chat_messages")
      .select("id, sender, text, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: true })
      .limit(100);

    if (error) throw error;

    return NextResponse.json({ messages: data || [] });
  } catch (error) {
    console.error("GET /api/projects/[id]/messages error:", error);
    return NextResponse.json({ error: "Erreur lecture des messages" }, { status: 500 });
  }
}

/**
 * POST /api/projects/[id]/messages — Enregistre un ou plusieurs messages dans `chat_messages`.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Accès non autorisé" }, { status: 401 });
    }

    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Projet introuvable" }, { status: 404 });
    }

    const body = await req.json();
    const incoming: Array<{ sender: string; text: string }> = Array.isArray(body?.messages)
      ? body.messages
      : body?.sender && body?.text
      ? [{ sender: body.sender, text: body.text }]
      : [];

    const rows = incoming
      .filter((m) => (m.sender === "user" || m.sender === "ai") && typeof m.text === "string" && m.text.trim())
      .map((m) => ({
        project_id: projectId,
        sender: m.sender,
        text: m.text.slice(0, 12000),
      }));

    if (rows.length === 0) {
      return NextResponse.json({ inserted: 0 });
    }

    const { error } = await supabase.from("chat_messages").insert(rows);
    if (error) throw error;

    return NextResponse.json({ inserted: rows.length });
  } catch (error) {
    console.error("POST /api/projects/[id]/messages error:", error);
    return NextResponse.json({ error: "Erreur sauvegarde des messages" }, { status: 500 });
  }
}

/**
 * DELETE /api/projects/[id]/messages — Efface la discussion du projet.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: projectId } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Accès non autorisé" }, { status: 401 });
    }

    const { data: project } = await supabase
      .from("projects")
      .select("id")
      .eq("id", projectId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!project) {
      return NextResponse.json({ error: "Projet introuvable" }, { status: 404 });
    }

    const { error } = await supabase
      .from("chat_messages")
      .delete()
      .eq("project_id", projectId);

    if (error) throw error;

    return NextResponse.json({ cleared: true });
  } catch (error) {
    console.error("DELETE /api/projects/[id]/messages error:", error);
    return NextResponse.json({ error: "Erreur suppression des messages" }, { status: 500 });
  }
}
