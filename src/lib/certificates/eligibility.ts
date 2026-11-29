export function certificateEligibility(input: { totalClasses: number | null; attendedClasses: number; totalAssignments: number; completedAssignments: number }) {
  const total = input.totalClasses;
  const requiredClasses = total && total > 0 ? Math.ceil(total * 0.75) : null;
  return { requiredClasses, attendancePercent: total ? Math.min(100, Math.floor(input.attendedClasses / total * 100)) : 0,
    eligible: requiredClasses !== null && input.attendedClasses >= requiredClasses && input.completedAssignments >= input.totalAssignments };
}
