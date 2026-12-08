"use client";

import { Edit, Trash2, Eye, EyeOff, ArrowRight, Users, Clock, BookOpen } from "lucide-react";
import { deleteCourse, toggleCoursePublish } from "@/actions/courses/course-actions";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import CourseImage from "@/components/common/course-image";

function formatPrice(price: number) {
  return price === 0 ? "Free" : `₹${(price / 100).toFixed(0)}`;
}

export default function CourseCard({
  course,
  onEdit,
  onManageAccess,
  layout = "list",
}: {
  course: any;
  onEdit: () => void;
  onManageAccess?: () => void;
  layout?: "list" | "grid";
}) {
  const router = useRouter();
  const pathname = usePathname();
  const base = pathname.startsWith("/teacher") ? "/teacher/courses" : "/admin/courses";
  const [isDeleting, setIsDeleting] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  const handleDelete = async () => {
    if (!confirm("Delete this course and all its lessons?")) return;
    setIsDeleting(true);
    const res = await deleteCourse(course.id);
    if (!res.success) alert(res.error);
    setIsDeleting(false);
    router.refresh();
  };

  const handleTogglePublish = async () => {
    setIsPublishing(true);
    const res = await toggleCoursePublish(course.id, !course.isPublished);
    if (!res.success) alert(res.error);
    setIsPublishing(false);
    router.refresh();
  };

  const iconBtn =
    "smc-control inline-flex h-11 w-11 items-center justify-center rounded-full text-[#1a1714] dark:text-slate-300 transition hover:bg-[#fbf3e6] dark:hover:bg-white/10 disabled:opacity-50";

  const lessonCount = course._count?.lessons ?? 0;

  const status = (
    <span className={course.isPublished ? "smc-status-published text-[16px]" : "smc-status-draft text-[16px]"}>
      <span className={`h-2.5 w-2.5 rounded-full ${course.isPublished ? "bg-[#16a34a]" : "bg-[#a89a8a]"}`} />
      {course.isPublished ? "Published" : "Draft"}
    </span>
  );

  const actions = (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={handleTogglePublish}
        disabled={isPublishing}
        className={iconBtn}
        title={course.isPublished ? "Unpublish" : "Publish"}
      >
        {course.isPublished ? <Eye className="h-5 w-5" /> : <EyeOff className="h-5 w-5" />}
      </button>
      {onManageAccess && (
        <button type="button" onClick={onManageAccess} className={iconBtn} title="Manage Access">
          <Users className="h-5 w-5" />
        </button>
      )}
      <button type="button" onClick={onEdit} className={iconBtn} title="Edit">
        <Edit className="h-5 w-5" />
      </button>
      <button
        type="button"
        onClick={handleDelete}
        disabled={isDeleting}
        className={`${iconBtn} hover:!bg-red-50 dark:hover:!bg-red-500/20 hover:!text-red-600 dark:hover:!text-red-400`}
        title="Delete"
      >
        <Trash2 className="h-5 w-5" />
      </button>
    </div>
  );

  const stats = (
    <div className="flex flex-wrap items-center gap-4 text-[16px] text-[#1a1714] dark:text-slate-300">
      <span className="flex items-center gap-2 font-bold">
        <BookOpen className="h-5 w-5" />
        {lessonCount} {lessonCount === 1 ? "Lesson" : "Lessons"}
      </span>
      <span className="h-5 w-px bg-[#e3d8c9] dark:bg-white/10" />
      <span className="flex items-center gap-2 font-semibold">
        <Clock className="h-5 w-5" />
        --
      </span>
      <span className="h-5 w-px bg-[#e3d8c9] dark:bg-white/10" />
      <span className="smc-price-pill text-[18px]">{formatPrice(course.price)}</span>
    </div>
  );

  const manageLink = (
    <Link
      href={`${base}/${course.id}`}
      className="smc-btn-gold inline-flex h-12 shrink-0 items-center gap-2 px-5 text-[16px]"
    >
      Manage Lessons <ArrowRight className="h-5 w-5" />
    </Link>
  );

  if (layout === "grid") {
    return (
      <div className="smc-card group flex flex-col overflow-hidden p-3 transition-all duration-300 hover:-translate-y-0.5">
        <Link href={`${base}/${course.id}`} className="relative block overflow-hidden rounded-2xl bg-[#2a1a0f]" style={{ aspectRatio: "16/9" }}>
          <CourseImage src={course.thumbnailUrl} alt={course.title} title={course.title} />
        </Link>
        <div className="flex flex-1 flex-col gap-3 px-2 pt-4 pb-2">
          <div className="flex items-start justify-between gap-3">
            <h3 className="smc-serif line-clamp-1 text-[22px] font-bold text-[#1a1714] dark:text-white">{course.title}</h3>
          </div>
          <p className="line-clamp-2 flex-1 text-[14px] leading-relaxed text-[#2b4f7e] dark:text-slate-400">{course.description}</p>
          {stats}
          <div>{status}</div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#efe5d7] pt-4 dark:border-white/10">
            {actions}
            {manageLink}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="smc-card group flex flex-col gap-6 p-4 lg:flex-row lg:items-center lg:gap-0 lg:p-[18px] lg:pr-5">
      {/* Thumbnail */}
      <Link
        href={`${base}/${course.id}`}
        className="relative block h-[180px] w-full shrink-0 overflow-hidden rounded-2xl bg-[#2a1a0f] shadow-[0_6px_16px_-8px_rgba(60,35,10,0.5)] lg:h-[170px] lg:w-[376px]"
      >
        <CourseImage
          src={course.thumbnailUrl}
          alt={course.title}
          title={course.title}
          aspectRatio="auto"
          className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
        />
      </Link>

      {/* Title, description, stats */}
      <div className="relative min-w-0 flex-1 lg:ml-6 lg:pl-8">
        <span className="absolute left-0 top-1 hidden h-[60px] w-[2px] rounded-full bg-[#e5b866] lg:block" />
        <h3 className="smc-serif line-clamp-2 text-[26px] font-bold leading-tight text-[#1a1714] dark:text-white xl:text-[30px]">
          {course.title}
        </h3>
        <p className="mt-2 line-clamp-2 max-w-[360px] text-[16px] leading-snug text-[#2b4f7e] dark:text-slate-400">
          {course.description}
        </p>
        <div className="mt-4">{stats}</div>
      </div>

      {/* Status + actions */}
      <div className="flex flex-col items-start gap-5 lg:self-stretch lg:justify-center lg:border-l lg:border-[#efe5d7] lg:px-6 dark:lg:border-white/10">
        {status}
        {actions}
      </div>

      {/* Primary action */}
      <div className="flex items-center lg:self-stretch lg:border-l lg:border-[#efe5d7] lg:pl-6 dark:lg:border-white/10">
        {manageLink}
      </div>
    </div>
  );
}
