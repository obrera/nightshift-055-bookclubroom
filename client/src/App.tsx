import { FormEvent, useEffect, useMemo, useState } from "react";

type Role = "organizer" | "member";

type User = {
  id: string;
  name: string;
  email: string;
  accountRole: Role;
  createdAt: string;
};

type ClubMember = {
  id: string;
  name: string;
  email: string;
  accountRole: Role;
  clubRole: Role;
  joinedAt: string;
};

type SuggestionComment = {
  id: string;
  body: string;
  createdAt: string;
  actor: {
    id: string;
    name: string;
    role: Role;
  };
};

type BookSuggestion = {
  id: string;
  title: string;
  author: string;
  notes: string;
  openLibraryKey: string | null;
  coverUrl: string | null;
  publishedYear: string | null;
  createdAt: string;
  creator: {
    id: string;
    name: string;
    role: Role;
  };
  voteCount: number;
  viewerHasVoted: boolean;
  scheduledSessionId: string | null;
  comments: SuggestionComment[];
};

type ReadingSession = {
  id: string;
  title: string;
  scheduledFor: string;
  agenda: string;
  status: "planned" | "in-progress" | "completed";
  createdAt: string;
  creator: {
    id: string;
    name: string;
    role: Role;
  };
  linkedSuggestion: {
    id: string;
    title: string;
    author: string;
  } | null;
  tasks: SessionTask[];
};

type SessionTask = {
  id: string;
  title: string;
  details: string;
  status: "todo" | "in-progress" | "done";
  dueAt: string | null;
  createdAt: string;
  creator: {
    id: string;
    name: string;
    role: Role;
  };
  assignee: {
    id: string;
    name: string;
    role: Role;
  } | null;
};

type ActivityItem = {
  id: string;
  summary: string;
  action: string;
  actor: {
    id: string;
    name: string;
    role: Role;
  };
  createdAt: string;
};

type Club = {
  id: string;
  name: string;
  description: string;
  inviteCode: string;
  membershipRole: Role;
  createdAt: string;
  memberCount: number;
  members: ClubMember[];
  suggestions: BookSuggestion[];
  sessions: ReadingSession[];
  activity: ActivityItem[];
};

type BootPayload = {
  user: User;
  clubs: Club[];
};

type SearchBook = {
  key: string;
  title: string;
  author: string;
  firstPublishYear: string | null;
  coverUrl: string | null;
};

type AuthMode = "login" | "signup";

type SessionTaskForm = {
  title: string;
  details: string;
  dueAt: string;
  assignedTo: string;
};

const today = new Date().toISOString().slice(0, 10);

function createTaskForm(): SessionTaskForm {
  return {
    title: "",
    details: "",
    dueAt: "",
    assignedTo: ""
  };
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    },
    ...init
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => ({ error: "Request failed." }))) as {
      error?: string;
    };
    throw new Error(payload.error ?? "Request failed.");
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

function classNames(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(" ");
}

function formatDate(value: string) {
  return new Date(`${value}T12:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function EmptyState(props: { title: string; body: string }) {
  return (
    <div className="empty-card">
      <h3>{props.title}</h3>
      <p>{props.body}</p>
    </div>
  );
}

function AuthShell(props: {
  mode: AuthMode;
  setMode: (value: AuthMode) => void;
  error: string | null;
  pending: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  authForm: {
    name: string;
    email: string;
    password: string;
    accountRole: Role;
  };
  setAuthForm: React.Dispatch<
    React.SetStateAction<{
      name: string;
      email: string;
      password: string;
      accountRole: Role;
    }>
  >;
}) {
  const isSignup = props.mode === "signup";

  return (
    <main className="auth-page">
      <section className="hero-panel">
        <div className="eyebrow">Nightshift 055</div>
        <h1>BookClubRoom</h1>
        <p className="hero-copy">
          Shared clubs, invite codes, proposal debates, ranked votes, and organizer-led reading
          sessions in one dark-mode workspace.
        </p>
        <div className="hero-grid">
          <div className="glass-card">
            <strong>Discussion workflow</strong>
            <span>Post suggestions, comment in-thread, and promote books with real votes.</span>
          </div>
          <div className="glass-card">
            <strong>Club orchestration</strong>
            <span>Create clubs, invite readers with a code, and schedule selected books into sessions.</span>
          </div>
          <div className="glass-card">
            <strong>Metadata enrichment</strong>
            <span>Search Open Library without leaving the workspace and attach covers + publication years.</span>
          </div>
        </div>
      </section>

      <section className="auth-card">
        <div className="auth-tabs">
          <button
            className={classNames("tab", props.mode === "login" && "active")}
            onClick={() => props.setMode("login")}
            type="button"
          >
            Log in
          </button>
          <button
            className={classNames("tab", props.mode === "signup" && "active")}
            onClick={() => props.setMode("signup")}
            type="button"
          >
            Sign up
          </button>
        </div>

        <form className="stack-form" onSubmit={props.onSubmit}>
          {isSignup ? (
            <label>
              <span>Name</span>
              <input
                value={props.authForm.name}
                onChange={(event) =>
                  props.setAuthForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Nadia Reader"
                required
              />
            </label>
          ) : null}

          <label>
            <span>Email</span>
            <input
              type="email"
              value={props.authForm.email}
              onChange={(event) =>
                props.setAuthForm((current) => ({ ...current, email: event.target.value }))
              }
              placeholder="reader@example.com"
              required
            />
          </label>

          <label>
            <span>Password</span>
            <input
              type="password"
              value={props.authForm.password}
              onChange={(event) =>
                props.setAuthForm((current) => ({ ...current, password: event.target.value }))
              }
              placeholder="Minimum 8 characters"
              required
            />
          </label>

          {isSignup ? (
            <label>
              <span>Account role</span>
              <select
                value={props.authForm.accountRole}
                onChange={(event) =>
                  props.setAuthForm((current) => ({
                    ...current,
                    accountRole: event.target.value as Role
                  }))
                }
              >
                <option value="organizer">Organizer</option>
                <option value="member">Member</option>
              </select>
            </label>
          ) : null}

          {props.error ? <div className="form-error">{props.error}</div> : null}

          <button className="primary-button" disabled={props.pending} type="submit">
            {props.pending ? "Working..." : isSignup ? "Create account" : "Log in"}
          </button>
        </form>
      </section>
    </main>
  );
}

export function App() {
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [boot, setBoot] = useState<BootPayload | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [selectedClubId, setSelectedClubId] = useState<string>("");
  const [authForm, setAuthForm] = useState({
    name: "",
    email: "",
    password: "",
    accountRole: "member" as Role
  });
  const [clubForm, setClubForm] = useState({ name: "", description: "" });
  const [joinCode, setJoinCode] = useState("");
  const [bookSearchQuery, setBookSearchQuery] = useState("");
  const [bookSearchResults, setBookSearchResults] = useState<SearchBook[]>([]);
  const [bookSearchPending, setBookSearchPending] = useState(false);
  const [suggestionForm, setSuggestionForm] = useState({
    title: "",
    author: "",
    notes: "",
    openLibraryKey: "",
    coverUrl: "",
    publishedYear: ""
  });
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [sessionForm, setSessionForm] = useState({
    title: "",
    scheduledFor: today,
    agenda: "",
    bookSuggestionId: ""
  });
  const [taskForms, setTaskForms] = useState<Record<string, SessionTaskForm>>({});

  async function refresh() {
    setLoading(true);
    try {
      const payload = await api<BootPayload>("/api/bootstrap");
      setBoot(payload);
      setSelectedClubId((current) => current || payload.clubs[0]?.id || "");
      setError(null);
    } catch {
      setBoot(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const selectedClub = useMemo(
    () => boot?.clubs.find((club) => club.id === selectedClubId) ?? boot?.clubs[0] ?? null,
    [boot, selectedClubId]
  );

  useEffect(() => {
    if (selectedClub) {
      setSelectedClubId(selectedClub.id);
      setSessionForm((current) => ({
        ...current,
        bookSuggestionId:
          current.bookSuggestionId ||
          selectedClub.suggestions.find((suggestion) => !suggestion.scheduledSessionId)?.id ||
          ""
      }));
    }
  }, [selectedClub]);

  async function submitWithRefresh(action: () => Promise<void>, reset?: () => void) {
    setPending(true);
    setError(null);
    try {
      await action();
      reset?.();
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Request failed.");
    } finally {
      setPending(false);
    }
  }

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (authMode === "signup") {
        await api("/api/auth/signup", {
          method: "POST",
          body: JSON.stringify(authForm)
        });
      } else {
        await api("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({
            email: authForm.email,
            password: authForm.password
          })
        });
      }
      setAuthForm({
        name: "",
        email: "",
        password: "",
        accountRole: "member"
      });
      await refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Authentication failed.");
    } finally {
      setPending(false);
    }
  }

  async function handleLogout() {
    await submitWithRefresh(
      () => api("/api/auth/logout", { method: "POST" }).then(() => undefined),
      () => {
        setBoot(null);
        setSelectedClubId("");
      }
    );
  }

  async function searchBooks() {
    if (!bookSearchQuery.trim()) {
      setBookSearchResults([]);
      return;
    }

    setBookSearchPending(true);
    setError(null);
    try {
      const payload = await api<{ results: SearchBook[] }>(
        `/api/books/search?q=${encodeURIComponent(bookSearchQuery.trim())}`
      );
      setBookSearchResults(payload.results);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Search failed.");
    } finally {
      setBookSearchPending(false);
    }
  }

  if (loading) {
    return (
      <main className="loading-shell">
        <div className="loading-card">Loading BookClubRoom…</div>
      </main>
    );
  }

  if (!boot) {
    return (
      <AuthShell
        mode={authMode}
        setMode={setAuthMode}
        error={error}
        pending={pending}
        onSubmit={handleAuth}
        authForm={authForm}
        setAuthForm={setAuthForm}
      />
    );
  }

  const unscheduledSuggestions =
    selectedClub?.suggestions.filter((suggestion) => !suggestion.scheduledSessionId) ?? [];

  function sessionTaskForm(sessionId: string): SessionTaskForm {
    return taskForms[sessionId] ?? createTaskForm();
  }

  return (
    <main className="app-shell">
      <header className="app-header">
        <div>
          <div className="eyebrow">Collaborative book club workspace</div>
          <h1>BookClubRoom</h1>
          <p>
            Signed in as <strong>{boot.user.name}</strong> ({boot.user.accountRole})
          </p>
        </div>
        <div className="header-actions">
          <div className="chip">{boot.clubs.length} clubs</div>
          <button className="secondary-button" onClick={() => void handleLogout()} type="button">
            Log out
          </button>
        </div>
      </header>

      {error ? <div className="banner-error">{error}</div> : null}

      <section className="top-grid">
        <aside className="surface sidebar-panel">
          <div className="section-heading">
            <div>
              <h2>Your clubs</h2>
              <p>Create a space or join with an invite code.</p>
            </div>
          </div>

          <div className="club-list">
            {boot.clubs.map((club) => (
              <button
                key={club.id}
                className={classNames("club-button", selectedClub?.id === club.id && "active")}
                onClick={() => setSelectedClubId(club.id)}
                type="button"
              >
                <div>
                  <strong>{club.name}</strong>
                  <span>{club.memberCount} members</span>
                </div>
                <em>{club.membershipRole}</em>
              </button>
            ))}
          </div>

          <form
            className="stack-form"
            onSubmit={(event) => {
              event.preventDefault();
              void submitWithRefresh(
                () =>
                  api("/api/clubs", {
                    method: "POST",
                    body: JSON.stringify(clubForm)
                  }).then(() => undefined),
                () => setClubForm({ name: "", description: "" })
              );
            }}
          >
            <h3>Create club</h3>
            <label>
              <span>Club name</span>
              <input
                value={clubForm.name}
                onChange={(event) =>
                  setClubForm((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Speculative Fiction Circle"
                required
              />
            </label>
            <label>
              <span>Description</span>
              <textarea
                rows={3}
                value={clubForm.description}
                onChange={(event) =>
                  setClubForm((current) => ({ ...current, description: event.target.value }))
                }
                placeholder="Monthly club for translated sci-fi, weird fiction, and ambitious novellas."
                required
              />
            </label>
            <button className="primary-button" disabled={pending} type="submit">
              Create club
            </button>
          </form>

          <form
            className="inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              void submitWithRefresh(
                () =>
                  api("/api/clubs/join", {
                    method: "POST",
                    body: JSON.stringify({ inviteCode: joinCode })
                  }).then(() => undefined),
                () => setJoinCode("")
              );
            }}
          >
            <input
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value.toUpperCase())}
              placeholder="Invite code"
              required
            />
            <button className="secondary-button" disabled={pending} type="submit">
              Join
            </button>
          </form>
        </aside>

        <section className="surface workspace-panel">
          {selectedClub ? (
            <>
              <div className="section-heading">
                <div>
                  <h2>{selectedClub.name}</h2>
                  <p>{selectedClub.description}</p>
                </div>
                <div className="badge-stack">
                  <div className="chip">Invite: {selectedClub.inviteCode}</div>
                  <div className="chip muted">{selectedClub.membershipRole}</div>
                </div>
              </div>

              <div className="stats-grid">
                <div className="stat-card">
                  <span>Open suggestions</span>
                  <strong>{selectedClub.suggestions.length}</strong>
                  <p>Books being debated right now.</p>
                </div>
                <div className="stat-card">
                  <span>Scheduled sessions</span>
                  <strong>{selectedClub.sessions.length}</strong>
                  <p>Organizer-managed reading sessions.</p>
                </div>
                <div className="stat-card">
                  <span>Activity items</span>
                  <strong>{selectedClub.activity.length}</strong>
                  <p>Every event is tied to a named actor.</p>
                </div>
              </div>

              <div className="workspace-grid">
                <section className="panel-block">
                  <div className="panel-header">
                    <div>
                      <h3>Open Library search</h3>
                      <p>Bring covers and publication years into a suggestion draft.</p>
                    </div>
                  </div>

                  <div className="inline-form">
                    <input
                      value={bookSearchQuery}
                      onChange={(event) => setBookSearchQuery(event.target.value)}
                      placeholder="Search title or author"
                    />
                    <button
                      className="secondary-button"
                      disabled={bookSearchPending}
                      onClick={() => void searchBooks()}
                      type="button"
                    >
                      {bookSearchPending ? "Searching..." : "Search"}
                    </button>
                  </div>

                  <div className="search-results">
                    {bookSearchResults.map((result) => (
                      <button
                        key={result.key}
                        className="search-card"
                        onClick={() =>
                          setSuggestionForm({
                            title: result.title,
                            author: result.author,
                            notes: "",
                            openLibraryKey: result.key,
                            coverUrl: result.coverUrl ?? "",
                            publishedYear: result.firstPublishYear ?? ""
                          })
                        }
                        type="button"
                      >
                        <div className="cover-shell">
                          {result.coverUrl ? (
                            <img alt={`${result.title} cover`} src={result.coverUrl} />
                          ) : (
                            <span>No cover</span>
                          )}
                        </div>
                        <div>
                          <strong>{result.title}</strong>
                          <p>{result.author}</p>
                          <span>{result.firstPublishYear ?? "Year unknown"}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="panel-block">
                  <div className="panel-header">
                    <div>
                      <h3>Post a suggestion</h3>
                      <p>Propose the next read and attach context for the group.</p>
                    </div>
                  </div>

                  <form
                    className="stack-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submitWithRefresh(
                        () =>
                          api(`/api/clubs/${selectedClub.id}/suggestions`, {
                            method: "POST",
                            body: JSON.stringify(suggestionForm)
                          }).then(() => undefined),
                        () =>
                          setSuggestionForm({
                            title: "",
                            author: "",
                            notes: "",
                            openLibraryKey: "",
                            coverUrl: "",
                            publishedYear: ""
                          })
                      );
                    }}
                  >
                    <label>
                      <span>Title</span>
                      <input
                        value={suggestionForm.title}
                        onChange={(event) =>
                          setSuggestionForm((current) => ({ ...current, title: event.target.value }))
                        }
                        required
                      />
                    </label>
                    <label>
                      <span>Author</span>
                      <input
                        value={suggestionForm.author}
                        onChange={(event) =>
                          setSuggestionForm((current) => ({
                            ...current,
                            author: event.target.value
                          }))
                        }
                        required
                      />
                    </label>
                    <label>
                      <span>Pitch</span>
                      <textarea
                        rows={4}
                        value={suggestionForm.notes}
                        onChange={(event) =>
                          setSuggestionForm((current) => ({ ...current, notes: event.target.value }))
                        }
                        placeholder="Why this book belongs in the room right now."
                        required
                      />
                    </label>
                    <div className="compact-grid">
                      <label>
                        <span>Open Library key</span>
                        <input
                          value={suggestionForm.openLibraryKey}
                          onChange={(event) =>
                            setSuggestionForm((current) => ({
                              ...current,
                              openLibraryKey: event.target.value
                            }))
                          }
                        />
                      </label>
                      <label>
                        <span>Published year</span>
                        <input
                          value={suggestionForm.publishedYear}
                          onChange={(event) =>
                            setSuggestionForm((current) => ({
                              ...current,
                              publishedYear: event.target.value
                            }))
                          }
                        />
                      </label>
                    </div>
                    <label>
                      <span>Cover URL</span>
                      <input
                        value={suggestionForm.coverUrl}
                        onChange={(event) =>
                          setSuggestionForm((current) => ({
                            ...current,
                            coverUrl: event.target.value
                          }))
                        }
                      />
                    </label>
                    <button className="primary-button" disabled={pending} type="submit">
                      Add suggestion
                    </button>
                  </form>
                </section>

                <section className="panel-block span-2">
                  <div className="panel-header">
                    <div>
                      <h3>Discussion + voting</h3>
                      <p>Debate candidates, add comments, and surface the book that should win the room.</p>
                    </div>
                  </div>

                  <div className="suggestion-list">
                    {selectedClub.suggestions.length ? (
                      selectedClub.suggestions.map((suggestion) => (
                        <article className="suggestion-card" key={suggestion.id}>
                          <div className="suggestion-top">
                            <div className="suggestion-cover">
                              {suggestion.coverUrl ? (
                                <img alt={`${suggestion.title} cover`} src={suggestion.coverUrl} />
                              ) : (
                                <span>No cover</span>
                              )}
                            </div>
                            <div className="suggestion-copy">
                              <div className="suggestion-headline">
                                <div>
                                  <h4>{suggestion.title}</h4>
                                  <p>
                                    {suggestion.author}
                                    {suggestion.publishedYear ? ` · ${suggestion.publishedYear}` : ""}
                                  </p>
                                </div>
                                <button
                                  className={classNames(
                                    "vote-button",
                                    suggestion.viewerHasVoted && "active"
                                  )}
                                  onClick={() =>
                                    void submitWithRefresh(() =>
                                      api(`/api/suggestions/${suggestion.id}/vote`, {
                                        method: "POST"
                                      }).then(() => undefined)
                                    )
                                  }
                                  type="button"
                                >
                                  {suggestion.viewerHasVoted ? "Voted" : "Vote"} · {suggestion.voteCount}
                                </button>
                              </div>
                              <p className="suggestion-notes">{suggestion.notes}</p>
                              <div className="meta-row">
                                <span>
                                  Proposed by {suggestion.creator.name} ({suggestion.creator.role})
                                </span>
                                <span>{formatDateTime(suggestion.createdAt)}</span>
                                {suggestion.scheduledSessionId ? (
                                  <span className="scheduled-chip">Scheduled</span>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="comment-list">
                            {suggestion.comments.map((comment) => (
                              <div className="comment-card" key={comment.id}>
                                <div className="comment-meta">
                                  <strong>{comment.actor.name}</strong>
                                  <span>{comment.actor.role}</span>
                                  <time>{formatDateTime(comment.createdAt)}</time>
                                </div>
                                <p>{comment.body}</p>
                              </div>
                            ))}
                            {!suggestion.comments.length ? (
                              <EmptyState
                                title="No comments yet"
                                body="The first reply usually turns a book pitch into a decision."
                              />
                            ) : null}
                          </div>

                          <form
                            className="inline-form"
                            onSubmit={(event) => {
                              event.preventDefault();
                              void submitWithRefresh(
                                () =>
                                  api(`/api/suggestions/${suggestion.id}/comments`, {
                                    method: "POST",
                                    body: JSON.stringify({
                                      body: commentDrafts[suggestion.id] ?? ""
                                    })
                                  }).then(() => undefined),
                                () =>
                                  setCommentDrafts((current) => ({
                                    ...current,
                                    [suggestion.id]: ""
                                  }))
                              );
                            }}
                          >
                            <input
                              value={commentDrafts[suggestion.id] ?? ""}
                              onChange={(event) =>
                                setCommentDrafts((current) => ({
                                  ...current,
                                  [suggestion.id]: event.target.value
                                }))
                              }
                              placeholder="Add a comment about pacing, relevance, or group fit"
                              required
                            />
                            <button className="secondary-button" disabled={pending} type="submit">
                              Comment
                            </button>
                          </form>
                        </article>
                      ))
                    ) : (
                      <EmptyState
                        title="No suggestions yet"
                        body="Search Open Library above, then post the first candidate to get discussion moving."
                      />
                    )}
                  </div>
                </section>

                <section className="panel-block">
                  <div className="panel-header">
                    <div>
                      <h3>Reading sessions</h3>
                      <p>Only organizers can lock in the selected book and session date.</p>
                    </div>
                  </div>

                  {selectedClub.membershipRole === "organizer" ? (
                    <form
                      className="stack-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void submitWithRefresh(
                          () =>
                            api(`/api/clubs/${selectedClub.id}/sessions`, {
                              method: "POST",
                              body: JSON.stringify(sessionForm)
                            }).then(() => undefined),
                          () =>
                            setSessionForm({
                              title: "",
                              scheduledFor: today,
                              agenda: "",
                              bookSuggestionId:
                                unscheduledSuggestions.find((suggestion) => !suggestion.scheduledSessionId)?.id ||
                                ""
                            })
                        );
                      }}
                    >
                      <label>
                        <span>Session title</span>
                        <input
                          value={sessionForm.title}
                          onChange={(event) =>
                            setSessionForm((current) => ({ ...current, title: event.target.value }))
                          }
                          placeholder="April pick kickoff"
                          required
                        />
                      </label>
                      <div className="compact-grid">
                        <label>
                          <span>Date</span>
                          <input
                            type="date"
                            value={sessionForm.scheduledFor}
                            onChange={(event) =>
                              setSessionForm((current) => ({
                                ...current,
                                scheduledFor: event.target.value
                              }))
                            }
                            required
                          />
                        </label>
                        <label>
                          <span>Selected book</span>
                          <select
                            value={sessionForm.bookSuggestionId}
                            onChange={(event) =>
                              setSessionForm((current) => ({
                                ...current,
                                bookSuggestionId: event.target.value
                              }))
                            }
                            required
                          >
                            <option value="">Choose a suggestion</option>
                            {unscheduledSuggestions.map((suggestion) => (
                              <option key={suggestion.id} value={suggestion.id}>
                                {suggestion.title} by {suggestion.author}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <label>
                        <span>Agenda</span>
                        <textarea
                          rows={4}
                          value={sessionForm.agenda}
                          onChange={(event) =>
                            setSessionForm((current) => ({ ...current, agenda: event.target.value }))
                          }
                          placeholder="Themes to discuss, pages to cover, and facilitation notes."
                          required
                        />
                      </label>
                      <button className="primary-button" disabled={pending} type="submit">
                        Schedule session
                      </button>
                    </form>
                  ) : (
                    <EmptyState
                      title="Organizer action"
                      body="Members can drive discussion and voting, but only organizers can schedule the selected book."
                    />
                  )}

                  <div className="session-list">
                    {selectedClub.sessions.map((session) => (
                      <article className="session-card" key={session.id}>
                        <div className="session-top">
                          <div>
                            <h4>{session.title}</h4>
                            <p>{formatDate(session.scheduledFor)}</p>
                          </div>
                          <span className="status-pill">{session.status}</span>
                        </div>
                        {session.linkedSuggestion ? (
                          <div className="linked-book">
                            {session.linkedSuggestion.title} by {session.linkedSuggestion.author}
                          </div>
                        ) : null}
                        <p>{session.agenda}</p>
                        <div className="meta-row">
                          <span>
                            Scheduled by {session.creator.name} ({session.creator.role})
                          </span>
                          <span>{formatDateTime(session.createdAt)}</span>
                        </div>

                        <div className="session-tasks">
                          <div className="mini-heading">
                            <h5>Session tasks</h5>
                            <span>{session.tasks.length} tracked items</span>
                          </div>

                          <div className="task-list">
                            {session.tasks.map((task) => (
                              <div className="task-card" key={task.id}>
                                <div className="task-top">
                                  <div>
                                    <strong>{task.title}</strong>
                                    <p>{task.details}</p>
                                  </div>
                                  <span className={`task-status task-status-${task.status}`}>
                                    {task.status}
                                  </span>
                                </div>

                                <div className="meta-row">
                                  <span>
                                    Owner: {task.assignee ? `${task.assignee.name} (${task.assignee.role})` : "Unassigned"}
                                  </span>
                                  <span>{task.dueAt ? `Due ${formatDate(task.dueAt)}` : "No due date"}</span>
                                  <span>Added by {task.creator.name}</span>
                                </div>

                                <div className="compact-grid task-controls">
                                  <label>
                                    <span>Status</span>
                                    <select
                                      value={task.status}
                                      onChange={(event) =>
                                        void submitWithRefresh(() =>
                                          api(`/api/tasks/${task.id}/status`, {
                                            method: "POST",
                                            body: JSON.stringify({
                                              status: event.target.value,
                                              assignedTo: task.assignee?.id ?? ""
                                            })
                                          }).then(() => undefined)
                                        )
                                      }
                                    >
                                      <option value="todo">To do</option>
                                      <option value="in-progress">In progress</option>
                                      <option value="done">Done</option>
                                    </select>
                                  </label>

                                  <label>
                                    <span>Assign member</span>
                                    <select
                                      value={task.assignee?.id ?? ""}
                                      onChange={(event) =>
                                        void submitWithRefresh(() =>
                                          api(`/api/tasks/${task.id}/status`, {
                                            method: "POST",
                                            body: JSON.stringify({
                                              status: task.status,
                                              assignedTo: event.target.value
                                            })
                                          }).then(() => undefined)
                                        )
                                      }
                                    >
                                      <option value="">Unassigned</option>
                                      {selectedClub.members.map((member) => (
                                        <option key={member.id} value={member.id}>
                                          {member.name} ({member.clubRole})
                                        </option>
                                      ))}
                                    </select>
                                  </label>
                                </div>
                              </div>
                            ))}

                            {!session.tasks.length ? (
                              <EmptyState
                                title="No tasks yet"
                                body="Track discussion prompts, facilitation prep, and reading follow-ups inside the session."
                              />
                            ) : null}
                          </div>

                          <form
                            className="stack-form task-form"
                            onSubmit={(event) => {
                              const form = sessionTaskForm(session.id);
                              event.preventDefault();
                              void submitWithRefresh(
                                () =>
                                  api(`/api/sessions/${session.id}/tasks`, {
                                    method: "POST",
                                    body: JSON.stringify(form)
                                  }).then(() => undefined),
                                () =>
                                  setTaskForms((current) => ({
                                    ...current,
                                    [session.id]: createTaskForm()
                                  }))
                              );
                            }}
                          >
                            <div className="mini-heading">
                              <h5>Add task</h5>
                              <span>Persisted to the shared room</span>
                            </div>

                            <label>
                              <span>Task title</span>
                              <input
                                value={sessionTaskForm(session.id).title}
                                onChange={(event) =>
                                  setTaskForms((current) => ({
                                    ...current,
                                    [session.id]: {
                                      ...(current[session.id] ?? createTaskForm()),
                                      title: event.target.value
                                    }
                                  }))
                                }
                                placeholder="Lead themes roundtable"
                                required
                              />
                            </label>

                            <label>
                              <span>Details</span>
                              <textarea
                                rows={3}
                                value={sessionTaskForm(session.id).details}
                                onChange={(event) =>
                                  setTaskForms((current) => ({
                                    ...current,
                                    [session.id]: {
                                      ...(current[session.id] ?? createTaskForm()),
                                      details: event.target.value
                                    }
                                  }))
                                }
                                placeholder="Capture 3 prompts on narration, politics, and ending payoff."
                                required
                              />
                            </label>

                            <div className="compact-grid">
                              <label>
                                <span>Due date</span>
                                <input
                                  type="date"
                                  value={sessionTaskForm(session.id).dueAt}
                                  onChange={(event) =>
                                    setTaskForms((current) => ({
                                      ...current,
                                      [session.id]: {
                                        ...(current[session.id] ?? createTaskForm()),
                                        dueAt: event.target.value
                                      }
                                    }))
                                  }
                                />
                              </label>

                              <label>
                                <span>Assign member</span>
                                <select
                                  value={sessionTaskForm(session.id).assignedTo}
                                  onChange={(event) =>
                                    setTaskForms((current) => ({
                                      ...current,
                                      [session.id]: {
                                        ...(current[session.id] ?? createTaskForm()),
                                        assignedTo: event.target.value
                                      }
                                    }))
                                  }
                                >
                                  <option value="">Unassigned</option>
                                  {selectedClub.members.map((member) => (
                                    <option key={member.id} value={member.id}>
                                      {member.name} ({member.clubRole})
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>

                            <button className="secondary-button" disabled={pending} type="submit">
                              Add task
                            </button>
                          </form>
                        </div>
                      </article>
                    ))}
                    {!selectedClub.sessions.length ? (
                      <EmptyState
                        title="No sessions scheduled"
                        body="Once voting converges, schedule the winning book into a real reading session."
                      />
                    ) : null}
                  </div>
                </section>

                <section className="panel-block">
                  <div className="panel-header">
                    <div>
                      <h3>Members</h3>
                      <p>Role visibility stays explicit for both account and club access.</p>
                    </div>
                  </div>

                  <div className="member-list">
                    {selectedClub.members.map((member) => (
                      <div className="member-card" key={member.id}>
                        <strong>{member.name}</strong>
                        <span>{member.email}</span>
                        <div className="meta-row">
                          <span>{member.accountRole} account</span>
                          <span>{member.clubRole} in club</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="panel-block span-2">
                  <div className="panel-header">
                    <div>
                      <h3>Activity timeline</h3>
                      <p>Every mutation is attributed to an actor and role.</p>
                    </div>
                  </div>

                  <div className="timeline">
                    {selectedClub.activity.map((item) => (
                      <div className="timeline-item" key={item.id}>
                        <div className="timeline-dot" />
                        <div>
                          <div className="timeline-head">
                            <strong>{item.actor.name}</strong>
                            <span>{item.actor.role}</span>
                            <time>{formatDateTime(item.createdAt)}</time>
                          </div>
                          <p>{item.summary}</p>
                        </div>
                      </div>
                    ))}
                    {!selectedClub.activity.length ? (
                      <EmptyState
                        title="No activity yet"
                        body="The timeline fills automatically as people create, vote, comment, join, and schedule."
                      />
                    ) : null}
                  </div>
                </section>
              </div>
            </>
          ) : (
            <EmptyState
              title="No clubs yet"
              body="Create a club on the left or join one with an invite code to unlock the workspace."
            />
          )}
        </section>
      </section>
    </main>
  );
}
