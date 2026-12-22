import { NextRequest, NextResponse } from "next/server";
import { s3Client, BUCKET_NAME } from "@/lib/s3";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getApiSession } from "@/lib/api-access";

export const dynamic = "force-dynamic";

// Only pictures are shown through this link. Videos, recordings and class
// files have their own signed links, checked where they are created.
const PICTURE_FOLDERS = ["profile-pictures/", "thumbnails/"];
const PICTURE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/avif", "image/heic", "image/heif", "image/bmp"]);

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  try {
    if (!(await getApiSession())) {
      return new NextResponse("Please log in", { status: 401, headers: { "Cache-Control": "no-store" } });
    }

    const { path } = await params;
    if (!path || path.length === 0) {
      return new NextResponse("Path required", { status: 400 });
    }

    const key = path.map((segment) => decodeURIComponent(segment)).join("/");
    if (!PICTURE_FOLDERS.some((folder) => key.startsWith(folder)) || key.includes("..")) {
      return new NextResponse("File not found in storage", { status: 404 });
    }

    const command = new GetObjectCommand({
      Bucket: BUCKET_NAME,
      Key: key,
    });

    const s3Response = await s3Client.send(command);

    if (!s3Response.Body) {
      return new NextResponse("Media not found", { status: 404 });
    }

    const bytes = await s3Response.Body.transformToByteArray();
    const contentType = (s3Response.ContentType || "image/jpeg").toLowerCase();

    return new Response(Buffer.from(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(bytes.length),
        // "private": only the viewer's own browser may keep a copy.
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        // Anything that isn't a plain picture is downloaded, never run as a page.
        ...(PICTURE_TYPES.has(contentType) ? {} : { "Content-Disposition": "attachment" }),
      },
    });
  } catch (error: any) {
    if (error.name === "NoSuchKey" || error.$metadata?.httpStatusCode === 404) {
      return new NextResponse("File not found in storage", { status: 404 });
    }
    console.error("[Media Route Error]:", error);
    return new NextResponse("Failed to retrieve media", { status: 500 });
  }
}
