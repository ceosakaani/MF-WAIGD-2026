import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ type: string }> }
) {
  const { type } = await context.params;
  const isDocx = type === "docx";
  const isCsv = type === "csv";

  if (!isDocx && !isCsv) {
    return NextResponse.json({ error: "Unsupported template type" }, { status: 400 });
  }

  const filename = isDocx ? "WAIGD_LocationTemplate.docx" : "WAIGD_LocationTemplate.csv";
  const fullPath = path.join(process.cwd(), filename);

  if (!fs.existsSync(fullPath)) {
    return NextResponse.json({ error: `Template file ${filename} not found.` }, { status: 404 });
  }

  const data = fs.readFileSync(fullPath);
  return new NextResponse(data, {
    headers: {
      "Content-Type": isDocx
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
