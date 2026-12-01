import { NextResponse } from "next/server";
import { currentUser, isOwner } from "@/lib/security";
import { sendUploadPart, verifyUpload } from "@/lib/storage";
export const maxDuration = 60;
export async function POST(request: Request) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const signed = request.headers.get("x-upload-token") || "";
    const data = verifyUpload(signed);
    const start = Number(request.headers.get("x-range-start"));
    const total = Number(request.headers.get("x-range-total"));
    const bytes = Buffer.from(await request.arrayBuffer());
    if (!Number.isSafeInteger(start) || start < 0 || total !== data.total || start + bytes.length > total || bytes.length > 4 * 1024 * 1024) {
      return NextResponse.json({ error: "Rango o tamaño de bloque no válido." }, { status: 400 });
    }
    const result = await sendUploadPart(data.location, bytes, start, total, data.mimeType);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falló la carga del bloque." }, { status: 502 });
  }
}
