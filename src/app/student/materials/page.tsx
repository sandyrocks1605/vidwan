"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import AppShell from "@/components/app/AppShell";
import { getSupabaseClient } from "@/lib/supabase/client";
import { useToast } from "@/components/ui/Toast";
import {
  Badge,
  EmptyState,
  InlineAlert,
  LoadingCard,
  PageHeader,
  SearchInput,
  StatCard,
} from "@/components/ui/ui";
import { Icon } from "@/lib/ui";
import { formatBytes, formatDate } from "@/lib/format";
import { downloadFile, getSignedUrl } from "@/lib/storage";
import { fetchClasses, type ClassInfo } from "@/lib/data";
import type { Resource } from "@/lib/types";

const TYPE_LABEL: Record<Resource["type"], string> = {
  PDF: "PDF",
  SLIDES: "Presentation",
  DOCUMENT: "Document",
  IMAGE: "Image",
  LINK: "Link",
  NOTE: "Note",
};

function typeIcon(type: Resource["type"]) {
  if (type === "LINK") return "link";
  if (type === "SLIDES") return "layers";
  if (type === "IMAGE") return "eye";
  if (type === "NOTE") return "book";
  return "file";
}

export default function StudentMaterialsPage() {
  const toast = useToast();
  const [classes, setClasses] = useState<ClassInfo[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const supabase = getSupabaseClient();
      const [classList, resourceResult] = await Promise.all([
        fetchClasses(supabase),
        supabase.from("resources").select("*").order("publish_at", { ascending: false }),
      ]);
      if (resourceResult.error) throw resourceResult.error;
      setClasses(classList.filter((item) => !item.is_archived));
      setResources(((resourceResult.data ?? []) as Resource[]).filter((item) => new Date(item.publish_at).getTime() <= Date.now()));
    } catch {
      setError("Your study materials could not be loaded. Please try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const classMap = useMemo(() => new Map(classes.map((item) => [item.id, item])), [classes]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return resources.filter((item) => {
      if (classFilter && item.class_id !== classFilter) return false;
      if (typeFilter && item.type !== typeFilter) return false;
      if (!term) return true;
      return [item.title, item.description, item.subject ?? "", item.chapter ?? "", item.file_name ?? ""]
        .some((value) => value.toLowerCase().includes(term));
    });
  }, [resources, search, classFilter, typeFilter]);

  const openResource = async (item: Resource) => {
    setBusyId(item.id);
    try {
      if (item.type === "LINK" && item.external_url) {
        window.open(item.external_url, "_blank", "noopener,noreferrer");
      } else if (item.file_path) {
        const url = await getSignedUrl(getSupabaseClient(), item.file_path);
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } catch (openError) {
      toast.push(openError instanceof Error ? openError.message : "The material could not be opened.", "error");
    } finally {
      setBusyId("");
    }
  };

  const download = async (item: Resource) => {
    if (!item.file_path) return;
    setBusyId(item.id);
    try {
      await downloadFile(getSupabaseClient(), item.file_path, item.file_name ?? undefined);
    } catch (downloadError) {
      toast.push(downloadError instanceof Error ? downloadError.message : "The file could not be downloaded.", "error");
    } finally {
      setBusyId("");
    }
  };

  const subjects = useMemo(() => Array.from(new Set(classes.map((item) => item.subject_name).filter(Boolean))), [classes]);

  return (
    <AppShell role="student">
      <div className="space-y-6">
        <PageHeader
          eyebrow="Learning library"
          title="Classes & study materials"
          description="Everything your teachers have shared, organised by class and chapter."
        />

        {error && <InlineAlert tone="error">{error}</InlineAlert>}

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((item) => <LoadingCard key={item} />)}
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="My classes" value={classes.length} icon="cap" tone="accent" />
              <StatCard label="Study materials" value={resources.length} icon="bookOpen" />
              <StatCard label="Subjects" value={subjects.length} icon="layers" />
            </div>

            {classes.length === 0 ? (
              <EmptyState
                icon="cap"
                title="You are not in a class yet"
                text="Your teacher will add you to a class. Study materials and assignments will appear here automatically."
              />
            ) : (
              <section>
                <h2 className="app-section-title">My classes</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {classes.map((item) => {
                    const count = resources.filter((resource) => resource.class_id === item.id).length;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setClassFilter(classFilter === item.id ? "" : item.id)}
                        className={`app-card app-card-hover p-4 text-left ${
                          classFilter === item.id ? "!border-[#7aa7ff]/50 !bg-[#7aa7ff]/[0.08]" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--app-text)]">
                              {item.name}{item.section ? ` · ${item.section}` : ""}
                            </p>
                            <p className="mt-0.5 text-xs text-[var(--app-faint)]">
                              {item.subject_name || "General"} · {item.teacher_name || "Teacher"}
                            </p>
                          </div>
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.04] text-[#9dc0ff]">
                            <Icon name="cap" size={16} />
                          </span>
                        </div>
                        {item.description && <p className="mt-2 line-clamp-2 text-xs leading-5 text-[var(--app-muted)]">{item.description}</p>}
                        <p className="mt-3 text-[11px] text-[var(--app-faint)]">{count} material{count === 1 ? "" : "s"}</p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            <section>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="app-section-title">
                  Materials {classFilter && <span className="ml-1 text-xs font-normal text-[var(--app-muted)]">· {classMap.get(classFilter)?.name}</span>}
                </h2>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <SearchInput value={search} onChange={setSearch} placeholder="Search materials, chapters…" className="sm:w-64" />
                  <select className="select sm:w-40" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Filter by type">
                    <option value="">All types</option>
                    {Object.entries(TYPE_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="mt-4">
                  <EmptyState
                    icon="book"
                    title={resources.length === 0 ? "No study materials yet" : "No materials match your filters"}
                    text={resources.length === 0 ? "When your teachers share PDFs, presentations or links, they will appear here." : "Try a different search, class or material type."}
                  />
                </div>
              ) : (
                <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filtered.map((item) => (
                    <article key={item.id} className="app-card app-card-hover flex flex-col p-5">
                      <div className="flex items-start justify-between gap-3">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[0.04] text-[#9dc0ff]">
                          <Icon name={typeIcon(item.type)} size={18} />
                        </span>
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Badge tone="info">{TYPE_LABEL[item.type]}</Badge>
                          {classFilter === "" && classMap.get(item.class_id) && (
                            <Badge>{classMap.get(item.class_id)?.name}</Badge>
                          )}
                        </div>
                      </div>
                      <h3 className="mt-3 text-base font-semibold tracking-[-0.02em] text-[var(--app-text)]">{item.title}</h3>
                      <p className="mt-1 text-xs text-[var(--app-faint)]">{classMap.get(item.class_id)?.subject_name || classMap.get(item.class_id)?.name || "Class"}</p>
                      {item.description && (
                        <p className="mt-2 line-clamp-4 whitespace-pre-wrap text-sm leading-6 text-[var(--app-muted)]">{item.description}</p>
                      )}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {item.subject && <Badge>{item.subject}</Badge>}
                        {item.chapter && <Badge>Chapter: {item.chapter}</Badge>}
                      </div>
                      {item.file_name && (
                        <p className="mt-3 truncate text-xs text-[var(--app-muted)]">
                          {item.file_name}{item.file_size ? ` · ${formatBytes(item.file_size)}` : ""}
                        </p>
                      )}
                      <p className="mt-2 text-[11px] text-[var(--app-faint)]">Shared {formatDate(item.publish_at)}</p>
                      <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--app-line)] pt-4">
                        {(item.file_path || item.external_url) && (
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void openResource(item)} disabled={busyId === item.id}>
                            <Icon name={item.type === "LINK" ? "external" : "eye"} size={13} /> {item.type === "LINK" ? "Open link" : "View"}
                          </button>
                        )}
                        {item.file_path && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void download(item)} disabled={busyId === item.id}>
                            <Icon name="download" size={13} /> Download
                          </button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
