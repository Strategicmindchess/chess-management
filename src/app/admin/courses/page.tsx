import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import CourseList from "@/components/admin/courses/course-list";
import { Settings } from "lucide-react";
import { getPresignedUrlFromPublicUrl } from "@/lib/s3";

export default async function AdminCoursesPage() {
  await requireRole(["ADMIN"]);

  const rawCourses = await prisma.course.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: {
        select: { lessons: true }
      },
      accesses: true
    }
  });

  const courses = await Promise.all(
    rawCourses.map(async (c) => ({
      ...c,
      thumbnailUrl: await getPresignedUrlFromPublicUrl(c.thumbnailUrl),
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }))
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="smc-page-title text-[26px] font-bold tracking-tight text-[#1a1714] dark:text-white">
          Courses Management
        </h1>
        <p className="smc-page-subtitle text-[13.5px] pl-4">
          Create and manage paid courses, edit details, and add lessons.
        </p>
      </div>
      
      {/* We pass the plain JSON objects to Client Component */}
      <CourseList initialCourses={courses} />
    </div>
  );
}
