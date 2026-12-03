import { FormEvent, useState } from 'react';
import { createRoot } from 'react-dom/client';

type Mode = 'ok' | 'slow' | 'timeout' | 'empty' | 'error' | 'flaky';
const MODES: Mode[] = ['ok', 'slow', 'timeout', 'empty', 'error', 'flaky'];
type Result =
  | { status: 'ok'; hotel: { name: string; price: number; supplier: string } }
  | { status: 'no_hotels'; message: string }
  | { status: 'cancelled' };

const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function App() {
  const [city, setCity] = useState('Paris');
  const [checkIn, setCheckIn] = useState(day(7));
  const [checkOut, setCheckOut] = useState(day(9));
  const [modeA, setModeA] = useState<Mode>('ok');
  const [modeB, setModeB] = useState<Mode>('ok');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setResult(null);
    setError('');
    const requestId = crypto.randomUUID();
    setLoadingId(requestId);
    try {
      const res = await fetch('/api/search-hotels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city, checkIn, checkOut, requestId, simulate: { A: modeA, B: modeB } }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoadingId(null);
    }
  }

  const cancel = () => loadingId && fetch(`/api/search-hotels/${loadingId}/cancel`, { method: 'POST' });

  return (
    <main style={{ maxWidth: 480, margin: '40px auto', fontFamily: 'sans-serif' }}>
      <h1>Hotel Rate Comparator</h1>
      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        <label>City <input value={city} onChange={(e) => setCity(e.target.value)} required /></label>
        <label>Check-in <input type="date" value={checkIn} onChange={(e) => setCheckIn(e.target.value)} required /></label>
        <label>Check-out <input type="date" value={checkOut} onChange={(e) => setCheckOut(e.target.value)} required /></label>
        <label>Supplier A (demo){' '}
          <select value={modeA} onChange={(e) => setModeA(e.target.value as Mode)}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <label>Supplier B (demo){' '}
          <select value={modeB} onChange={(e) => setModeB(e.target.value as Mode)}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
        </label>
        <div>
          <button type="submit" disabled={!!loadingId}>{loadingId ? 'Searching…' : 'Search'}</button>
          {loadingId && <button type="button" onClick={cancel} style={{ marginLeft: 8 }}>Cancel</button>}
        </div>
      </form>

      {error && <p role="alert" style={{ color: 'crimson' }}>Error: {error}</p>}
      {result?.status === 'ok' && (
        <p><b>{result.hotel.name}</b><br />Price: ${result.hotel.price}<br />Supplier: {result.hotel.supplier}</p>
      )}
      {result?.status === 'no_hotels' && <p>{result.message}</p>}
      {result?.status === 'cancelled' && <p>Search cancelled.</p>}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
