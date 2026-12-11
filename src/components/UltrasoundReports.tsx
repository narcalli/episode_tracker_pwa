import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { api } from '../lib/api';

// patient360-api: routes/patient.ts (GET /patient/documents, GET /patient/documents/:id/url).
interface PatientDocument {
  id: number;
  type: { code: string };
  title: string;
  documentDate: string | null;
  canView: boolean;
}

const dateText = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/** The patient's ultrasound reports, each with a button to open it. Nothing is shown when there are none. */
export const UltrasoundReports: React.FC = () => {
  const [reports, setReports] = useState<PatientDocument[]>([]);
  const [failedId, setFailedId] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .get<PatientDocument[]>('/patient/documents')
      .then((docs) => alive && setReports(docs.filter((d) => d.type.code === 'ULTRASOUND_REPORT')))
      // The tracker works without this card.
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // The file link lasts only a few minutes, so it is asked for on the tap.
  const open = async (doc: PatientDocument) => {
    setFailedId(null);
    try {
      const { url } = await api.get<{ url: string }>(`/patient/documents/${doc.id}/url?mode=${doc.canView ? 'view' : 'download'}`);
      window.location.assign(url);
    } catch {
      setFailedId(doc.id);
    }
  };

  if (!reports.length) return null;

  return (
    <section aria-labelledby="ultrasound-reports" className="mb-3 rounded-2xl border border-slate-200 bg-surface p-4">
      <h2 id="ultrasound-reports" className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2.5">
        Your ultrasound report{reports.length > 1 ? 's' : ''}
      </h2>
      <ul className="space-y-2">
        {reports.map((doc) => (
          <li key={doc.id} className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-700">{doc.title}</p>
              {doc.documentDate && <p className="text-[11px] text-slate-500">{dateText(doc.documentDate)}</p>}
              {failedId === doc.id && (
                <p role="alert" className="text-[11px] text-slate-600">We couldn&apos;t open it. Please try again.</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void open(doc)}
              className="shrink-0 flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-slate-900 text-slate-50 text-xs font-bold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>View report</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
