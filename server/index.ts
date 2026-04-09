import bcrypt from "bcryptjs";
import cookie from "cookie";
import express from "express";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import { db } from "./db.js";

type Role = "organizer" | "member";

type UserRecord = {
  id: string;
  email: string;
  name: string;
  account_role: Role;
  created_at: string;
};

type MembershipRecord = {
  club_id: string;
  role: Role;
};

type TaskStatus = "todo" | "in-progress" | "done";

type AuthedRequest = express.Request & {
  user?: UserRecord;
};

const app = express();
const port = Number(process.env.PORT ?? 3000);
const SESSION_COOKIE = "bookclubroom_session";
const DIST_ROOT = resolve(process.cwd(), "dist", "client");

const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(120),
  accountRole: z.enum(["organizer", "member"])
});

const loginSchema = z.object({
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z.string().min(8).max(120)
});

const clubSchema = z.object({
  name: z.string().trim().min(3).max(80),
  description: z.string().trim().min(8).max(300)
});

const joinSchema = z.object({
  inviteCode: z.string().trim().min(6).max(12).transform((value) => value.toUpperCase())
});

const suggestionSchema = z.object({
  title: z.string().trim().min(2).max(160),
  author: z.string().trim().min(2).max(120),
  notes: z.string().trim().min(8).max(1200),
  openLibraryKey: z.string().trim().max(100).optional().or(z.literal("")),
  coverUrl: z.string().trim().url().max(400).optional().or(z.literal("")),
  publishedYear: z.string().trim().max(12).optional().or(z.literal(""))
});

const commentSchema = z.object({
  body: z.string().trim().min(2).max(500)
});

const sessionSchema = z.object({
  title: z.string().trim().min(3).max(120),
  scheduledFor: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  agenda: z.string().trim().min(8).max(1200),
  bookSuggestionId: z.string().uuid()
});

const sessionTaskSchema = z.object({
  title: z.string().trim().min(3).max(120),
  details: z.string().trim().min(8).max(800),
  dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  assignedTo: z.string().uuid().optional().or(z.literal(""))
});

const sessionTaskStatusSchema = z.object({
  status: z.enum(["todo", "in-progress", "done"]),
  assignedTo: z.string().uuid().optional().or(z.literal(""))
});

function toIsoDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10);
}

function createInviteCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

function setSessionCookie(res: express.Response, sessionId: string) {
  res.setHeader(
    "Set-Cookie",
    cookie.serialize(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 30
    })
  );
}

function clearSessionCookie(res: express.Response) {
  res.setHeader(
    "Set-Cookie",
    cookie.serialize(SESSION_COOKIE, "", {
      httpOnly: true,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0
    })
  );
}

function publicUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    accountRole: user.account_role,
    createdAt: user.created_at
  };
}

function parseCookies(req: express.Request) {
  return cookie.parse(req.headers.cookie ?? "");
}

function getMembership(clubId: string, userId: string) {
  return (
    db
      .prepare(
        "SELECT club_id, role FROM club_memberships WHERE club_id = ? AND user_id = ? LIMIT 1"
      )
      .get(clubId, userId) as MembershipRecord | undefined
  );
}

function requireAuth(req: AuthedRequest, res: express.Response): UserRecord | null {
  if (!req.user) {
    res.status(401).json({ error: "Authentication required." });
    return null;
  }

  return req.user;
}

function requireMembership(
  req: AuthedRequest,
  res: express.Response,
  clubId: string
): { user: UserRecord; membership: MembershipRecord } | null {
  const user = requireAuth(req, res);
  if (!user) {
    return null;
  }

  const membership = getMembership(clubId, user.id);
  if (!membership) {
    res.status(403).json({ error: "You are not a member of this club." });
    return null;
  }

  return { user, membership };
}

function requireOrganizer(
  req: AuthedRequest,
  res: express.Response,
  clubId: string
): { user: UserRecord; membership: MembershipRecord } | null {
  const payload = requireMembership(req, res, clubId);
  if (!payload) {
    return null;
  }

  if (payload.membership.role !== "organizer") {
    res.status(403).json({ error: "Organizer role required." });
    return null;
  }

  return payload;
}

function jsonError(res: express.Response, status: number, error: string) {
  res.status(status).json({ error });
}

function logActivity(
  clubId: string,
  actorId: string,
  actorRole: Role,
  entityType: string,
  entityId: string,
  action: string,
  summary: string
) {
  db.prepare(
    `INSERT INTO activity_logs (
      id, club_id, actor_id, actor_role, entity_type, entity_id, action, summary
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(randomUUID(), clubId, actorId, actorRole, entityType, entityId, action, summary);
}

function buildBootstrap(userId: string) {
  const user = db
    .prepare(
      "SELECT id, email, name, account_role, created_at FROM users WHERE id = ? LIMIT 1"
    )
    .get(userId) as UserRecord | undefined;

  if (!user) {
    throw new Error("User not found.");
  }

  const clubs = db
    .prepare(
      `SELECT c.id, c.name, c.description, c.invite_code, c.created_at, cm.role
       FROM clubs c
       JOIN club_memberships cm ON cm.club_id = c.id
       WHERE cm.user_id = ?
       ORDER BY c.created_at ASC`
    )
    .all(user.id) as Array<{
      id: string;
      name: string;
      description: string;
      invite_code: string;
      created_at: string;
      role: Role;
    }>;

  return {
    user: publicUser(user),
    clubs: clubs.map((club) => {
      const members = db
        .prepare(
          `SELECT u.id, u.name, u.email, u.account_role, cm.role AS club_role, cm.joined_at
           FROM club_memberships cm
           JOIN users u ON u.id = cm.user_id
           WHERE cm.club_id = ?
           ORDER BY cm.role = 'organizer' DESC, u.name COLLATE NOCASE ASC`
        )
        .all(club.id) as Array<{
        id: string;
        name: string;
        email: string;
        account_role: Role;
        club_role: Role;
        joined_at: string;
      }>;

      const suggestions = db
        .prepare(
          `SELECT bs.id, bs.title, bs.author, bs.notes, bs.open_library_key, bs.cover_url,
                  bs.published_year, bs.created_at, bs.scheduled_session_id,
                  u.id AS creator_id, u.name AS creator_name, cm.role AS creator_role
           FROM book_suggestions bs
           JOIN users u ON u.id = bs.created_by
           JOIN club_memberships cm ON cm.club_id = bs.club_id AND cm.user_id = bs.created_by
           WHERE bs.club_id = ?
           ORDER BY (
             SELECT COUNT(*) FROM suggestion_votes sv WHERE sv.suggestion_id = bs.id
           ) DESC, bs.created_at DESC`
        )
        .all(club.id) as Array<{
        id: string;
        title: string;
        author: string;
        notes: string;
        open_library_key: string | null;
        cover_url: string | null;
        published_year: string | null;
        created_at: string;
        scheduled_session_id: string | null;
        creator_id: string;
        creator_name: string;
        creator_role: Role;
      }>;

      const sessions = db
        .prepare(
          `SELECT rs.id, rs.title, rs.scheduled_for, rs.agenda, rs.status, rs.created_at,
                  rs.book_suggestion_id,
                  u.id AS creator_id, u.name AS creator_name, cm.role AS creator_role,
                  bs.title AS book_title, bs.author AS book_author
           FROM reading_sessions rs
           JOIN users u ON u.id = rs.created_by
           JOIN club_memberships cm ON cm.club_id = rs.club_id AND cm.user_id = rs.created_by
           LEFT JOIN book_suggestions bs ON bs.id = rs.book_suggestion_id
           WHERE rs.club_id = ?
           ORDER BY rs.scheduled_for ASC, rs.created_at DESC`
        )
        .all(club.id) as Array<{
        id: string;
        title: string;
        scheduled_for: string;
        agenda: string;
        status: "planned" | "in-progress" | "completed";
        created_at: string;
        book_suggestion_id: string | null;
        creator_id: string;
        creator_name: string;
        creator_role: Role;
        book_title: string | null;
        book_author: string | null;
      }>;

      const activity = db
        .prepare(
          `SELECT al.id, al.summary, al.action, al.created_at,
                  u.id AS actor_id, u.name AS actor_name, al.actor_role
           FROM activity_logs al
           JOIN users u ON u.id = al.actor_id
           WHERE al.club_id = ?
           ORDER BY al.created_at DESC
           LIMIT 40`
        )
        .all(club.id) as Array<{
        id: string;
        summary: string;
        action: string;
        created_at: string;
        actor_id: string;
        actor_name: string;
        actor_role: Role;
      }>;

      return {
        id: club.id,
        name: club.name,
        description: club.description,
        inviteCode: club.invite_code,
        membershipRole: club.role,
        createdAt: club.created_at,
        memberCount: members.length,
        members: members.map((member) => ({
          id: member.id,
          name: member.name,
          email: member.email,
          accountRole: member.account_role,
          clubRole: member.club_role,
          joinedAt: member.joined_at
        })),
        suggestions: suggestions.map((suggestion) => {
          const comments = db
            .prepare(
              `SELECT sc.id, sc.body, sc.created_at, u.id AS actor_id, u.name AS actor_name,
                      cm.role AS actor_role
               FROM suggestion_comments sc
               JOIN users u ON u.id = sc.created_by
               JOIN club_memberships cm ON cm.club_id = sc.club_id AND cm.user_id = sc.created_by
               WHERE sc.suggestion_id = ?
               ORDER BY sc.created_at ASC`
            )
            .all(suggestion.id) as Array<{
            id: string;
            body: string;
            created_at: string;
            actor_id: string;
            actor_name: string;
            actor_role: Role;
          }>;

          const voteCount = (
            db
              .prepare("SELECT COUNT(*) AS count FROM suggestion_votes WHERE suggestion_id = ?")
              .get(suggestion.id) as { count: number }
          ).count;

          const viewerHasVoted = Boolean(
            db
              .prepare(
                "SELECT 1 FROM suggestion_votes WHERE suggestion_id = ? AND user_id = ? LIMIT 1"
              )
              .get(suggestion.id, user.id)
          );

          return {
            id: suggestion.id,
            title: suggestion.title,
            author: suggestion.author,
            notes: suggestion.notes,
            openLibraryKey: suggestion.open_library_key,
            coverUrl: suggestion.cover_url,
            publishedYear: suggestion.published_year,
            createdAt: suggestion.created_at,
            creator: {
              id: suggestion.creator_id,
              name: suggestion.creator_name,
              role: suggestion.creator_role
            },
            voteCount,
            viewerHasVoted,
            scheduledSessionId: suggestion.scheduled_session_id,
            comments: comments.map((comment) => ({
              id: comment.id,
              body: comment.body,
              createdAt: comment.created_at,
              actor: {
                id: comment.actor_id,
                name: comment.actor_name,
                role: comment.actor_role
              }
            }))
          };
        }),
        sessions: sessions.map((session) => {
          const tasks = db
            .prepare(
              `SELECT rst.id, rst.title, rst.details, rst.status, rst.due_at, rst.created_at,
                      rst.assigned_to,
                      creator.id AS creator_id, creator.name AS creator_name, creator_membership.role AS creator_role,
                      assignee.id AS assignee_id, assignee.name AS assignee_name, assignee_membership.role AS assignee_role
               FROM reading_session_tasks rst
               JOIN users creator ON creator.id = rst.created_by
               JOIN club_memberships creator_membership
                 ON creator_membership.club_id = rst.club_id AND creator_membership.user_id = rst.created_by
               LEFT JOIN users assignee ON assignee.id = rst.assigned_to
               LEFT JOIN club_memberships assignee_membership
                 ON assignee_membership.club_id = rst.club_id AND assignee_membership.user_id = rst.assigned_to
               WHERE rst.session_id = ?
               ORDER BY CASE rst.status
                 WHEN 'in-progress' THEN 0
                 WHEN 'todo' THEN 1
                 ELSE 2
               END, COALESCE(rst.due_at, '9999-12-31') ASC, rst.created_at ASC`
            )
            .all(session.id) as Array<{
            id: string;
            title: string;
            details: string;
            status: TaskStatus;
            due_at: string | null;
            created_at: string;
            assigned_to: string | null;
            creator_id: string;
            creator_name: string;
            creator_role: Role;
            assignee_id: string | null;
            assignee_name: string | null;
            assignee_role: Role | null;
          }>;

          return {
            id: session.id,
            title: session.title,
            scheduledFor: session.scheduled_for,
            agenda: session.agenda,
            status: session.status,
            createdAt: session.created_at,
            creator: {
              id: session.creator_id,
              name: session.creator_name,
              role: session.creator_role
            },
            linkedSuggestion: session.book_suggestion_id
              ? {
                  id: session.book_suggestion_id,
                  title: session.book_title ?? "Unknown",
                  author: session.book_author ?? "Unknown"
                }
              : null,
            tasks: tasks.map((task) => ({
              id: task.id,
              title: task.title,
              details: task.details,
              status: task.status,
              dueAt: task.due_at,
              createdAt: task.created_at,
              creator: {
                id: task.creator_id,
                name: task.creator_name,
                role: task.creator_role
              },
              assignee: task.assigned_to
                ? {
                    id: task.assignee_id!,
                    name: task.assignee_name ?? "Unknown",
                    role: task.assignee_role ?? "member"
                  }
                : null
            }))
          };
        }),
        activity: activity.map((entry) => ({
          id: entry.id,
          summary: entry.summary,
          action: entry.action,
          createdAt: entry.created_at,
          actor: {
            id: entry.actor_id,
            name: entry.actor_name,
            role: entry.actor_role
          }
        }))
      };
    })
  };
}

app.use(express.json({ limit: "1mb" }));

app.use((req: AuthedRequest, _res, next) => {
  const cookies = parseCookies(req);
  const sessionId = cookies[SESSION_COOKIE];

  if (!sessionId) {
    next();
    return;
  }

  const record = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.account_role, u.created_at
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ? AND s.expires_at > datetime('now')
       LIMIT 1`
    )
    .get(sessionId) as UserRecord | undefined;

  if (record) {
    req.user = record;
  }

  next();
});

app.post("/api/auth/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid signup payload.");
  }

  const { name, email, password, accountRole } = parsed.data;
  const existing = db.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").get(email);
  if (existing) {
    return jsonError(res, 409, "An account with that email already exists.");
  }

  const userId = randomUUID();
  const passwordHash = await bcrypt.hash(password, 10);

  db.prepare(
    "INSERT INTO users (id, email, password_hash, name, account_role) VALUES (?, ?, ?, ?, ?)"
  ).run(userId, email, passwordHash, name, accountRole);

  const sessionId = randomUUID();
  db.prepare("INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))").run(
    sessionId,
    userId
  );

  setSessionCookie(res, sessionId);
  res.status(201).json({ ok: true });
});

app.post("/api/auth/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid login payload.");
  }

  const { email, password } = parsed.data;
  const user = db
    .prepare("SELECT * FROM users WHERE email = ? LIMIT 1")
    .get(email) as (UserRecord & { password_hash: string }) | undefined;

  if (!user) {
    return jsonError(res, 401, "Invalid email or password.");
  }

  const isValid = await bcrypt.compare(password, user.password_hash);
  if (!isValid) {
    return jsonError(res, 401, "Invalid email or password.");
  }

  const sessionId = randomUUID();
  db.prepare("INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, datetime('now', '+30 days'))").run(
    sessionId,
    user.id
  );
  setSessionCookie(res, sessionId);
  res.json({ ok: true });
});

app.post("/api/auth/logout", (req, res) => {
  const sessionId = parseCookies(req)[SESSION_COOKIE];
  if (sessionId) {
    db.prepare("DELETE FROM auth_sessions WHERE id = ?").run(sessionId);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get("/api/bootstrap", (req: AuthedRequest, res) => {
  if (!req.user) {
    return jsonError(res, 401, "Authentication required.");
  }

  res.json(buildBootstrap(req.user.id));
});

app.get("/api/books/search", async (req, res) => {
  const user = requireAuth(req as AuthedRequest, res);
  if (!user) {
    return;
  }

  const query = z.string().trim().min(2).max(120).safeParse(req.query.q);
  if (!query.success) {
    return jsonError(res, 400, "Search query must be at least 2 characters.");
  }

  const response = await fetch(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(query.data)}&limit=8`
  );
  if (!response.ok) {
    return jsonError(res, 502, "Open Library search failed.");
  }

  const payload = (await response.json()) as {
    docs?: Array<{
      key?: string;
      title?: string;
      author_name?: string[];
      first_publish_year?: number;
      cover_i?: number;
    }>;
  };

  res.json({
    results: (payload.docs ?? [])
      .filter((doc) => doc.key && doc.title)
      .map((doc) => ({
        key: doc.key!,
        title: doc.title!,
        author: doc.author_name?.[0] ?? "Unknown author",
        firstPublishYear: doc.first_publish_year ? String(doc.first_publish_year) : null,
        coverUrl: doc.cover_i
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
          : null
      }))
  });
});

app.post("/api/clubs", (req: AuthedRequest, res) => {
  const user = requireAuth(req, res);
  if (!user) {
    return;
  }

  const parsed = clubSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid club payload.");
  }

  const clubId = randomUUID();
  let inviteCode = createInviteCode();
  while (db.prepare("SELECT id FROM clubs WHERE invite_code = ? LIMIT 1").get(inviteCode)) {
    inviteCode = createInviteCode();
  }

  db.transaction(() => {
    db.prepare(
      "INSERT INTO clubs (id, name, description, invite_code, created_by) VALUES (?, ?, ?, ?, ?)"
    ).run(clubId, parsed.data.name, parsed.data.description, inviteCode, user.id);

    db.prepare(
      "INSERT INTO club_memberships (id, club_id, user_id, role) VALUES (?, ?, ?, 'organizer')"
    ).run(randomUUID(), clubId, user.id);

    logActivity(
      clubId,
      user.id,
      "organizer",
      "club",
      clubId,
      "club.created",
      `${user.name} created club ${parsed.data.name}.`
    );
  })();

  res.status(201).json({ ok: true });
});

app.post("/api/clubs/join", (req: AuthedRequest, res) => {
  const user = requireAuth(req, res);
  if (!user) {
    return;
  }

  const parsed = joinSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid invite code.");
  }

  const club = db
    .prepare("SELECT id, name FROM clubs WHERE invite_code = ? LIMIT 1")
    .get(parsed.data.inviteCode) as { id: string; name: string } | undefined;

  if (!club) {
    return jsonError(res, 404, "Invite code not found.");
  }

  if (getMembership(club.id, user.id)) {
    return jsonError(res, 409, "You are already in this club.");
  }

  db.transaction(() => {
    db.prepare(
      "INSERT INTO club_memberships (id, club_id, user_id, role) VALUES (?, ?, ?, 'member')"
    ).run(randomUUID(), club.id, user.id);

    logActivity(
      club.id,
      user.id,
      "member",
      "membership",
      user.id,
      "member.joined",
      `${user.name} joined ${club.name} with an invite code.`
    );
  })();

  res.status(201).json({ ok: true });
});

app.post("/api/clubs/:clubId/suggestions", (req: AuthedRequest, res) => {
  const clubId = String(req.params.clubId);
  const payload = requireMembership(req, res, clubId);
  if (!payload) {
    return;
  }

  const parsed = suggestionSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid suggestion payload.");
  }

  const suggestionId = randomUUID();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO book_suggestions (
        id, club_id, title, author, notes, open_library_key, cover_url, published_year, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      suggestionId,
      clubId,
      parsed.data.title,
      parsed.data.author,
      parsed.data.notes,
      parsed.data.openLibraryKey || null,
      parsed.data.coverUrl || null,
      parsed.data.publishedYear || null,
      payload.user.id
    );

    logActivity(
      clubId,
      payload.user.id,
      payload.membership.role,
      "suggestion",
      suggestionId,
      "suggestion.created",
      `${payload.user.name} proposed ${parsed.data.title} by ${parsed.data.author}.`
    );
  })();

  res.status(201).json({ ok: true });
});

app.post("/api/suggestions/:suggestionId/comments", (req: AuthedRequest, res) => {
  const suggestion = db
    .prepare("SELECT id, club_id, title FROM book_suggestions WHERE id = ? LIMIT 1")
    .get(req.params.suggestionId) as { id: string; club_id: string; title: string } | undefined;

  if (!suggestion) {
    return jsonError(res, 404, "Suggestion not found.");
  }

  const payload = requireMembership(req, res, suggestion.club_id);
  if (!payload) {
    return;
  }

  const parsed = commentSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid comment payload.");
  }

  const commentId = randomUUID();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO suggestion_comments (id, suggestion_id, club_id, body, created_by)
       VALUES (?, ?, ?, ?, ?)`
    ).run(commentId, suggestion.id, suggestion.club_id, parsed.data.body, payload.user.id);

    logActivity(
      suggestion.club_id,
      payload.user.id,
      payload.membership.role,
      "comment",
      commentId,
      "comment.created",
      `${payload.user.name} commented on ${suggestion.title}.`
    );
  })();

  res.status(201).json({ ok: true });
});

app.post("/api/suggestions/:suggestionId/vote", (req: AuthedRequest, res) => {
  const suggestion = db
    .prepare("SELECT id, club_id, title FROM book_suggestions WHERE id = ? LIMIT 1")
    .get(req.params.suggestionId) as { id: string; club_id: string; title: string } | undefined;

  if (!suggestion) {
    return jsonError(res, 404, "Suggestion not found.");
  }

  const payload = requireMembership(req, res, suggestion.club_id);
  if (!payload) {
    return;
  }

  const existing = db
    .prepare("SELECT id FROM suggestion_votes WHERE suggestion_id = ? AND user_id = ? LIMIT 1")
    .get(suggestion.id, payload.user.id) as { id: string } | undefined;

  db.transaction(() => {
    if (existing) {
      db.prepare("DELETE FROM suggestion_votes WHERE id = ?").run(existing.id);
      logActivity(
        suggestion.club_id,
        payload.user.id,
        payload.membership.role,
        "vote",
        existing.id,
        "vote.removed",
        `${payload.user.name} removed a vote from ${suggestion.title}.`
      );
    } else {
      const voteId = randomUUID();
      db.prepare(
        "INSERT INTO suggestion_votes (id, suggestion_id, user_id) VALUES (?, ?, ?)"
      ).run(voteId, suggestion.id, payload.user.id);
      logActivity(
        suggestion.club_id,
        payload.user.id,
        payload.membership.role,
        "vote",
        voteId,
        "vote.added",
        `${payload.user.name} voted for ${suggestion.title}.`
      );
    }
  })();

  res.json({ ok: true });
});

app.post("/api/clubs/:clubId/sessions", (req: AuthedRequest, res) => {
  const clubId = String(req.params.clubId);
  const payload = requireOrganizer(req, res, clubId);
  if (!payload) {
    return;
  }

  const parsed = sessionSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid session payload.");
  }

  const suggestion = db
    .prepare(
      `SELECT id, title, author, scheduled_session_id
       FROM book_suggestions
       WHERE id = ? AND club_id = ?
       LIMIT 1`
    )
    .get(parsed.data.bookSuggestionId, clubId) as
    | { id: string; title: string; author: string; scheduled_session_id: string | null }
    | undefined;

  if (!suggestion) {
    return jsonError(res, 404, "Selected suggestion not found in this club.");
  }

  if (suggestion.scheduled_session_id) {
    return jsonError(res, 409, "That suggestion is already scheduled.");
  }

  const sessionId = randomUUID();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO reading_sessions (
        id, club_id, title, scheduled_for, agenda, status, book_suggestion_id, created_by
      ) VALUES (?, ?, ?, ?, ?, 'planned', ?, ?)`
    ).run(
      sessionId,
      clubId,
      parsed.data.title,
      toIsoDate(parsed.data.scheduledFor),
      parsed.data.agenda,
      suggestion.id,
      payload.user.id
    );

    db.prepare("UPDATE book_suggestions SET scheduled_session_id = ? WHERE id = ?").run(
      sessionId,
      suggestion.id
    );

    logActivity(
      clubId,
      payload.user.id,
      payload.membership.role,
      "session",
      sessionId,
      "session.scheduled",
      `${payload.user.name} scheduled ${suggestion.title} by ${suggestion.author} into ${parsed.data.title}.`
    );
  })();

  res.status(201).json({ ok: true });
});

app.post("/api/sessions/:sessionId/tasks", (req: AuthedRequest, res) => {
  const session = db
    .prepare("SELECT id, club_id, title FROM reading_sessions WHERE id = ? LIMIT 1")
    .get(req.params.sessionId) as { id: string; club_id: string; title: string } | undefined;

  if (!session) {
    return jsonError(res, 404, "Session not found.");
  }

  const payload = requireMembership(req, res, session.club_id);
  if (!payload) {
    return;
  }

  const parsed = sessionTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid task payload.");
  }

  if (parsed.data.assignedTo) {
    const assigneeMembership = getMembership(session.club_id, parsed.data.assignedTo);
    if (!assigneeMembership) {
      return jsonError(res, 400, "Assigned member must belong to this club.");
    }
  }

  const taskId = randomUUID();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO reading_session_tasks (
        id, session_id, club_id, title, details, status, assigned_to, created_by, due_at
      ) VALUES (?, ?, ?, ?, ?, 'todo', ?, ?, ?)`
    ).run(
      taskId,
      session.id,
      session.club_id,
      parsed.data.title,
      parsed.data.details,
      parsed.data.assignedTo || null,
      payload.user.id,
      parsed.data.dueAt ? toIsoDate(parsed.data.dueAt) : null
    );

    const assignee = parsed.data.assignedTo
      ? (db
          .prepare("SELECT name FROM users WHERE id = ? LIMIT 1")
          .get(parsed.data.assignedTo) as { name: string } | undefined)
      : undefined;

    logActivity(
      session.club_id,
      payload.user.id,
      payload.membership.role,
      "session-task",
      taskId,
      "session-task.created",
      assignee?.name
        ? `${payload.user.name} created task ${parsed.data.title} for ${assignee.name} in ${session.title}.`
        : `${payload.user.name} created task ${parsed.data.title} in ${session.title}.`
    );
  })();

  res.status(201).json({ ok: true });
});

app.post("/api/tasks/:taskId/status", (req: AuthedRequest, res) => {
  const task = db
    .prepare(
      `SELECT rst.id, rst.club_id, rst.title, rst.assigned_to, rs.title AS session_title
       FROM reading_session_tasks rst
       JOIN reading_sessions rs ON rs.id = rst.session_id
       WHERE rst.id = ?
       LIMIT 1`
    )
    .get(req.params.taskId) as
    | {
        id: string;
        club_id: string;
        title: string;
        assigned_to: string | null;
        session_title: string;
      }
    | undefined;

  if (!task) {
    return jsonError(res, 404, "Task not found.");
  }

  const payload = requireMembership(req, res, task.club_id);
  if (!payload) {
    return;
  }

  const parsed = sessionTaskStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    return jsonError(res, 400, "Invalid task update payload.");
  }

  if (parsed.data.assignedTo) {
    const assigneeMembership = getMembership(task.club_id, parsed.data.assignedTo);
    if (!assigneeMembership) {
      return jsonError(res, 400, "Assigned member must belong to this club.");
    }
  }

  db.transaction(() => {
    db.prepare("UPDATE reading_session_tasks SET status = ?, assigned_to = ? WHERE id = ?").run(
      parsed.data.status,
      parsed.data.assignedTo || null,
      task.id
    );

    const assignee = parsed.data.assignedTo
      ? (db
          .prepare("SELECT name FROM users WHERE id = ? LIMIT 1")
          .get(parsed.data.assignedTo) as { name: string } | undefined)
      : undefined;

    const summaryParts = [`${payload.user.name} moved ${task.title} to ${parsed.data.status}`];
    if (assignee?.name) {
      summaryParts.push(`and assigned it to ${assignee.name}`);
    } else if (task.assigned_to && !parsed.data.assignedTo) {
      summaryParts.push("and cleared the assignee");
    }
    summaryParts.push(`in ${task.session_title}.`);

    logActivity(
      task.club_id,
      payload.user.id,
      payload.membership.role,
      "session-task",
      task.id,
      "session-task.updated",
      summaryParts.join(" ")
    );
  })();

  res.json({ ok: true });
});

if (existsSync(DIST_ROOT)) {
  app.use(express.static(DIST_ROOT));

  app.get(/.*/, async (_req, res, next) => {
    try {
      const html = await readFile(resolve(DIST_ROOT, "index.html"), "utf8");
      res.type("html").send(html);
    } catch (error) {
      next(error);
    }
  });
}

app.listen(port, () => {
  console.log(`BookClubRoom listening on http://localhost:${port}`);
});
