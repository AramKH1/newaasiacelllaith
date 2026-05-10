/** Whether effective DB permissions allow seeing non-published KB content (matches prior role-based editor/admin behavior). */
export function effectiveAllowsUnpublishedArticleAccess(perms: Record<string, boolean>): boolean {
  return !!(perms.edit_article || perms.review_article || perms.publish_article || perms.delete_article);
}
