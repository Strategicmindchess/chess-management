'use client';

import { useState, useMemo } from 'react';
import useSWR from 'swr';
import {
  CalendarClock,
  Clock,
  Search,
  Users,
  CalendarDays,
  RotateCw,
  CheckCircle2,
  AlertCircle,
  Filter,
  UserCheck,
  Briefcase,
  Layers,
  ChevronDown,
  ChevronUp,
  Mail,
  Phone,
  Sparkles,
  CalendarCheck,
} from 'lucide-react';
import {
  format,
  startOfWeek,
  endOfWeek,
  addWeeks,
  startOfDay,
  isToday,
  isTomorrow,
  isBefore,
  getDay,
} from 'date-fns';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export interface CoachAvailabilitySlot {
  id: string;
  date: string; // ISO
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface CoachBatch {
  id: string;
  name: string;
  code: string;
}

export interface CoachWithAvailability {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  profilePictureUrl: string | null;
  batches: CoachBatch[];
  availabilities: CoachAvailabilitySlot[];
}

export interface AvailabilityApiResponse {
  success: boolean;
  purgedCount: number;
  currentWeekStart: string;
  totalCoaches: number;
  availableCoachesCount: number;
  totalSlots: number;
  coaches: CoachWithAvailability[];
}

const fetcher = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to fetch coach availability');
  }
  return res.json();
};

function getDurationString(startTime: string, endTime: string): string {
  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);
  if (isNaN(startH) || isNaN(endH)) return '';
  let diffMins = (endH * 60 + (endM || 0)) - (startH * 60 + (startM || 0));
  if (diffMins < 0) diffMins += 24 * 60;
  const hours = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function getInitials(name: string): string {
  if (!name) return 'C';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

type DateRangeFilter = 'upcoming' | 'this_week' | 'next_week' | 'all';
type DayFilter = 'all' | '1' | '2' | '3' | '4' | '5' | '6' | '0'; // 1=Mon, ..., 0=Sun
type ViewMode = 'coach' | 'day';

export function CoachesAvailabilityButton() {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 border-indigo-200/90 text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50/70 dark:border-indigo-800/80 dark:text-indigo-300 dark:hover:bg-indigo-950/60 transition-all font-medium"
      >
        <CalendarClock className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
        <span>Coaches availability</span>
      </Button>

      {open && <CoachesAvailabilityDialog open={open} onClose={() => setOpen(false)} />}
    </>
  );
}

export function CoachesAvailabilityDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { data, error, isLoading, isValidating, mutate } = useSWR<AvailabilityApiResponse>(
    open ? '/api/admin/coaches/availability' : null,
    fetcher,
    { revalidateOnFocus: true }
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('upcoming');
  const [dayFilter, setDayFilter] = useState<DayFilter>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('coach');
  const [expandedCoaches, setExpandedCoaches] = useState<Record<string, boolean>>({});

  const toggleCoachExpanded = (coachId: string) => {
    setExpandedCoaches((prev) => ({
      ...prev,
      [coachId]: !prev[coachId],
    }));
  };

  const today = useMemo(() => startOfDay(new Date()), []);
  const startOfThisWeek = useMemo(() => startOfWeek(today, { weekStartsOn: 1 }), [today]);
  const endOfThisWeek = useMemo(() => endOfWeek(today, { weekStartsOn: 1 }), [today]);
  const startOfNext = useMemo(() => addWeeks(startOfThisWeek, 1), [startOfThisWeek]);
  const endOfNext = useMemo(() => endOfWeek(startOfNext, { weekStartsOn: 1 }), [startOfNext]);

  // Filter slots based on date range and day of week
  const isSlotMatchingFilters = (slot: CoachAvailabilitySlot): boolean => {
    const slotDate = new Date(slot.date);
    const slotStartDay = startOfDay(slotDate);

    // Date range filter
    if (dateRange === 'upcoming') {
      if (isBefore(slotStartDay, today)) return false;
    } else if (dateRange === 'this_week') {
      if (slotStartDay < startOfThisWeek || slotStartDay > endOfThisWeek) return false;
    } else if (dateRange === 'next_week') {
      if (slotStartDay < startOfNext || slotStartDay > endOfNext) return false;
    }

    // Day of week filter
    if (dayFilter !== 'all') {
      const slotDayOfWeek = getDay(slotDate).toString();
      if (slotDayOfWeek !== dayFilter) return false;
    }

    return true;
  };

  // Filtered coaches
  const filteredCoaches = useMemo(() => {
    if (!data?.coaches) return [];

    const query = searchQuery.trim().toLowerCase();

    return data.coaches
      .map((coach) => {
        const matchingSlots = coach.availabilities.filter(isSlotMatchingFilters);
        return {
          ...coach,
          matchingSlots,
        };
      })
      .filter((coach) => {
        // Name / Email filter
        if (
          query &&
          !coach.name.toLowerCase().includes(query) &&
          !coach.email.toLowerCase().includes(query)
        ) {
          return false;
        }

        // Only with availability filter
        if (onlyAvailable && coach.matchingSlots.length === 0) {
          return false;
        }

        return true;
      });
  }, [data?.coaches, searchQuery, dateRange, dayFilter, onlyAvailable, today, startOfThisWeek, endOfThisWeek, startOfNext, endOfNext]);

  // Metrics for header
  const totalFilteredSlots = useMemo(() => {
    return filteredCoaches.reduce((acc, c) => acc + c.matchingSlots.length, 0);
  }, [filteredCoaches]);

  const freeTodayCount = useMemo(() => {
    if (!data?.coaches) return 0;
    const coachesFreeToday = new Set<string>();
    data.coaches.forEach((coach) => {
      coach.availabilities.forEach((slot) => {
        if (isToday(new Date(slot.date))) {
          coachesFreeToday.add(coach.id);
        }
      });
    });
    return coachesFreeToday.size;
  }, [data?.coaches]);

  // Grouped by Day for the "By Day" view
  const slotsGroupedByDay = useMemo(() => {
    const dayMap: Record<
      string,
      {
        dateObj: Date;
        dateKey: string;
        coaches: {
          coach: CoachWithAvailability;
          slot: CoachAvailabilitySlot;
        }[];
      }
    > = {};

    filteredCoaches.forEach((coach) => {
      coach.matchingSlots.forEach((slot) => {
        const slotDate = new Date(slot.date);
        const dateKey = format(slotDate, 'yyyy-MM-dd');
        if (!dayMap[dateKey]) {
          dayMap[dateKey] = {
            dateObj: slotDate,
            dateKey,
            coaches: [],
          };
        }
        dayMap[dateKey].coaches.push({ coach, slot });
      });
    });

    // Sort days chronologically
    return Object.values(dayMap).sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());
  }, [filteredCoaches]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Coaches Availability"
      description="Directly view and filter available coaching slots. Past week availability is automatically cleared."
      className="max-w-4xl max-h-[90vh] bg-white dark:bg-[#161a26] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 shadow-2xl"
    >
      <div className="space-y-5">
        {/* Top Info Banner & Stats */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-[#1d2232] border border-slate-200/80 dark:border-slate-700/60">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Passed week auto-cleared
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Users className="w-3.5 h-3.5" />
              {data?.availableCoachesCount ?? 0} of {data?.totalCoaches ?? 0} coaches available
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60">
              <Clock className="w-3.5 h-3.5" />
              {data?.totalSlots ?? 0} total active slots
            </span>
            {freeTodayCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                <Sparkles className="w-3.5 h-3.5" />
                {freeTodayCount} free today
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => mutate()}
              disabled={isLoading || isValidating}
              className="h-8 px-2.5 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              title="Refresh availability data"
            >
              <RotateCw className={cn('w-3.5 h-3.5 mr-1.5', (isLoading || isValidating) && 'animate-spin')} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <Input
                type="text"
                placeholder="Search coach by name or email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-sm bg-white dark:bg-[#121622] border-slate-200 dark:border-slate-700/80"
              />
            </div>

            {/* View Mode Toggle */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700/80 p-0.5 bg-slate-100/80 dark:bg-[#121622]">
              <button
                type="button"
                onClick={() => setViewMode('coach')}
                className={cn(
                  'px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5',
                  viewMode === 'coach'
                    ? 'bg-white dark:bg-[#1f2536] text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                <Users className="w-3.5 h-3.5" />
                By Coach
              </button>
              <button
                type="button"
                onClick={() => setViewMode('day')}
                className={cn(
                  'px-3 py-1.5 text-xs font-semibold rounded-md transition-all flex items-center gap-1.5',
                  viewMode === 'day'
                    ? 'bg-white dark:bg-[#1f2536] text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                By Day
              </button>
            </div>
          </div>

          {/* Quick Filter Pills Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
            {/* Date Range Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-medium mr-1 flex items-center gap-1">
                <Filter className="w-3 h-3" />
                Period:
              </span>
              {[
                { key: 'upcoming', label: 'Upcoming (Today+)' },
                { key: 'this_week', label: 'This Week' },
                { key: 'next_week', label: 'Next Week' },
                { key: 'all', label: 'All Active' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setDateRange(tab.key as DateRangeFilter)}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-colors',
                    dateRange === tab.key
                      ? 'bg-indigo-600 text-white font-semibold shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-700/60'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Day of Week Selector & Only Available Toggle */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium mr-1">Day:</span>
                {[
                  { key: 'all', label: 'All' },
                  { key: '1', label: 'Mon' },
                  { key: '2', label: 'Tue' },
                  { key: '3', label: 'Wed' },
                  { key: '4', label: 'Thu' },
                  { key: '5', label: 'Fri' },
                  { key: '6', label: 'Sat' },
                  { key: '0', label: 'Sun' },
                ].map((d) => (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() => setDayFilter(d.key as DayFilter)}
                    className={cn(
                      'px-2 py-0.5 text-[11px] font-medium rounded transition-colors',
                      dayFilter === d.key
                        ? 'bg-brand-600 text-white font-semibold'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    )}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer select-none ml-2">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => setOnlyAvailable(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500 dark:bg-[#121622] dark:border-slate-700"
                />
                <span>Only with slots</span>
              </label>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="min-h-[320px] max-h-[55vh] overflow-y-auto pr-1 space-y-4">
          {isLoading && (
            <div className="h-64 flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
              <RotateCw className="w-8 h-8 animate-spin text-indigo-600 dark:text-indigo-400" />
              <p className="text-sm">Loading coaches availability...</p>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm">Failed to load coaches availability</p>
                <p className="text-xs mt-0.5">{error.message || 'Please try again later.'}</p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => mutate()}
                  className="mt-2 text-xs"
                >
                  Retry
                </Button>
              </div>
            </div>
          )}

          {!isLoading && !error && filteredCoaches.length === 0 && (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <CalendarCheck className="w-12 h-12 text-slate-300 dark:text-slate-600 mb-2" />
              <h4 className="font-semibold text-base text-slate-700 dark:text-slate-300">
                No matching coach availability
              </h4>
              <p className="text-xs max-w-sm mt-1 text-slate-500 dark:text-slate-400">
                {onlyAvailable
                  ? 'No coaches have set availability matching the current filters. Try unchecking "Only with slots" or changing the period.'
                  : 'No coaches match your search criteria.'}
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setDateRange('all');
                  setDayFilter('all');
                  setOnlyAvailable(false);
                }}
                className="mt-3 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Reset all filters
              </Button>
            </div>
          )}

          {/* VIEW: BY COACH */}
          {!isLoading && !error && viewMode === 'coach' && filteredCoaches.length > 0 && (
            <div className="space-y-3">
              {filteredCoaches.map((coach) => {
                const isExpanded = expandedCoaches[coach.id] ?? true; // default expanded
                const hasSlots = coach.matchingSlots.length > 0;

                return (
                  <div
                    key={coach.id}
                    className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-[#1a1f2e] overflow-hidden transition-all shadow-xs hover:border-slate-300 dark:hover:border-slate-700"
                  >
                    {/* Coach Header */}
                    <div
                      onClick={() => toggleCoachExpanded(coach.id)}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#20273a]/60 select-none transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-linear-to-tr from-indigo-500 to-brand-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
                          {getInitials(coach.name)}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-semibold text-sm text-slate-900 dark:text-white">
                              {coach.name}
                            </h4>
                            {hasSlots ? (
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                {coach.matchingSlots.length} slot{coach.matchingSlots.length > 1 ? 's' : ''}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 text-[11px] font-medium rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                No slots set
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            <span className="flex items-center gap-1">
                              <Mail className="w-3 h-3" />
                              {coach.email}
                            </span>
                            {coach.phone && (
                              <span className="flex items-center gap-1">
                                <Phone className="w-3 h-3" />
                                {coach.phone}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-auto">
                        {/* Batches Pill */}
                        {coach.batches.length > 0 ? (
                          <div
                            className="hidden md:flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 px-2 py-1 rounded"
                            title={coach.batches.map((b) => b.name).join(', ')}
                          >
                            <Briefcase className="w-3 h-3 text-slate-400" />
                            <span>
                              {coach.batches.length} batch{coach.batches.length > 1 ? 'es' : ''}
                            </span>
                          </div>
                        ) : (
                          <span className="hidden md:inline-block text-[11px] text-slate-400">No batches</span>
                        )}

                        <button
                          type="button"
                          className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                        >
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Slots Panel (collapsible) */}
                    {isExpanded && (
                      <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-100 dark:border-slate-800/70 bg-slate-50/50 dark:bg-[#141824]/50">
                        {hasSlots ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
                            {coach.matchingSlots.map((slot) => {
                              const slotDate = new Date(slot.date);
                              const isSlotToday = isToday(slotDate);
                              const isSlotTomorrow = isTomorrow(slotDate);
                              const duration = getDurationString(slot.startTime, slot.endTime);

                              return (
                                <div
                                  key={slot.id}
                                  className={cn(
                                    'p-2.5 rounded-lg border text-xs flex flex-col justify-between gap-1.5 transition-all shadow-2xs',
                                    isSlotToday
                                      ? 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/70'
                                      : isSlotTomorrow
                                      ? 'bg-blue-50/80 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/70'
                                      : 'bg-white dark:bg-[#1a1f2e] border-slate-200 dark:border-slate-700/80'
                                  )}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                                      <CalendarDays className="w-3.5 h-3.5 text-indigo-500" />
                                      {format(slotDate, 'EEE, d MMM')}
                                    </span>
                                    {isSlotToday && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-200/80 text-amber-900 dark:bg-amber-900/60 dark:text-amber-200">
                                        Today
                                      </span>
                                    )}
                                    {isSlotTomorrow && (
                                      <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-blue-200/80 text-blue-900 dark:bg-blue-900/60 dark:text-blue-200">
                                        Tomorrow
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800">
                                    <div className="flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300 font-medium">
                                      <Clock className="w-3 h-3 text-slate-400" />
                                      <span>
                                        {slot.startTime} – {slot.endTime}
                                      </span>
                                    </div>
                                    {duration && (
                                      <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                                        {duration}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 dark:text-slate-500 italic py-2">
                            No availability set for this period.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* VIEW: BY DAY / TIMELINE */}
          {!isLoading && !error && viewMode === 'day' && slotsGroupedByDay.length > 0 && (
            <div className="space-y-4">
              {slotsGroupedByDay.map(({ dateObj, dateKey, coaches }) => {
                const isDayToday = isToday(dateObj);
                const isDayTomorrow = isTomorrow(dateObj);

                return (
                  <div
                    key={dateKey}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1a1f2e] overflow-hidden shadow-xs"
                  >
                    {/* Day Header */}
                    <div
                      className={cn(
                        'px-4 py-2.5 flex items-center justify-between border-b text-sm font-semibold',
                        isDayToday
                          ? 'bg-amber-500/10 border-amber-200 dark:border-amber-900/50 text-amber-900 dark:text-amber-200'
                          : isDayTomorrow
                          ? 'bg-blue-500/10 border-blue-200 dark:border-blue-900/50 text-blue-900 dark:text-blue-200'
                          : 'bg-slate-50 dark:bg-[#1f2536] border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <CalendarDays className="w-4 h-4 text-indigo-500" />
                        <span>{format(dateObj, 'EEEE, MMMM do, yyyy')}</span>
                        {isDayToday && (
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 dark:bg-amber-900/80 dark:text-amber-200">
                            Today
                          </span>
                        )}
                        {isDayTomorrow && (
                          <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-200 text-blue-900 dark:bg-blue-900/80 dark:text-blue-200">
                            Tomorrow
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        {coaches.length} coach{coaches.length > 1 ? 'es' : ''} available
                      </span>
                    </div>

                    {/* Coaches list for this day */}
                    <div className="p-3 divide-y divide-slate-100 dark:divide-slate-800/80">
                      {coaches.map(({ coach, slot }, idx) => {
                        const duration = getDurationString(slot.startTime, slot.endTime);
                        return (
                          <div
                            key={`${coach.id}-${slot.id || idx}`}
                            className="py-2.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center font-bold text-xs shrink-0 border border-indigo-200 dark:border-indigo-800/50">
                                {getInitials(coach.name)}
                              </div>
                              <div>
                                <h5 className="font-semibold text-xs text-slate-900 dark:text-white">
                                  {coach.name}
                                </h5>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {coach.email}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 self-end sm:self-auto">
                              <div className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/50 font-mono text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                                <Clock className="w-3.5 h-3.5 text-indigo-500" />
                                <span>
                                  {slot.startTime} – {slot.endTime}
                                </span>
                              </div>
                              {duration && (
                                <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                                  ({duration})
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Info */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Showing <strong className="text-slate-800 dark:text-slate-200">{filteredCoaches.length}</strong> coach
            {filteredCoaches.length === 1 ? '' : 'es'} ({totalFilteredSlots} slots matching filters)
          </span>
          <Button variant="secondary" size="sm" onClick={onClose} className="text-xs h-8 px-4">
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
