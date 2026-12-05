import type { UserRole } from "@/lib/database.types";

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin", head_vector: "Head of Vector", head_digitizing: "Head of Digitizing",
  vector_artist: "Vector Artist", digitizer: "Digitizer", salesperson: "Sales",
};
export const isAdmin = (r: UserRole) => r === "admin";
export const isHead = (r: UserRole) => r === "head_vector" || r === "head_digitizing";
export const isManager = (r: UserRole) => isAdmin(r) || isHead(r);
export const isEmployee = (r: UserRole) => r === "vector_artist" || r === "digitizer";
export const isSales = (r: UserRole) => r === "salesperson";
/** Admin or Sales: talk to customers, edit orders, set prices. */
export const isCustomerStaff = (r: UserRole) => r === "admin" || r === "salesperson";

const ALL: UserRole[] = ["admin", "head_vector", "head_digitizing", "vector_artist", "digitizer"];
const MANAGERS: UserRole[] = ["admin", "head_vector", "head_digitizing"];
const PRODUCTION: UserRole[] = [...ALL];
const EVERYONE: UserRole[] = [...ALL, "salesperson"];
const ORDER_STAFF: UserRole[] = ["admin", "head_vector", "head_digitizing", "salesperson"];

export const NAV_ITEMS: { label: string; href: string; icon: string; roles: UserRole[] }[] = [
  { label: "Dashboard", href: "/dashboard", icon: "LayoutGrid", roles: PRODUCTION },
  { label: "Customer Orders", href: "/orders", icon: "ShoppingBag", roles: ORDER_STAFF },
  { label: "Customer Chat", href: "/customer-chat", icon: "MessagesSquare", roles: ["admin", "salesperson"] },
  { label: "Work", href: "/work", icon: "ListChecks", roles: PRODUCTION },
  { label: "Assign Work", href: "/work?assign=1", icon: "PlusSquare", roles: MANAGERS },
  { label: "Employees", href: "/employees", icon: "Users", roles: MANAGERS },
  { label: "Analytics", href: "/analytics", icon: "BarChart3", roles: ["admin"] },
  { label: "Reports", href: "/reports", icon: "FileBarChart", roles: ["admin"] },
  { label: "Activity", href: "/activity", icon: "History", roles: ["admin"] },
  { label: "Messages", href: "/messages", icon: "MessageSquare", roles: EVERYONE },
  { label: "Notifications", href: "/notifications", icon: "Bell", roles: EVERYONE },
  { label: "Settings", href: "/settings", icon: "Settings", roles: EVERYONE },
];
