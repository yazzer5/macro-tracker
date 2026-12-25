import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClientForToken, getBearerToken, errorMessage } from "@/lib/supabase";
import { MEAL_TYPES, type MealType } from "@/lib/types";

export const runtime = "nodejs";

/**
 * PATCH /api/meals/:id — update a meal already logged, currently just its
 * meal_type (breakfast/lunch/dinner/snack). RLS scopes the update to the
 * signed-in user's own rows.
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const token = getBearerToken(req);
    if (!token) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const supabase = getSupabaseClientForToken(token);
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }

    const body = await req.json();
    const mealType = body?.mealType;
    if (typeof mealType !== "string" || !MEAL_TYPES.includes(mealType as MealType)) {
      return NextResponse.json({ error: "Invalid meal type" }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("meals")
      .update({ meal_type: mealType })
      .eq("id", params.id)
      .eq("user_id", user.id)
      .select()
      .single();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: "Meal not found" }, { status: 404 });
    }

    return NextResponse.json({ meal: data });
  } catch (err) {
    console.error("PATCH /api/meals/[id] failed:", err);
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}
