import {
  CalendarDays,
  Radio,
  LayoutDashboard,
  Users,
  IndianRupee,
  ClipboardCheck,
  Trophy,
  Activity,
  Wallet,
  Briefcase,
  MessageSquare,
  Gift,
  PlaySquare,
  Send,
  Shield,
  GraduationCap,
  Award,
  Puzzle,
  Swords,
} from "lucide-react";
import { Role } from "@/lib/enums";

export interface NavSubItem {
  href: string;
  label: string;
  badge?: string;
  /** If true, hidden for STUDENTS who are not yet enrolled in any batch (members). */
  batchOnly?: boolean;
  /** If true, visible only for members (STUDENTS with no batch yet). */
  memberOnly?: boolean;
}

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  subItems?: NavSubItem[];
  /** If true, hidden for STUDENTS who are not yet enrolled in any batch (members). */
  batchOnly?: boolean;
  /** If true, visible only for members (STUDENTS with no batch yet). */
  memberOnly?: boolean;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

export const NAV_SECTIONS: Record<Role, NavSection[]> = {
  [Role.COORDINATOR]: [{ title: "Sales", items: [
    { href: "/coordinator", label: "Demo Management", icon: CalendarDays },
    { href: "/coordinator/members", label: "Members", icon: Users },
  ] }],
  [Role.ADMIN]: [
    {
      title: "Main",
      items: [
        { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
        { href: "/admin/demos", label: "Demo Management", icon: CalendarDays },
        { href: "/admin/special-sessions", label: "Cover-up & Masterclass", icon: GraduationCap },
      ],
    },
    {
      title: "Academics & Schedule",
      items: [
        {
          href: "/admin/today-classes",
          label: "Classes & Schedule",
          icon: CalendarDays,
          subItems: [
            { href: "/admin/today-classes", label: "Today's Classes", badge: "Live" },
            { href: "/admin/batches", label: "All Batches" },
            { href: "/admin/attendance/batch", label: "Attendance" },
          ],
        },
        { href: "/admin/courses", label: "Courses & Videos", icon: PlaySquare },
        { href: "/admin/certificates", label: "Certificate Studio", icon: Award },
      ],
    },
    {
      title: "People & HR",
      items: [
        { href: "/admin/users", label: "Coaches & Students", icon: Users },
        { href: "/admin/employees", label: "Staff & Employees", icon: Briefcase },
      ],
    },
    {
      title: "Performance",
      items: [
        {
          href: "/admin/leaderboard",
          label: "Leaderboards",
          icon: Trophy,
          subItems: [
            { href: "/admin/leaderboard", label: "Student Leaderboard" },
            { href: "/admin/coach-leaderboard", label: "Coach Leaderboard" },
          ],
        },
        { href: "/admin/feedback", label: "Student Feedback", icon: MessageSquare },
      ],
    },
    {
      title: "Finance & Accounts",
      items: [
        {
          href: "/admin/fees",
          label: "Finance & Ledger",
          icon: Wallet,
          subItems: [
            { href: "/admin/fees", label: "Student Ledger" },
            { href: "/admin/payouts", label: "Coach & Staff Payouts" },
          ],
        },
      ],
    },
    {
      title: "Growth & Rewards",
      items: [
        {
          href: "/admin/referrals",
          label: "Rewards & Growth",
          icon: Gift,
          subItems: [
            { href: "/admin/referrals", label: "Referrals System" },
            { href: "/admin/chocolate", label: "Chocolate Rewards" },
          ],
        },
      ],
    },
    {
      title: "Operations & Tools",
      items: [
        { href: "/admin/puzzles", label: "Puzzle Management", icon: Puzzle },
        { href: "/admin/tournaments", label: "Tournaments", icon: Swords },
        { href: "/admin/classrooms", label: "Live Classrooms", icon: Radio },
        {
          href: "/admin/tickets",
          label: "Support Tickets",
          icon: ClipboardCheck,
          subItems: [
            { href: "/admin/tickets", label: "All Tickets" },
            { href: "/admin/tickets/demo-bookings", label: "Demo Bookings" },
            { href: "/admin/tickets/masterclass-bookings", label: "Masterclass Bookings" },
          ],
        },
        {
          href: "/admin/communications",
          label: "Communications",
          icon: Send,
          subItems: [
            { href: "/admin/communications", label: "WhatsApp Broadcast" },
            { href: "/admin/communications/history", label: "Message History" },
          ],
        },
        { href: "/admin/data-sync", label: "Data Sync", icon: Activity },
      ],
    },
  ],

  [Role.TEACHER]: [
    {
      title: "Overview",
      items: [
        { href: "/teacher", label: "Dashboard", icon: LayoutDashboard },
        { href: "/teacher/demos", label: "My Demos", icon: CalendarDays },
        { href: "/teacher/special-sessions", label: "Cover-up & Masterclass", icon: GraduationCap },
        { href: "/teacher/batches", label: "Today's Batches", icon: Users },
      ],
    },
    {
      title: "Teaching & Schedule",
      items: [
        { href: "/teacher/attendance", label: "Attendance", icon: CalendarDays },
        { href: "/teacher/availability", label: "My Availability", icon: CalendarDays },
        { href: "/teacher/materials", label: "Class Materials", icon: ClipboardCheck },
        { href: "/teacher/courses", label: "Courses", icon: PlaySquare },
      ],
    },
    {
      title: "Performance & Payouts",
      items: [
        {
          href: "/teacher/leaderboard",
          label: "Leaderboards",
          icon: Trophy,
          subItems: [
            { href: "/teacher/leaderboard", label: "Student Leaderboard" },
            { href: "/teacher/coach-leaderboard", label: "Coach Leaderboard" },
          ],
        },
        { href: "/teacher/chocolate", label: "Chocolate Challenge", icon: Gift },
        { href: "/teacher/puzzles", label: "Puzzles", icon: Puzzle },
        { href: "/teacher/tournaments", label: "Tournaments", icon: Swords },
        { href: "/teacher/payouts", label: "My Payouts", icon: IndianRupee },
      ],
    },
    {
      title: "Support",
      items: [
        { href: "/teacher/tickets", label: "Support Tickets", icon: MessageSquare },
      ],
    },
  ],

  [Role.STUDENT]: [
    {
      title: "Learning Portal",
      items: [
        { href: "/student", label: "Dashboard", icon: LayoutDashboard },
        { href: "/student/demos", label: "My Demos", icon: CalendarDays },
        { href: "/student/my-classes", label: "My Classroom", icon: CalendarDays, batchOnly: true },
        { href: "/student/assignments", label: "Assignments", icon: GraduationCap, batchOnly: true },
        { href: "/student/courses", label: "Courses", icon: PlaySquare },
      ],
    },
    {
      title: "Book a Class",
      items: [
        { href: "/student/demo-class", label: "Book Demo Class", icon: CalendarDays, memberOnly: true },
        { href: "/student/masterclass", label: "Book Masterclass", icon: GraduationCap, memberOnly: true },
      ],
    },
    {
      title: "Progress & Community",
      items: [
        { href: "/student/leaderboard", label: "Leaderboard", icon: Trophy, batchOnly: true },
        { href: "/student/profile", label: "Student Passport", icon: Shield, batchOnly: true },
        { href: "/student/certificates", label: "Certificates", icon: Award, batchOnly: true },
        { href: "/student/earn", label: "Earn with SMC", icon: Gift },
      ],
    },
    {
      title: "Puzzles",
      items: [
        { href: "/student/puzzles", label: "Puzzles", icon: Puzzle },
        { href: "/student/tournaments", label: "Tournaments", icon: Swords },
      ],
    },
    {
      title: "Support",
      items: [
        { href: "/student/tickets", label: "Support Tickets", icon: ClipboardCheck },
      ],
    },
  ],
};

// Flattened list for backward compatibility
export const NAV_ITEMS: Record<Role, NavItem[]> = {
  [Role.COORDINATOR]: NAV_SECTIONS.COORDINATOR.flatMap((s) => s.items),
  [Role.ADMIN]: NAV_SECTIONS[Role.ADMIN].flatMap((s) => s.items),
  [Role.TEACHER]: NAV_SECTIONS[Role.TEACHER].flatMap((s) => s.items),
  [Role.STUDENT]: NAV_SECTIONS[Role.STUDENT].flatMap((s) => s.items),
};
