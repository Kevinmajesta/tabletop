import { useState } from 'react';
import type { Socket } from 'socket.io-client';

export default function Poster({ tokenId, images, dm, connected, socket, upload }: {
  tokenId: string;
  images: string[];
  dm: boolean;
  connected: boolean;
  socket: Socket | null;
  upload?: (file: File) => Promise<string>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function change(type: 'poster:add' | 'poster:remove' | 'poster:first', url: string) {
    if (!socket?.connected) throw new Error('Koneksi terputus.');
    const result = await socket.timeout(5000).emitWithAck('minigame:action', { tokenId, type, url });
    if (!result?.ok) throw new Error(result?.error || 'Perubahan poster gagal disimpan.');
  }

  async function edit(type: 'poster:remove' | 'poster:first', url: string) {
    setBusy(true);
    setError('');
    try {
      await change(type, url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Perubahan poster gagal disimpan.');
    } finally {
      setBusy(false);
    }
  }

  async function addPhotos(files: File[]) {
    if (!upload || !files.length) return;
    setBusy(true);
    setError('');
    const failed: string[] = [];
    try {
      for (const file of files) {
        try {
          await change('poster:add', await upload(file));
        } catch (cause) {
          failed.push(`${file.name} — ${cause instanceof Error ? cause.message : 'Upload gagal.'}`);
        }
      }
      setError(failed.join(' '));
    } finally {
      setBusy(false);
    }
  }

  const disabled = !connected || busy;
  return <>
    {dm && <div className="poster-tools">
      <label>
        Tambah foto
        <input type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={disabled || !upload} onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          void addPhotos(files);
        }} />
      </label>
      {busy && <p role="status">Menyimpan foto…</p>}
      {error && <p className="poster-error" role="alert">{error}</p>}
    </div>}
    {!images.length && <p>Poster belum berisi foto.</p>}
    {!!images.length && <div className="poster-gallery">
      {images.map((url, index) => <figure key={url}>
        <img src={url} alt={`Foto poster ${index + 1}`} loading={index === 0 ? 'eager' : 'lazy'} />
        {dm && <figcaption>
          {index === 0 ? <span>Foto pertama</span> : <button type="button" disabled={disabled} onClick={() => void edit('poster:first', url)}>Jadikan pertama</button>}
          <button type="button" className="remove-action" aria-label={`Hapus foto ${index + 1}`} disabled={disabled} onClick={() => void edit('poster:remove', url)}>Hapus</button>
        </figcaption>}
      </figure>)}
    </div>}
  </>;
}
