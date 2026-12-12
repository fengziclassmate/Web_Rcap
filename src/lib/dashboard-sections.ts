export const dashboardSections = [
  { id: "daily", title: "日常任务" },
  { id: "research", title: "今日科研进展" },
  { id: "taskLists", title: "任务与项目" },
] as const;

export type DashboardSectionId = typeof dashboardSections[number]["id"];
export const defaultDashboardSectionOrder = dashboardSections.map(({ id }) => id);

const taskPanels = [
  { id: "long", label: "长期任务", preference: "longTaskSectionOpen" },
  { id: "annual", label: "年度任务", preference: "annualSectionOpen" },
  { id: "shopping", label: "购物清单", preference: "shoppingSectionOpen" },
] as const;
const recordPanels = [
  { id: "project", label: "项目", preference: "projectSectionOpen" },
  { id: "routine", label: "日常打卡", preference: "routineCheckinSectionOpen" },
  { id: "achievement", label: "成就", preference: "achievementSectionOpen" },
  { id: "footprint", label: "足迹", preference: "footprintSectionOpen" },
] as const;
export const dashboardPanels = [...taskPanels, ...recordPanels] as const;

export type DashboardPanel = typeof dashboardPanels[number]["id"];
type DashboardPanelPreference = typeof dashboardPanels[number]["preference"];

export function readDashboardPanel(preferences: Partial<Record<DashboardPanelPreference, unknown>>) {
  const isOpen = (panel: typeof dashboardPanels[number]) => preferences[panel.preference] === true;
  // Older preferences could hold a separate selection for each row.
  const tasks = taskPanels.filter(isOpen);
  if (tasks.length === 1) return tasks[0].id;
  const records = recordPanels.filter(isOpen);
  return records.length === 1 ? records[0].id : null;
}

export function dashboardPanelPreferences(panel: DashboardPanel | null): Record<DashboardPanelPreference, boolean> {
  return Object.fromEntries(dashboardPanels.map(({ id, preference }) => [preference, id === panel])) as Record<DashboardPanelPreference, boolean>;
}

export function normalizeDashboardSectionOrder(value: unknown): DashboardSectionId[] {
  const valid = new Set<string>(defaultDashboardSectionOrder);
  const saved = Array.isArray(value) ? value.map((id) => id === "utilities" ? "taskLists" : id).filter((id): id is DashboardSectionId => typeof id === "string" && valid.has(id)) : [];
  return [...new Set([...saved, ...defaultDashboardSectionOrder])];
}

export function moveDashboardSection(order: DashboardSectionId[], source: DashboardSectionId, target: DashboardSectionId, after = false) {
  if (source === target || !order.includes(source) || !order.includes(target)) return order;
  const next = order.filter((id) => id !== source);
  next.splice(next.indexOf(target) + (after ? 1 : 0), 0, source);
  return next;
}
