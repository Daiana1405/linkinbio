"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";

export type SaveOrderState = { ok: boolean; message?: string };

export async function saveOrder(
  _prev: SaveOrderState,
  formData: FormData
): Promise<SaveOrderState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Neautentificat" };

  const raw = formData.get("order");
  if (typeof raw !== "string") return { ok: false, message: "Payload invalid" };

  let ids: string[];
  try {
    ids = z.array(z.uuid()).parse(JSON.parse(raw));
  } catch {
    return { ok: false, message: "Ordine invalidă" };
  }

  if (ids.length === 0) return { ok: false, message: "Ordine invalidă" };

  // Updates run in parallel batches: one sequential request per post used to
  // time out on Netlify, leaving only part of the list saved.
  const BATCH = 20;
  for (let start = 0; start < ids.length; start += BATCH) {
    const results = await Promise.all(
      ids.slice(start, start + BATCH).map((id, j) =>
        supabase
          .from("posts")
          .update({ sort_index: start + j + 1 })
          .eq("id", id)
          .select("id")
          .maybeSingle()
      )
    );

    for (const { error, data } of results) {
      if (error) return { ok: false, message: error.message };
      if (!data)
        return {
          ok: false,
          message: "Nu s-a putut salva ordinea (permisiuni sau id invalid).",
        };
    }
  }

  // Posts not shown in the dashboard keep sort_index 0 and would otherwise
  // jump in front of the reordered list, so push them behind it.
  const { error: restErr } = await supabase
    .from("posts")
    .update({ sort_index: ids.length + 1 })
    .not("id", "in", `(${ids.join(",")})`);
  if (restErr) return { ok: false, message: restErr.message };

  revalidatePath("/");
  revalidatePath("/dashboard");
  return { ok: true, message: "Ordinea a fost salvată" };
}

export async function deletePost(formData: FormData): Promise<void> {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  const Id = z.string().uuid();
  const Path = z.string().min(1).optional();

  const id = Id.safeParse(formData.get("id"));
  const imagePath = Path.safeParse(formData.get("image_path"));

  if (!id.success) return;

  const { error: delErr } = await supabase
    .from("posts")
    .delete()
    .eq("id", id.data);

  if (!delErr) {
    const path = imagePath.success ? imagePath.data : undefined;
    if (path) {
      await supabase.storage
        .from("images")
        .remove([path])
        .catch(() => {});
    }
  }

  revalidatePath("/");
  revalidatePath("/dashboard");
}
