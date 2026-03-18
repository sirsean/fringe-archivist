import { useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams
} from 'react-router-dom';

const PROJECTS_PAGE_SIZE = 50;

async function fetchJson(url, options) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json'
    },
    ...options
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error ?? `Request failed with ${response.status}`);
  }

  return response.json();
}

function SidebarLink({ to, children }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `topnav-link${isActive ? ' is-active' : ''}`}
    >
      {children}
    </NavLink>
  );
}

function MetricCard({ label, value, tone = 'neutral' }) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <div className="metric-label">{label}</div>
      <div className="metric-value">{value}</div>
    </article>
  );
}

function StatusPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchJson('/api/status')
      .then(setData)
      .catch((fetchError) => setError(fetchError.message));
  }, []);

  if (error) {
    return <div className="empty-state">{error}</div>;
  }

  if (!data) {
    return <div className="empty-state">Loading status…</div>;
  }

  return (
    <div className="page-grid">
      <section className="panel panel--hero">
        <div className="eyebrow">Live DB Status</div>
        <h1>Reviewer Console</h1>
        <p>
          Live SQLite-backed review surface for project candidates, extracted evidence, and vision-scored
          attachments.
        </p>
      </section>

      <section className="panel">
        <div className="section-heading">Archive</div>
        <div className="metric-grid">
          <MetricCard label="Messages" value={data.archive.messages.toLocaleString()} />
          <MetricCard label="Channels" value={data.archive.channels.toLocaleString()} />
          <MetricCard label="Threads" value={data.archive.threads.toLocaleString()} />
          <MetricCard label="Images Downloaded" value={data.archive.attachmentsDownloaded.toLocaleString()} />
          <MetricCard label="Images Missing" value={data.archive.attachmentsMissing.toLocaleString()} tone="warn" />
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">Review</div>
        <div className="metric-grid">
          <MetricCard label="Candidates" value={data.review.projectCandidates.toLocaleString()} />
          <MetricCard label="Pending" value={data.review.pendingProjects.toLocaleString()} tone="warn" />
          <MetricCard label="Approved" value={data.review.approvedProjects.toLocaleString()} tone="ok" />
          <MetricCard label="Rejected" value={data.review.rejectedProjects.toLocaleString()} />
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">Analysis</div>
        <div className="metric-grid">
          <MetricCard label="Units" value={data.analysis.analysisUnits.toLocaleString()} />
          <MetricCard label="Eligible" value={data.analysis.eligibleUnits.toLocaleString()} tone="warn" />
          <MetricCard label="Extracted" value={data.analysis.extractedUnits.toLocaleString()} tone="ok" />
          <MetricCard label="Not Project" value={data.analysis.notProjectUnits.toLocaleString()} />
          <MetricCard label="Extraction Errors" value={data.analysis.extractionErrorUnits.toLocaleString()} tone="danger" />
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">Vision</div>
        <div className="metric-grid">
          <MetricCard label="Scored Images" value={data.vision.scoredImages.toLocaleString()} />
          <MetricCard label="Interesting" value={data.vision.interestingImages.toLocaleString()} tone="ok" />
          <MetricCard label="Pending Scoring" value={data.vision.pendingImages.toLocaleString()} tone="warn" />
        </div>
        <div className="tag-row">
          {data.vision.promptVersions.map((prompt) => (
            <span className="tag" key={prompt.promptVersion}>
              {prompt.promptVersion} · {prompt.count}
            </span>
          ))}
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">Sync State</div>
        <div className="tag-row">
          {data.syncStatuses.map((statusRow) => (
            <span className="tag" key={statusRow.status}>
              {statusRow.status} · {statusRow.count}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}

function ProjectList({ loading, projects, selectedProjectId, onSelect }) {
  if (loading && projects.length === 0) {
    return <div className="empty-state">Loading projects…</div>;
  }

  if (projects.length === 0) {
    return <div className="empty-state">No projects in this view yet.</div>;
  }

  return (
    <div className="project-list">
      {projects.map((project) => (
        <button
          key={project.id}
          type="button"
          className={`project-list-item${project.id === selectedProjectId ? ' is-selected' : ''}`}
          onClick={() => onSelect(project.id)}
        >
          <div className="project-list-item__topline">
            <span>{project.canonicalName}</span>
            <span className={`status-pill status-pill--${project.status}`}>{project.status}</span>
          </div>
          <div className="project-list-item__meta">
            <span>confidence {project.confidence}</span>
            <span>{project.categories.slice(0, 3).join(', ') || 'uncategorized'}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

function PaginationControls({ pagination, disabled, onPageChange }) {
  const { page, pageSize, totalCount, totalPages } = pagination;

  if (totalCount === 0) {
    return null;
  }

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalCount, page * pageSize);

  return (
    <div className="pagination-bar">
      <div className="microcopy">
        Showing {start.toLocaleString()}-{end.toLocaleString()} of {totalCount.toLocaleString()}
      </div>
      <div className="button-row">
        <button
          type="button"
          className="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="pagination-bar__label">
          Page {page.toLocaleString()} of {Math.max(totalPages, 1).toLocaleString()}
        </span>
        <button
          type="button"
          className="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function AttachmentCard({ attachment }) {
  return (
    <article className="attachment-card">
      {attachment.imageUrl ? (
        <a
          href={attachment.imageUrl}
          target="_blank"
          rel="noreferrer"
          className="attachment-card__image-link"
          title={`Open ${attachment.filename} in a new tab`}
        >
          <img src={attachment.imageUrl} alt={attachment.filename} loading="lazy" />
        </a>
      ) : null}
      <div className="attachment-card__body">
        <div className="attachment-card__header">
          <strong>{attachment.filename}</strong>
          <span>{attachment.artifactType ?? 'image'} · {attachment.interestingScore}</span>
        </div>
        <div className="microcopy">
          {attachment.channelName ? `#${attachment.channelName}` : 'unknown channel'}
          {attachment.threadName ? ` / ${attachment.threadName}` : ''}
          {attachment.messageTimestamp ? ` · ${attachment.messageTimestamp}` : ''}
        </div>
        <p>{attachment.summary ?? 'No summary recorded.'}</p>
        <div className="microcopy">{attachment.rationale}</div>
        {attachment.messageContentNormalized ? (
          <div className="microcopy">Context: {attachment.messageContentNormalized.slice(0, 180)}</div>
        ) : null}
        <div className="tag-row compact">
          {(attachment.labels ?? []).map((label) => (
            <span className="tag" key={label}>{label}</span>
          ))}
        </div>
      </div>
    </article>
  );
}

function ImageGridCard({ image, selected, onSelect }) {
  function handleKeyDown(event) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(image);
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={`image-tile${selected ? ' is-selected' : ''}`}
      onClick={() => onSelect(image)}
      onKeyDown={handleKeyDown}
    >
      <div className="image-tile__media">
        {image.imageUrl ? (
          <img
            src={image.imageUrl}
            alt={image.filename}
            loading="lazy"
            decoding="async"
            fetchPriority="low"
          />
        ) : (
          <div className="image-tile__placeholder">No Preview</div>
        )}
      </div>
      <div className="image-tile__body">
        <strong>{image.filename}</strong>
        <div className="image-tile__meta">score {image.interestingScore} · {image.artifactType ?? 'image'}</div>
        <div className="image-tile__meta">#{image.channelName ?? 'unknown-channel'}</div>
        <div className="image-tile__meta">{image.messageTimestamp ?? image.analyzedAt ?? 'timestamp unavailable'}</div>
      </div>
    </div>
  );
}

function ImageDetailSidebar({ image }) {
  if (!image) {
    return <div className="empty-state">Select an image to inspect its model analysis.</div>;
  }

  return (
    <aside className="panel image-sidebar">
      <div className="section-heading">Selected Image</div>
      <div className="button-row">
        {image.imageUrl ? (
          <a className="button" href={image.imageUrl} target="_blank" rel="noreferrer">
            Open Image in New Tab
          </a>
        ) : null}
      </div>
      {image.imageUrl ? <img className="image-sidebar__preview" src={image.imageUrl} alt={image.filename} /> : null}
      <div className="image-sidebar__title-row">
        <h2>{image.filename}</h2>
        <span className="status-pill">{image.artifactType ?? 'image'} · {image.interestingScore}</span>
      </div>
      <div className="microcopy">
        #{image.channelName ?? 'unknown-channel'}
        {image.threadName ? ` / ${image.threadName}` : ''}
      </div>
      <div className="microcopy">{image.messageTimestamp ?? image.analyzedAt ?? 'timestamp unavailable'}</div>

      <section className="image-sidebar__section">
        <div className="section-heading">Summary</div>
        <p>{image.summary ?? 'No summary recorded.'}</p>
      </section>

      <section className="image-sidebar__section">
        <div className="section-heading">Analysis</div>
        <p>{image.rationale ?? 'No rationale recorded.'}</p>
      </section>

      {image.messageContentNormalized ? (
        <section className="image-sidebar__section">
          <div className="section-heading">Message Context</div>
          <p>{image.messageContentNormalized}</p>
        </section>
      ) : null}

      <section className="image-sidebar__section">
        <div className="section-heading">Tags</div>
        <div className="tag-row">
          {(image.labels ?? []).map((label) => (
            <span className="tag" key={label}>{label}</span>
          ))}
        </div>
      </section>
    </aside>
  );
}

function ProjectDetail({ project, onStatusChange }) {
  const [note, setNote] = useState(project?.reviewNotes ?? '');
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const detailRef = useRef(null);

  useEffect(() => {
    setNote(project?.reviewNotes ?? '');
  }, [project?.id, project?.reviewNotes]);

  useEffect(() => {
    if (project?.id) {
      detailRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [project?.id]);

  if (!project) {
    return <div className="empty-state">Select a project to inspect.</div>;
  }

  async function submitStatus(status) {
    setSaving(true);
    try {
      await fetchJson(`/api/projects/${encodeURIComponent(project.id)}/review`, {
        method: 'POST',
        body: JSON.stringify({ status, note })
      });
      await onStatusChange();
      if (status === 'approved') {
        navigate(`/approved/${encodeURIComponent(project.id)}`);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="project-detail" ref={detailRef}>
      <section className="panel panel--detail-hero">
        <div className="eyebrow">Candidate</div>
        <h2>{project.canonicalName}</h2>
        <div className="detail-meta-row">
          <span className={`status-pill status-pill--${project.status}`}>{project.status}</span>
          <span>confidence {project.confidence}</span>
          <span>{project.firstSeenAt ?? 'n/a'} → {project.lastSeenAt ?? 'n/a'}</span>
        </div>
        <p>{project.summary}</p>
        <div className="tag-row">
          {project.categories.map((category) => <span className="tag" key={category}>{category}</span>)}
          {project.people.map((person) => <span className="tag" key={person}>{person}</span>)}
        </div>
      </section>

      <section className="panel panel--review-actions">
        <div className="section-heading">Review</div>
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={4}
          placeholder="Review note"
        />
        <div className="button-row">
          <button type="button" className="button button--approve" disabled={saving} onClick={() => submitStatus('approved')}>
            Approve
          </button>
          <button type="button" className="button button--reject" disabled={saving} onClick={() => submitStatus('rejected')}>
            Reject
          </button>
          <button type="button" className="button" disabled={saving} onClick={() => submitStatus('pending')}>
            Mark Pending
          </button>
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">Rendered Markdown Report</div>
        <div className="markdown-body">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />
            }}
          >
            {project.markdown}
          </ReactMarkdown>
        </div>
      </section>

      <section className="panel">
        <div className="section-heading">Interesting Attachments</div>
        <div className="attachment-grid">
          {project.interestingAttachments.length > 0 ? (
            project.interestingAttachments.map((attachment) => (
              <AttachmentCard key={`${attachment.messageId}:${attachment.attachmentId}`} attachment={attachment} />
            ))
          ) : (
            <div className="empty-state">No interesting attachments linked to this project.</div>
          )}
        </div>
      </section>
    </div>
  );
}

function ProjectBrowserPage({ status }) {
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const selectedProjectId = params.projectId ? decodeURIComponent(params.projectId) : null;
  const currentPage = Math.max(Number.parseInt(searchParams.get('page') ?? '1', 10) || 1, 1);
  const [pagination, setPagination] = useState({
    page: 1,
    pageSize: PROJECTS_PAGE_SIZE,
    totalCount: 0,
    totalPages: 0
  });

  async function loadProjectsAndSelection(options = {}) {
    const { preferVisibleSelection = false } = options;
    setLoading(true);
    setError(null);

    try {
      const payload = await fetchJson(
        `/api/projects?status=${encodeURIComponent(status)}&page=${currentPage}&pageSize=${PROJECTS_PAGE_SIZE}`
      );

      setProjects(payload.projects);
      setPagination(payload.pagination);

      if (payload.pagination.page !== currentPage) {
        const nextSearchParams = new URLSearchParams(searchParams);
        nextSearchParams.set('page', String(payload.pagination.page));
        setSearchParams(nextSearchParams, { replace: true });
      }

      const selectedStillVisible = payload.projects.some((project) => project.id === selectedProjectId);
      const detailProjectId =
        selectedProjectId && (!preferVisibleSelection || selectedStillVisible)
          ? selectedProjectId
          : payload.projects[0]?.id ?? null;

      if (!detailProjectId) {
        setSelectedProject(null);
        if (selectedProjectId) {
          navigate(`/${status}?page=${payload.pagination.page}`, { replace: true });
        }
        return;
      }

      const detail = await fetchJson(`/api/projects/${encodeURIComponent(detailProjectId)}`);
      setSelectedProject(detail.project);

      if (!selectedProjectId || detailProjectId !== selectedProjectId) {
        navigate(`/${status}/${encodeURIComponent(detailProjectId)}?page=${payload.pagination.page}`, { replace: true });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadProjectsAndSelection().catch((fetchError) => setError(fetchError.message));
  }, [status, selectedProjectId, currentPage]);

  const title = useMemo(() => {
    if (status === 'approved') return 'Approved Projects';
    if (status === 'rejected') return 'Rejected Projects';
    if (status === 'all') return 'All Projects';
    return 'Review Queue';
  }, [status]);

  async function selectProject(projectId) {
    navigate(`/${status}/${encodeURIComponent(projectId)}?page=${pagination.page}`);
  }

  function changePage(page) {
    navigate(`/${status}?page=${page}`);
  }

  if (error) {
    return <div className="empty-state">{error}</div>;
  }

  return (
    <div className="browser-layout">
      <section className="panel panel--browser-list">
        <div className="section-heading">{title}</div>
        <PaginationControls pagination={pagination} disabled={loading} onPageChange={changePage} />
        <ProjectList
          loading={loading}
          projects={projects}
          selectedProjectId={selectedProjectId}
          onSelect={selectProject}
        />
      </section>
      <ProjectDetail
        project={selectedProject}
        onStatusChange={() => loadProjectsAndSelection({ preferVisibleSelection: true })}
      />
    </div>
  );
}

function ImageGalleryPage() {
  const [images, setImages] = useState([]);
  const [mode, setMode] = useState('interesting');
  const [selectedImageId, setSelectedImageId] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchJson(`/api/images?interesting=${encodeURIComponent(mode)}&limit=120`)
      .then((payload) => setImages(payload.images))
      .catch((fetchError) => setError(fetchError.message));
  }, [mode]);

  useEffect(() => {
    if (images.length === 0) {
      setSelectedImageId(null);
      return;
    }

    if (!images.some((image) => `${image.messageId}:${image.attachmentId}` === selectedImageId)) {
      setSelectedImageId(`${images[0].messageId}:${images[0].attachmentId}`);
    }
  }, [images, selectedImageId]);

  if (error) {
    return <div className="empty-state">{error}</div>;
  }

  const selectedImage =
    images.find((image) => `${image.messageId}:${image.attachmentId}` === selectedImageId) ?? null;

  return (
    <div className="page-grid">
      <section className="panel panel--hero">
        <div className="section-heading">Vision Evidence Browser</div>
        <div className="button-row">
          <button type="button" className={`button${mode === 'interesting' ? ' button--active' : ''}`} onClick={() => setMode('interesting')}>
            Interesting Only
          </button>
          <button type="button" className={`button${mode === 'all' ? ' button--active' : ''}`} onClick={() => setMode('all')}>
            All Scored
          </button>
          <button type="button" className={`button${mode === 'uninteresting' ? ' button--active' : ''}`} onClick={() => setMode('uninteresting')}>
            Rejected
          </button>
        </div>
      </section>
      <div className="image-browser-layout">
        <section className="panel image-browser-grid">
          <div className="image-browser-grid__header">
            <div className="section-heading">Image Grid</div>
            <div className="microcopy">{images.length} images loaded</div>
          </div>
          <div className="image-browser-grid__tiles">
            {images.map((image) => {
              const imageId = `${image.messageId}:${image.attachmentId}`;
              return (
                <ImageGridCard
                  key={imageId}
                  image={image}
                  selected={imageId === selectedImageId}
                  onSelect={() => setSelectedImageId(imageId)}
                />
              );
            })}
          </div>
        </section>
        <ImageDetailSidebar image={selectedImage} />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <div className="topbar-title">Fringe Archivist</div>
          <div className="topbar-subtitle">Reviewer Console</div>
        </div>
        <nav className="topnav">
          <SidebarLink to="/status">Status</SidebarLink>
          <SidebarLink to="/pending">Queue</SidebarLink>
          <SidebarLink to="/approved">Approved</SidebarLink>
          <SidebarLink to="/rejected">Rejected</SidebarLink>
          <SidebarLink to="/all">All Projects</SidebarLink>
          <SidebarLink to="/images">Images</SidebarLink>
        </nav>
      </header>

      <main className="content-shell">
        <Routes>
          <Route path="/" element={<Navigate to="/status" replace />} />
          <Route path="/status" element={<StatusPage />} />
          <Route path="/pending/:projectId?" element={<ProjectBrowserPage status="pending" />} />
          <Route path="/approved/:projectId?" element={<ProjectBrowserPage status="approved" />} />
          <Route path="/rejected/:projectId?" element={<ProjectBrowserPage status="rejected" />} />
          <Route path="/all/:projectId?" element={<ProjectBrowserPage status="all" />} />
          <Route path="/images" element={<ImageGalleryPage />} />
        </Routes>
      </main>
    </div>
  );
}
