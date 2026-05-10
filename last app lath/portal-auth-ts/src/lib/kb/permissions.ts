import { AppRole } from "@/types/auth";

export function canCreateOrEditArticles(role: AppRole) {
  return role === "editor" || role === "admin" || role === "super_admin";
}

export function canPublishArticles(role: AppRole) {
  return role === "admin" || role === "super_admin";
}

export function canReadDrafts(role: AppRole) {
  return role === "editor" || role === "admin" || role === "super_admin";
}
