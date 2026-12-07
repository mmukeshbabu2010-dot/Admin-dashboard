function safeRow(row) {
  if (!row) return null;
  return Object.freeze({
    id: row.id, name: row.name, siteUrl: row.site_url, domain: row.domain,
    status: row.status, role: row.role, createdAt: row.created_at, updatedAt: row.updated_at
  });
}
function httpError(status, code) { const error = new Error(code); error.status = status; error.code = code; return error; }
function validUserId(userId) {
  if (typeof userId !== "string" || !userId.trim() || userId.length > 255) throw new TypeError("A valid authenticated user ID is required");
  return userId;
}
export function createPostgresControlPlane({ database } = {}) {
  if (!database || typeof database.query !== "function" || typeof database.transaction !== "function") throw new TypeError("A dashboard database provider is required");
  async function listWorkspaces(userId) {
    validUserId(userId);
    const result = await database.query(
      "select w.id, w.name, m.role, w.created_at from dashboard_workspaces w join dashboard_workspace_memberships m on m.workspace_id = w.id where m.user_id = $1 order by w.created_at asc",
      [userId]
    );
    return Object.freeze((result.rows || []).map((row) => safeRow(row)));
  }
  async function createWorkspace({ userId, name } = {}) {
    validUserId(userId);
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!cleanName || cleanName.length > 120) throw httpError(400, "invalid_workspace_name");
    return database.transaction(async (query) => {
      const inserted = await query("insert into dashboard_workspaces (name, created_by) values ($1, $2) returning id, name, created_at", [cleanName, userId]);
      const workspace = inserted.rows?.[0];
      if (!workspace) throw new Error("workspace_insert_failed");
      await query("insert into dashboard_workspace_memberships (workspace_id, user_id, role) values ($1, $2, 'owner')", [workspace.id, userId]);
      await query("insert into dashboard_audit_events (workspace_id, actor_id, action, metadata) values ($1, $2, $3, $4::jsonb)", [workspace.id, userId, "workspace.created", JSON.stringify({ name: cleanName })]);
      return Object.freeze({ id: workspace.id, name: workspace.name, role: "owner", createdAt: workspace.created_at });
    });
  }
  async function getWorkspaceMembership(userId, workspaceId) {
    validUserId(userId);
    const result = await database.query(
      "select role from dashboard_workspace_memberships where workspace_id = $1 and user_id = $2",
      [workspaceId, userId]
    );
    return result.rows?.[0] ? Object.freeze({ role: result.rows[0].role }) : null;
  }
  async function listSites(userId, workspaceId) {
    validUserId(userId);
    const result = await database.query(
      "select s.id, s.name, s.site_url, s.domain, s.status, s.created_at, s.updated_at from dashboard_sites s join dashboard_workspace_memberships m on m.workspace_id = s.workspace_id where m.user_id = $1 and s.workspace_id = $2 order by s.created_at asc",
      [userId, workspaceId]
    );
    return Object.freeze((result.rows || []).map((row) => safeRow(row)));
  }
  async function createSite({ userId, workspaceId, name, siteUrl } = {}) {
    validUserId(userId);
    const cleanName = typeof name === "string" ? name.trim() : "";
    if (!cleanName || cleanName.length > 120) throw httpError(400, "invalid_site_name");
    if (typeof siteUrl !== "string" || siteUrl.length > 2048) throw httpError(400, "invalid_site_url");
    let parsed;
    try { parsed = new URL(siteUrl); } catch { throw httpError(400, "invalid_site_url"); }
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.hash || parsed.search) throw httpError(400, "https_required");
    const normalizedUrl = parsed.origin + parsed.pathname.replace(/\/$/, "");
    const domain = parsed.hostname.toLowerCase();
    return database.transaction(async (query) => {
      const membership = await query("select role from dashboard_workspace_memberships where workspace_id = $1 and user_id = $2 for update", [workspaceId, userId]);
      const role = membership.rows?.[0]?.role;
      if (!role) throw httpError(404, "workspace_not_found");
      if (!["owner", "admin"].includes(role)) throw httpError(403, "forbidden");
      const inserted = await query(
        "insert into dashboard_sites (workspace_id, name, site_url, domain, created_by) values ($1, $2, $3, $4, $5) returning id, name, site_url, domain, status, created_at, updated_at",
        [workspaceId, cleanName, normalizedUrl, domain, userId]
      );
      const site = inserted.rows?.[0];
      if (!site) throw new Error("site_insert_failed");
      await query("insert into dashboard_site_memberships (site_id, user_id, role) values ($1, $2, 'owner')", [site.id, userId]);
      await query("insert into dashboard_audit_events (workspace_id, site_id, actor_id, action, metadata) values ($1, $2, $3, $4, $5::jsonb)", [workspaceId, site.id, userId, "site.created", JSON.stringify({ domain })]);
      return safeRow(site);
    });
  }
  async function getSiteMembership(userId, siteId) {
    validUserId(userId);
    const result = await database.query(
      "select coalesce(sm.role, wm.role) as role from dashboard_sites s join dashboard_workspace_memberships wm on wm.workspace_id = s.workspace_id left join dashboard_site_memberships sm on sm.site_id = s.id and sm.user_id = $1 where s.id = $2 and wm.user_id = $1",
      [userId, siteId]
    );
    return result.rows?.[0] ? Object.freeze({ role: result.rows[0].role }) : null;
  }
  async function recordAuditEvent({ workspaceId, siteId = null, actorId = null, action, metadata = {} } = {}) {
    if (typeof action !== "string" || !action.trim() || action.length > 120) throw new TypeError("A valid audit action is required");
    await database.query(
      "insert into dashboard_audit_events (workspace_id, site_id, actor_id, action, metadata) values ($1, $2, $3, $4, $5::jsonb)",
      [workspaceId, siteId, actorId, action, JSON.stringify(metadata)]
    );
  }
  return Object.freeze({ listWorkspaces, createWorkspace, getWorkspaceMembership, listSites, createSite, getSiteMembership, recordAuditEvent });
}
