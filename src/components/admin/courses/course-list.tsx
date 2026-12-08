"use client";

import { useState } from "react";
import CourseFormModal from "./course-form-modal";
import CourseCard from "./course-card";
import AdminCourseAccessModal from "./admin-course-access-modal";
import { Plus, Search, LayoutGrid, List, ChevronDown } from "lucide-react";

const selectClass =
  "smc-control h-[54px] w-full appearance-none rounded-2xl pl-5 pr-11 text-[16px] font-medium text-[#1a1714] dark:text-slate-200 outline-none focus:border-brand-400 cursor-pointer";

const toggleBase =
  "flex h-[54px] w-[62px] items-center justify-center rounded-2xl transition";

export default function CourseList({ initialCourses }: { initialCourses: any[] }) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<any>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [levelFilter, setLevelFilter] = useState("ALL");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");

  const [accessModalCourse, setAccessModalCourse] = useState<any>(null);

  const handleEdit = (course: any) => {
    setEditingCourse(course);
    setIsModalOpen(true);
  };

  const handleClose = () => {
    setIsModalOpen(false);
    setEditingCourse(null);
  };

  const filteredCourses = initialCourses.filter(c => {
    const matchesQuery =
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.description?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "PUBLISHED" && c.isPublished) ||
      (statusFilter === "DRAFT" && !c.isPublished);

    const matchesLevel =
      levelFilter === "ALL" ||
      c.level === levelFilter;

    return matchesQuery && matchesStatus && matchesLevel;
  });

  return (
    <div className="space-y-10">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-1 flex-col gap-4 sm:flex-row sm:items-center">
          <div className="relative w-full sm:max-w-[440px]">
            <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#1a1714] dark:text-slate-400" />
            <input
              placeholder="Search courses by title or description..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="smc-control h-[54px] w-full rounded-2xl pl-[52px] pr-4 text-[16px] text-[#1a1714] dark:text-slate-200 placeholder:text-[#2b4f7e] dark:placeholder:text-slate-500 outline-none focus:border-brand-400"
            />
          </div>
          <div className="flex items-center gap-4">
            <div className="relative w-full sm:w-[176px]">
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={selectClass}>
                <option value="ALL">All Status</option>
                <option value="PUBLISHED">Published</option>
                <option value="DRAFT">Draft</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#1a1714] dark:text-slate-400" />
            </div>
            <div className="relative w-full sm:w-[176px]">
              <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className={selectClass}>
                <option value="ALL">All Levels</option>
                <option value="BEGINNER">Beginner</option>
                <option value="CORE_1">Core 1</option>
                <option value="CORE_2">Core 2</option>
                <option value="CORE_3">Core 3</option>
                <option value="CORE_4">Core 4</option>
                <option value="BRIDGE">Bridge</option>
                <option value="INTERMEDIATE_1">Intermediate 1</option>
                <option value="INTERMEDIATE_2">Intermediate 2</option>
                <option value="ADVANCE">Advance</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#1a1714] dark:text-slate-400" />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex items-center gap-4">
            <button
              onClick={() => setViewMode("list")}
              className={`${toggleBase} ${viewMode === "list" ? "smc-btn-gold !rounded-2xl" : "smc-control text-[#1a1714] dark:text-slate-300 hover:bg-[#fbf3e6]"}`}
              title="List view"
              aria-pressed={viewMode === "list"}
            >
              <List className="h-6 w-6" />
            </button>
            <button
              onClick={() => setViewMode("grid")}
              className={`${toggleBase} ${viewMode === "grid" ? "smc-btn-gold !rounded-2xl" : "smc-control text-[#1a1714] dark:text-slate-300 hover:bg-[#fbf3e6]"}`}
              title="Grid view"
              aria-pressed={viewMode === "grid"}
            >
              <LayoutGrid className="h-6 w-6" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="smc-btn-gold inline-flex h-[54px] items-center gap-2 px-7 text-[18px]"
          >
            <Plus className="h-5 w-5" strokeWidth={2.5} /> Add New Course
          </button>
        </div>
      </div>

      <div
        className={
          viewMode === "grid"
            ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-6"
            : "flex flex-col gap-6"
        }
      >
        {filteredCourses.map(course => (
          <CourseCard
            key={course.id}
            course={course}
            layout={viewMode}
            onEdit={() => handleEdit(course)}
            onManageAccess={() => setAccessModalCourse(course)}
          />
        ))}
        {filteredCourses.length === 0 && (
          <div className="col-span-full flex flex-col items-center justify-center rounded-[28px] border border-dashed border-[#e6d9c6] dark:border-white/10 py-20 text-center bg-[#fffcf8]/60 dark:bg-transparent">
            <p className="text-[#7a6e62] dark:text-slate-400">No courses found matching your criteria.</p>
          </div>
        )}
      </div>

      {isModalOpen && (
        <CourseFormModal
          isOpen={isModalOpen}
          onClose={handleClose}
          course={editingCourse}
        />
      )}

      {accessModalCourse && (
        <AdminCourseAccessModal
          isOpen={!!accessModalCourse}
          onClose={() => setAccessModalCourse(null)}
          course={accessModalCourse}
        />
      )}
    </div>
  );
}
