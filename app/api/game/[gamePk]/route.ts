import { NextResponse } from "next/server";

type RouteParams = {
  params: Promise<{ gamePk: string }>;
};

export async function GET(_request: Request, { params }: RouteParams) {
  const { gamePk } = await params;

  if (!/^\d+$/.test(gamePk)) {
    return NextResponse.json(
      { error: "gamePk must be numeric." },
      { status: 400 },
    );
  }

  const url = `https://statsapi.mlb.com/api/v1.1/game/${gamePk}/feed/live`;

  try {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      next: { revalidate: 0 },
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: `MLB Stats API returned ${response.status}.` },
        { status: response.status },
      );
    }

    return NextResponse.json(await response.json());
  } catch {
    return NextResponse.json(
      { error: "Unable to reach the MLB Stats API." },
      { status: 502 },
    );
  }
}
